// src/online/OnlineClient.ts
import { OnlineConnectionStatus } from "../game/TableSession";
import { buildWebSocketUrl } from "./ClientConfig";
import {
    ChipResetResult,
    RecoveryCodeResult,
    OnlineSession,
    RedeemRecoveryCodeResult,
    bootstrapOnlineSession,
    redeemOnlineRecoveryCode,
    requestOnlineChipReset,
    requestConciergeGrant,
    requestRecoveryCode,
} from "./OnlineHttpClient";
import type { Pose } from "../multiplayer/MatchProtocol";
import {
    BlackjackViews,
    ClientMessage,
    CommonViews,
    PROTOCOL_VERSION,
    TableServerMessage,
} from "../multiplayer/Protocol";

export { joinServiceUrl } from "./OnlineHttpClient";
export type { ChipResetResult, RecoveryCodeResult, RedeemRecoveryCodeResult } from "./OnlineHttpClient";

export const WEBSOCKET_CONNECTING = 0;
export const WEBSOCKET_OPEN = 1;
export const WEBSOCKET_CLOSING = 2;
export const WEBSOCKET_CLOSED = 3;

const RECONNECT_BACKOFF_MS: readonly number[] = [1000, 2000, 4000, 8000, 15000];
const RECONNECT_JITTER_RATIO = 0.2;
const DEFAULT_REQUEST_TIMEOUT_MS = 5000;
const MAX_TIMEOUT_RETRIES = 1;
const DEFAULT_PAGE_ORIGIN = "http://localhost";
const REQUEST_TIMEOUT_CODE = "REQUEST_TIMEOUT";
const REQUEST_TIMEOUT_MESSAGE = "The table did not respond. Please try again.";
/** Sockets that close before `welcome` this many times in a row stop the retry loop. */
const MAX_CONSECUTIVE_PRE_WELCOME_FAILURES = 3;
const HANDSHAKE_FAILED_MESSAGE =
    "Could not connect to the online table. Check that cookies are enabled for this site and try again.";

const SERVER_MESSAGE_TYPES: ReadonlySet<string> = new Set([
    "welcome",
    "pong",
    "snapshot",
    "event",
    "private_state",
    "match_pose",
    "action_ack",
    "action_error",
    "session_replaced",
    "version_mismatch",
    "table_busy",
]);

export interface WebSocketMessageEventLike {
    readonly data: unknown;
}

export interface WebSocketCloseEventLike {
    readonly code?: number;
    readonly reason?: string;
}

export interface WebSocketLike {
    readonly readyState: number;
    onopen: (() => void) | null;
    onmessage: ((event: WebSocketMessageEventLike) => void) | null;
    onerror: ((event?: unknown) => void) | null;
    onclose: ((event: WebSocketCloseEventLike) => void) | null;
    send(data: string): void;
    close(code?: number, reason?: string): void;
}

export interface TimerFunctions {
    setTimeout(callback: () => void, delayMs: number): unknown;
    clearTimeout(handle: unknown): void;
    now(): number;
}

export interface OnlineClientOptions {
    serviceUrl: string;
    pageOrigin?: string;
    fetchFn?: typeof fetch;
    webSocketFactory?: (url: string, session: OnlineSession) => WebSocketLike;
    timers?: TimerFunctions;
    randomFn?: () => number;
    requestTimeoutMs?: number;
}

interface PendingRequest {
    readonly requestId: string;
    readonly message: ClientMessage;
    timer: unknown | null;
    timeoutRetries: number;
}

export const DEFAULT_TIMERS: TimerFunctions = {
    setTimeout: (callback, delayMs) => globalThis.setTimeout(callback, delayMs),
    clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
    now: () => Date.now(),
};

export function defaultWebSocketFactory(url: string): WebSocketLike {
    return new WebSocket(url) as unknown as WebSocketLike;
}

export function pageOrigin(): string {
    return globalThis.location?.origin ?? DEFAULT_PAGE_ORIGIN;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseServerMessage<Views extends CommonViews>(raw: unknown): TableServerMessage<Views> | null {
    if (typeof raw !== "string") {
        return null;
    }
    let parsed: unknown;
    try {
        parsed = JSON.parse(raw);
    } catch {
        return null;
    }
    if (!isRecord(parsed) || typeof parsed.type !== "string" || !SERVER_MESSAGE_TYPES.has(parsed.type)) {
        return null;
    }
    return parsed as unknown as TableServerMessage<Views>;
}

function errorMessage(error: unknown): string {
    return error instanceof Error && error.message.length > 0 ? error.message : "NETWORK_ERROR";
}

/**
 * Browser-side WebSocket and HTTP client for an online table of any game. All browser I/O
 * is injected so it can be exercised in Node tests without a network.
 */
export class OnlineClient<Views extends CommonViews = BlackjackViews> {
    private readonly serviceUrl: string;
    private readonly pageOrigin: string;
    private readonly fetchFn: typeof fetch | undefined;
    private readonly webSocketFactory: (url: string, session: OnlineSession) => WebSocketLike;
    private readonly timers: TimerFunctions;
    private readonly randomFn: () => number;
    private readonly requestTimeoutMs: number;

    private status: OnlineConnectionStatus = "disconnected";
    private socket: WebSocketLike | null = null;
    private snapshot: Views["snapshot"] | null = null;
    private privateState: Views["privateState"] | null = null;
    private lastSeq: number | null = null;
    private serverOffsetMs = 0;
    private lastErrorMessage: string | null = null;
    private currentGuestId: string | null = null;
    private reconnectStopped = false;
    private welcomedCurrentSocket = false;
    private consecutivePreWelcomeFailures = 0;
    private reconnectAttempt = 0;
    private reconnectTimer: unknown | null = null;
    private connectGeneration = 0;
    private activeConnectPromise: Promise<void> | null = null;
    private requestCounter = 0;

    private readonly pendingRequests = new Map<string, PendingRequest>();

    private readonly snapshotListeners = new Set<(snapshot: Views["snapshot"]) => void>();
    private readonly eventListeners = new Set<(event: Views["event"]) => void>();
    private readonly privateStateListeners = new Set<(state: Views["privateState"]) => void>();
    private readonly connectionListeners = new Set<(status: OnlineConnectionStatus) => void>();
    private readonly actionErrorListeners = new Set<
        (code: string, message: string, requestId: string | null) => void
    >();
    private readonly stateChangeListeners = new Set<() => void>();
    private readonly poseListeners = new Set<(seatId: string, pose: Pose) => void>();

    public constructor(options: OnlineClientOptions) {
        this.serviceUrl = options.serviceUrl;
        this.pageOrigin = options.pageOrigin ?? pageOrigin();
        this.fetchFn = options.fetchFn;
        this.webSocketFactory = options.webSocketFactory ?? defaultWebSocketFactory;
        this.timers = options.timers ?? DEFAULT_TIMERS;
        this.randomFn = options.randomFn ?? Math.random;
        this.requestTimeoutMs = options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
    }

    /**
     * The same connection, for the game that is played over it. The table that the player joined decides which game
     * the server sends, so only the code that opens that game may call this.
     */
    public as<GameViews extends CommonViews>(): OnlineClient<GameViews> {
        return this as unknown as OnlineClient<GameViews>;
    }

    public onSnapshot(callback: (snapshot: Views["snapshot"]) => void): () => void {
        this.snapshotListeners.add(callback);
        return () => {
            this.snapshotListeners.delete(callback);
        };
    }

    public onEvent(callback: (event: Views["event"]) => void): () => void {
        this.eventListeners.add(callback);
        return () => {
            this.eventListeners.delete(callback);
        };
    }

    public onPrivateState(callback: (state: Views["privateState"]) => void): () => void {
        this.privateStateListeners.add(callback);
        return () => {
            this.privateStateListeners.delete(callback);
        };
    }

    public onConnectionStateChanged(callback: (status: OnlineConnectionStatus) => void): () => void {
        this.connectionListeners.add(callback);
        return () => {
            this.connectionListeners.delete(callback);
        };
    }

    public onActionError(callback: (code: string, message: string, requestId: string | null) => void): () => void {
        this.actionErrorListeners.add(callback);
        return () => {
            this.actionErrorListeners.delete(callback);
        };
    }

    public onStateChange(callback: () => void): () => void {
        this.stateChangeListeners.add(callback);
        return () => {
            this.stateChangeListeners.delete(callback);
        };
    }

    public onPose(callback: (seatId: string, pose: Pose) => void): () => void {
        this.poseListeners.add(callback);
        return () => {
            this.poseListeners.delete(callback);
        };
    }

    /** Shows the others at the table what the player is doing. Nobody answers, and one that is lost is not sent again. */
    public sendPose(pose: Pose): void {
        if (this.status === "connected" && this.socket !== null) {
            this.sendOnOpenSocket(this.socket, { type: "match_pose", pose });
        }
    }

    /** Bootstraps the HTTP session and opens the table WebSocket. Never rejects. */
    public connect(): Promise<void> {
        if (this.status === "connected") {
            return Promise.resolve();
        }
        if (this.activeConnectPromise !== null) {
            return this.activeConnectPromise;
        }
        this.reconnectStopped = false;
        this.reconnectAttempt = 0;
        this.consecutivePreWelcomeFailures = 0;
        this.welcomedCurrentSocket = false;
        this.cancelReconnectTimer();
        this.detachAndCloseSocket("reconnect");
        return this.startConnection(false);
    }

    /** Deliberate exit: stops reconnects, drops pending requests and closes the socket. */
    public disconnect(): void {
        this.reconnectStopped = true;
        this.consecutivePreWelcomeFailures = 0;
        this.welcomedCurrentSocket = false;
        this.connectGeneration += 1;
        this.cancelReconnectTimer();
        this.clearAllPendingRequests();
        this.detachAndCloseSocket("client_disconnect");
        this.activeConnectPromise = null;
        this.setStatus("disconnected");
        this.notifyStateChange();
    }

    public isRequestInFlight(): boolean {
        return this.pendingRequests.size > 0;
    }

    public getConnectionStatus(): OnlineConnectionStatus {
        return this.status;
    }

    public getSnapshot(): Views["snapshot"] | null {
        return this.snapshot;
    }

    public getPrivateState(): Views["privateState"] | null {
        return this.privateState;
    }

    public getLastSeq(): number | null {
        return this.lastSeq;
    }

    /** Current service time estimated from the latest server timestamp and local monotonic offset. */
    public getServerNowMs(): number {
        return this.timers.now() + this.serverOffsetMs;
    }

    public getLastErrorMessage(): string | null {
        return this.lastErrorMessage;
    }

    public clearLastError(): void {
        if (this.lastErrorMessage === null) {
            return;
        }
        this.lastErrorMessage = null;
        this.notifyStateChange();
    }

    /** Sends one action if connected; offline actions are never queued. */
    public sendAction(build: (requestId: string) => ClientMessage): string | null {
        const socket = this.socket;
        if (this.status !== "connected" || socket === null) {
            return null;
        }
        const requestId = this.generateRequestId();
        const message = build(requestId);
        const pending: PendingRequest = {
            requestId,
            message,
            timer: null,
            timeoutRetries: 0,
        };
        this.pendingRequests.set(requestId, pending);
        try {
            socket.send(JSON.stringify(message));
        } catch {
            this.pendingRequests.delete(requestId);
            return null;
        }
        this.schedulePendingTimeout(pending);
        this.notifyStateChange();
        return requestId;
    }

    /** Asks the table to hold the seat. Only a committed private state can send a player away from it. */
    public reserveForCashier(onReserved: (remainingMs: number) => void, onRefused: () => void): void {
        const state = this.privateState;
        const request =
            state === null || this.isRequestInFlight()
                ? null
                : this.sendAction((requestId) => ({ type: "visit_cashier", requestId, seatId: state.seatId }));
        if (state === null || request === null) {
            onRefused();
            return;
        }
        const stop = (): void => {
            offState();
            offConnection();
            offError();
        };
        const offState = this.onPrivateState((next) => {
            if (next.seatId !== state.seatId || next.cashierUntilMs == null) return;
            stop();
            const remainingMs = next.cashierUntilMs - this.getServerNowMs();
            if (remainingMs > 0) onReserved(remainingMs);
        });
        const offConnection = this.onConnectionStateChanged(() => {
            // A reconnect itself brings the player back. Replaying a visit now would reserve an occupied seat.
            this.clearPendingRequest(request);
            stop();
        });
        const offError = this.onActionError((_code, _message, id) => {
            if (id !== request) return;
            stop();
            onRefused();
        });
    }

    public async generateRecoveryCode(): Promise<RecoveryCodeResult> {
        const result = await requestRecoveryCode(this.serviceUrl, this.fetchFn);
        if (result.ok && this.privateState !== null && !this.privateState.hasRecoveryCode) {
            this.updatePrivateState({ ...this.privateState, hasRecoveryCode: true });
        }
        return result;
    }

    public async redeemRecoveryCode(recoveryCode: string): Promise<RedeemRecoveryCodeResult> {
        const result = await redeemOnlineRecoveryCode(this.serviceUrl, recoveryCode, this.fetchFn);
        if (!result.ok) {
            return result;
        }
        const { guestId, balanceCents } = result;
        const guestChanged = this.currentGuestId !== null && this.currentGuestId !== guestId;
        this.currentGuestId = guestId;
        if (this.privateState !== null) {
            this.updatePrivateState({ ...this.privateState, guestId, balanceCents, hasRecoveryCode: true });
        }
        if (guestChanged) {
            this.clearAllPendingRequests();
        }
        if (guestChanged) {
            if (this.status === "connected" || this.status === "reconnecting" || this.status === "connecting") {
                this.forceReconnect();
            }
        } else if (this.status === "connected") {
            this.sendRequestSnapshot();
        }
        return result;
    }

    public requestRunner(): Promise<ChipResetResult> {
        // The actor pushes a fresh private state. A later HTTP response could be older than the next bet.
        return requestConciergeGrant(this.serviceUrl, this.fetchFn);
    }

    public async requestChipReset(): Promise<ChipResetResult> {
        const result = await requestOnlineChipReset(this.serviceUrl, this.fetchFn);
        if (result.ok && this.privateState !== null) {
            this.updatePrivateState({ ...this.privateState, balanceCents: result.balanceCents });
        }
        return result;
    }

    private startConnection(isReconnect: boolean): Promise<void> {
        const generation = ++this.connectGeneration;
        this.setStatus(isReconnect ? "reconnecting" : "connecting");
        const promise = this.establishConnection(generation, isReconnect).finally(() => {
            if (this.activeConnectPromise === promise) {
                this.activeConnectPromise = null;
            }
        });
        this.activeConnectPromise = promise;
        return promise;
    }

    private async establishConnection(generation: number, isReconnect: boolean): Promise<void> {
        const session = await bootstrapOnlineSession(this.serviceUrl, this.fetchFn);
        if (generation !== this.connectGeneration) {
            return;
        }
        if (!session.ok) {
            this.lastErrorMessage = session.error;
            this.notifyStateChange();
            if (isReconnect) {
                this.scheduleReconnect();
            } else {
                this.setStatus("offline");
            }
            return;
        }
        this.currentGuestId = session.guestId;

        let socket: WebSocketLike;
        try {
            const url = buildWebSocketUrl(this.serviceUrl, this.pageOrigin);
            socket = this.webSocketFactory(url, session);
        } catch (error) {
            this.lastErrorMessage = errorMessage(error);
            this.notifyStateChange();
            if (isReconnect) {
                this.scheduleReconnect();
            } else {
                this.setStatus("offline");
            }
            return;
        }
        if (generation !== this.connectGeneration) {
            this.closeDetachedSocket(socket, "superseded");
            return;
        }
        this.socket = socket;
        this.welcomedCurrentSocket = false;
        this.attachSocket(socket, generation);
    }

    private attachSocket(socket: WebSocketLike, generation: number): void {
        socket.onopen = () => {
            if (this.socket !== socket || generation !== this.connectGeneration) {
                return;
            }
            this.handleSocketOpen(socket);
        };
        socket.onmessage = (event) => {
            if (this.socket !== socket || generation !== this.connectGeneration) {
                return;
            }
            const message = parseServerMessage<Views>(event.data);
            if (message !== null) {
                this.handleServerMessage(message);
            }
        };
        socket.onerror = () => {
            if (this.socket !== socket || generation !== this.connectGeneration) {
                return;
            }
            this.handleSocketLost(socket);
        };
        socket.onclose = () => {
            if (this.socket !== socket || generation !== this.connectGeneration) {
                return;
            }
            this.handleSocketLost(socket);
        };
    }

    /** The socket is only usable once the server answers `hello` with `welcome`. */
    private handleSocketOpen(socket: WebSocketLike): void {
        if (!this.sendOnOpenSocket(socket, { type: "hello", protocolVersion: PROTOCOL_VERSION })) {
            this.handleSocketLost(socket);
        }
    }

    private handleWelcome(socket: WebSocketLike): void {
        this.welcomedCurrentSocket = true;
        this.consecutivePreWelcomeFailures = 0;
        this.reconnectAttempt = 0;
        this.setStatus("connected");
        for (const pending of this.pendingRequests.values()) {
            this.clearPendingTimer(pending);
            if (this.sendOnOpenSocket(socket, pending.message)) {
                this.schedulePendingTimeout(pending);
            }
        }
    }

    private handleSocketLost(socket: WebSocketLike): void {
        if (this.socket !== socket) {
            return;
        }
        const wasWelcomed = this.welcomedCurrentSocket;
        this.welcomedCurrentSocket = false;
        this.detachSocketHandlers(socket);
        this.socket = null;
        this.suspendPendingTimers();
        if (this.reconnectStopped) {
            return;
        }
        if (!wasWelcomed) {
            this.consecutivePreWelcomeFailures += 1;
            if (this.consecutivePreWelcomeFailures >= MAX_CONSECUTIVE_PRE_WELCOME_FAILURES) {
                this.giveUpAfterHandshakeFailures();
                return;
            }
        }
        this.scheduleReconnect();
    }

    /** Without a welcome the session cookie is likely being dropped; retrying would only mint orphan guests. */
    private giveUpAfterHandshakeFailures(): void {
        this.reconnectStopped = true;
        this.cancelReconnectTimer();
        this.clearAllPendingRequests();
        this.lastErrorMessage = HANDSHAKE_FAILED_MESSAGE;
        this.setStatus("offline");
        this.notifyStateChange();
    }

    private sendOnOpenSocket(socket: WebSocketLike, message: ClientMessage): boolean {
        try {
            socket.send(JSON.stringify(message));
            return true;
        } catch {
            return false;
        }
    }

    private sendRequestSnapshot(): void {
        const socket = this.socket;
        if (socket === null || this.status !== "connected") {
            return;
        }
        this.sendOnOpenSocket(socket, { type: "request_snapshot" });
    }

    private scheduleReconnect(): void {
        if (this.reconnectStopped || this.reconnectTimer !== null) {
            return;
        }
        this.setStatus("reconnecting");
        const index = Math.min(this.reconnectAttempt, RECONNECT_BACKOFF_MS.length - 1);
        const baseDelay = RECONNECT_BACKOFF_MS[index];
        this.reconnectAttempt += 1;
        const jitteredDelay = baseDelay + baseDelay * RECONNECT_JITTER_RATIO * this.randomFn();
        const delayMs = Math.round(jitteredDelay);
        this.reconnectTimer = this.timers.setTimeout(() => {
            this.reconnectTimer = null;
            if (this.reconnectStopped) {
                return;
            }
            void this.startConnection(true);
        }, delayMs);
    }

    private cancelReconnectTimer(): void {
        if (this.reconnectTimer !== null) {
            this.timers.clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
    }

    private forceReconnect(): void {
        this.cancelReconnectTimer();
        this.detachAndCloseSocket("session_changed");
        this.reconnectStopped = false;
        this.reconnectAttempt = 0;
        this.consecutivePreWelcomeFailures = 0;
        this.welcomedCurrentSocket = false;
        void this.startConnection(false);
    }

    private detachAndCloseSocket(reason: string): void {
        const socket = this.socket;
        this.socket = null;
        if (socket === null) {
            return;
        }
        this.detachSocketHandlers(socket);
        this.closeDetachedSocket(socket, reason);
    }

    private detachSocketHandlers(socket: WebSocketLike): void {
        socket.onopen = null;
        socket.onmessage = null;
        socket.onerror = null;
        socket.onclose = null;
    }

    private closeDetachedSocket(socket: WebSocketLike, reason: string): void {
        try {
            socket.close(1000, reason);
        } catch {
            // The socket may already be closed.
        }
    }

    private handleServerMessage(message: TableServerMessage<Views>): void {
        switch (message.type) {
            case "welcome":
                this.updateClock(message.serverNowMs);
                this.lastErrorMessage = null;
                this.currentGuestId = message.guestId;
                if (this.socket !== null) {
                    this.handleWelcome(this.socket);
                }
                this.notifyStateChange();
                break;
            case "pong":
                this.updateClock(message.serverNowMs);
                this.notifyStateChange();
                break;
            case "snapshot":
                this.snapshot = message.snapshot;
                this.lastSeq = message.snapshot.seq;
                this.updateClock(message.snapshot.serverNowMs);
                this.notifySnapshot(message.snapshot);
                this.notifyStateChange();
                break;
            case "event":
                this.handleTableEvent(message.event);
                break;
            case "private_state":
                this.privateState = message.state;
                this.notifyPrivateState(message.state);
                this.notifyStateChange();
                break;
            case "match_pose":
                this.poseListeners.forEach((listener) => listener(message.seatId, message.pose));
                break;
            case "action_ack":
                this.updateClock(message.serverNowMs);
                if (this.clearPendingRequest(message.requestId)) {
                    this.notifyStateChange();
                }
                break;
            case "action_error":
                this.updateClock(message.serverNowMs);
                if (message.requestId !== null) {
                    this.clearPendingRequest(message.requestId);
                }
                this.lastErrorMessage = message.message;
                this.notifyActionError(message.code, message.message, message.requestId);
                this.notifyStateChange();
                break;
            case "session_replaced":
                this.updateClock(message.serverNowMs);
                this.stopForServerMessage("session_replaced");
                break;
            case "version_mismatch":
                this.updateClock(message.serverNowMs);
                this.stopForServerMessage("version_mismatch");
                break;
            case "table_busy":
                this.updateClock(message.serverNowMs);
                this.lastErrorMessage = message.message;
                this.stopForServerMessage("table_busy");
                break;
        }
    }

    private handleTableEvent(event: Views["event"]): void {
        this.updateClock(event.serverNowMs);
        if (this.lastSeq !== null) {
            if (event.seq <= this.lastSeq) {
                return;
            }
            if (event.seq !== this.lastSeq + 1) {
                this.sendRequestSnapshot();
                return;
            }
        }
        this.lastSeq = event.seq;
        for (const listener of Array.from(this.eventListeners)) {
            listener(event);
        }
        this.notifyStateChange();
    }

    private stopForServerMessage(status: OnlineConnectionStatus): void {
        this.reconnectStopped = true;
        this.connectGeneration += 1;
        this.cancelReconnectTimer();
        this.clearAllPendingRequests();
        this.detachAndCloseSocket(status);
        this.setStatus(status);
        this.notifyStateChange();
    }

    private updateClock(serverNowMs: number): void {
        if (Number.isFinite(serverNowMs)) {
            this.serverOffsetMs = serverNowMs - this.timers.now();
        }
    }

    private schedulePendingTimeout(pending: PendingRequest): void {
        this.clearPendingTimer(pending);
        pending.timer = this.timers.setTimeout(() => {
            pending.timer = null;
            this.handlePendingTimeout(pending);
        }, this.requestTimeoutMs);
    }

    private handlePendingTimeout(pending: PendingRequest): void {
        if (this.pendingRequests.get(pending.requestId) !== pending) {
            return;
        }
        if (this.status === "connecting" || this.status === "reconnecting") {
            return;
        }
        const socket = this.socket;
        if (this.status === "connected" && socket !== null && pending.timeoutRetries < MAX_TIMEOUT_RETRIES) {
            pending.timeoutRetries += 1;
            if (!this.sendOnOpenSocket(socket, pending.message)) {
                this.expirePendingRequest(pending);
                return;
            }
            this.schedulePendingTimeout(pending);
            return;
        }
        this.expirePendingRequest(pending);
    }

    private expirePendingRequest(pending: PendingRequest): void {
        if (this.pendingRequests.get(pending.requestId) !== pending) {
            return;
        }
        this.clearPendingTimer(pending);
        this.pendingRequests.delete(pending.requestId);
        this.lastErrorMessage = REQUEST_TIMEOUT_MESSAGE;
        this.notifyActionError(REQUEST_TIMEOUT_CODE, REQUEST_TIMEOUT_MESSAGE, pending.requestId);
        this.notifyStateChange();
    }

    private clearPendingRequest(requestId: string): boolean {
        const pending = this.pendingRequests.get(requestId);
        if (pending === undefined) {
            return false;
        }
        this.clearPendingTimer(pending);
        this.pendingRequests.delete(requestId);
        return true;
    }

    private clearPendingTimer(pending: PendingRequest): void {
        if (pending.timer !== null) {
            this.timers.clearTimeout(pending.timer);
            pending.timer = null;
        }
    }

    private suspendPendingTimers(): void {
        for (const pending of this.pendingRequests.values()) {
            this.clearPendingTimer(pending);
        }
    }

    private clearAllPendingRequests(): void {
        for (const pending of this.pendingRequests.values()) {
            this.clearPendingTimer(pending);
        }
        this.pendingRequests.clear();
    }

    private updatePrivateState(next: Views["privateState"]): void {
        this.privateState = next;
        this.notifyPrivateState(next);
        this.notifyStateChange();
    }

    private generateRequestId(): string {
        const cryptoSource = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
        const uuid = cryptoSource?.randomUUID?.();
        if (typeof uuid === "string" && uuid.length > 0) {
            return uuid;
        }
        this.requestCounter += 1;
        const timestamp = this.timers.now().toString(36);
        const counter = this.requestCounter.toString(36);
        const random = Math.floor(this.randomFn() * 0xffffffff).toString(36);
        return `req-${timestamp}-${counter}-${random}`;
    }

    private setStatus(next: OnlineConnectionStatus): void {
        if (this.status === next) {
            return;
        }
        this.status = next;
        for (const listener of Array.from(this.connectionListeners)) {
            listener(next);
        }
        this.notifyStateChange();
    }

    private notifySnapshot(snapshot: Views["snapshot"]): void {
        for (const listener of Array.from(this.snapshotListeners)) {
            listener(snapshot);
        }
    }

    private notifyPrivateState(state: Views["privateState"]): void {
        for (const listener of Array.from(this.privateStateListeners)) {
            listener(state);
        }
    }

    private notifyActionError(code: string, message: string, requestId: string | null): void {
        for (const listener of Array.from(this.actionErrorListeners)) {
            listener(code, message, requestId);
        }
    }

    private notifyStateChange(): void {
        for (const listener of Array.from(this.stateChangeListeners)) {
            listener();
        }
    }
}
