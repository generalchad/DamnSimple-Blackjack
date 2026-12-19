// src/multiplayer/OnlineClient.ts
import { OnlineConnectionStatus } from "../game/TableSession";
import { buildWebSocketUrl } from "./ClientConfig";
import {
    ClientMessage,
    PrivatePlayerState,
    PROTOCOL_VERSION,
    PublicTableSnapshot,
    ServerMessage,
    TableEvent,
} from "./Protocol";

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

const SERVER_MESSAGE_TYPES: ReadonlySet<string> = new Set([
    "welcome",
    "pong",
    "snapshot",
    "event",
    "private_state",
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
    webSocketFactory?: (url: string) => WebSocketLike;
    timers?: TimerFunctions;
    randomFn?: () => number;
    requestTimeoutMs?: number;
}

export type RecoveryCodeResult = { ok: true; recoveryCode: string } | { ok: false; error: string };

export type RedeemRecoveryCodeResult =
    | { ok: true; guestId: string; balanceHalfChips: number; newRecoveryCode: string }
    | { ok: false; error: string; retryAfterMs?: number };

export type ChipResetResult =
    { ok: true; balanceHalfChips: number } | { ok: false; error: string; cooldownEndsAtMs?: number };

type HttpPostResult =
    | { ok: true; status: number; body: Record<string, unknown> }
    | { ok: false; status: number; error: string; body: Record<string, unknown> | null };

interface PendingRequest {
    readonly requestId: string;
    readonly message: ClientMessage;
    timer: unknown | null;
    timeoutRetries: number;
}

const DEFAULT_TIMERS: TimerFunctions = {
    setTimeout: (callback, delayMs) => globalThis.setTimeout(callback, delayMs),
    clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
    now: () => Date.now(),
};

function defaultFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    return globalThis.fetch(input, init);
}

function defaultWebSocketFactory(url: string): WebSocketLike {
    return new WebSocket(url) as unknown as WebSocketLike;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseServerMessage(raw: unknown): ServerMessage | null {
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
    return parsed as unknown as ServerMessage;
}

function errorMessage(error: unknown): string {
    return error instanceof Error && error.message.length > 0 ? error.message : "NETWORK_ERROR";
}

function readErrorCode(body: Record<string, unknown> | null, status: number): string {
    if (body !== null && typeof body.error === "string" && body.error.length > 0) {
        return body.error;
    }
    return `HTTP_${status}`;
}

function readOptionalNumber(body: Record<string, unknown> | null, key: string): number | undefined {
    if (body === null) {
        return undefined;
    }
    const value = body[key];
    return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function readSessionGuestId(body: Record<string, unknown>): string | null {
    const guestId = body.guestId;
    const balance = body.balanceHalfChips;
    if (typeof guestId !== "string" || guestId.length === 0 || typeof balance !== "number") {
        return null;
    }
    return guestId;
}

/** Joins a configured service base URL with an absolute API path without producing `//`. */
export function joinServiceUrl(baseUrl: string, path: string): string {
    const trimmedBase = baseUrl.replace(/\/+$/, "");
    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    return trimmedBase === "" ? normalizedPath : `${trimmedBase}${normalizedPath}`;
}

/**
 * Browser-side WebSocket and HTTP client for an online table. All browser I/O
 * is injected so it can be exercised in Node tests without a network.
 */
export class OnlineClient {
    private readonly serviceUrl: string;
    private readonly pageOrigin: string;
    private readonly fetchFn: typeof fetch;
    private readonly webSocketFactory: (url: string) => WebSocketLike;
    private readonly timers: TimerFunctions;
    private readonly randomFn: () => number;
    private readonly requestTimeoutMs: number;

    private status: OnlineConnectionStatus = "disconnected";
    private socket: WebSocketLike | null = null;
    private snapshot: PublicTableSnapshot | null = null;
    private privateState: PrivatePlayerState | null = null;
    private lastSeq: number | null = null;
    private serverOffsetMs = 0;
    private lastErrorMessage: string | null = null;
    private currentGuestId: string | null = null;
    private reconnectStopped = false;
    private reconnectAttempt = 0;
    private reconnectTimer: unknown | null = null;
    private connectGeneration = 0;
    private activeConnectPromise: Promise<void> | null = null;
    private requestCounter = 0;

    private readonly pendingRequests = new Map<string, PendingRequest>();

    private readonly snapshotListeners = new Set<(snapshot: PublicTableSnapshot) => void>();
    private readonly eventListeners = new Set<(event: TableEvent) => void>();
    private readonly privateStateListeners = new Set<(state: PrivatePlayerState) => void>();
    private readonly connectionListeners = new Set<(status: OnlineConnectionStatus) => void>();
    private readonly actionErrorListeners = new Set<
        (code: string, message: string, requestId: string | null) => void
    >();
    private readonly stateChangeListeners = new Set<() => void>();

    public constructor(options: OnlineClientOptions) {
        this.serviceUrl = options.serviceUrl;
        const locationOrigin = typeof globalThis.location !== "undefined" ? globalThis.location.origin : undefined;
        this.pageOrigin = options.pageOrigin ?? locationOrigin ?? DEFAULT_PAGE_ORIGIN;
        this.fetchFn = options.fetchFn ?? defaultFetch;
        this.webSocketFactory = options.webSocketFactory ?? defaultWebSocketFactory;
        this.timers = options.timers ?? DEFAULT_TIMERS;
        this.randomFn = options.randomFn ?? Math.random;
        this.requestTimeoutMs = options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
    }

    public onSnapshot(callback: (snapshot: PublicTableSnapshot) => void): () => void {
        this.snapshotListeners.add(callback);
        return () => {
            this.snapshotListeners.delete(callback);
        };
    }

    public onEvent(callback: (event: TableEvent) => void): () => void {
        this.eventListeners.add(callback);
        return () => {
            this.eventListeners.delete(callback);
        };
    }

    public onPrivateState(callback: (state: PrivatePlayerState) => void): () => void {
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
        this.cancelReconnectTimer();
        this.detachAndCloseSocket("reconnect");
        return this.startConnection(false);
    }

    /** Deliberate exit: stops reconnects, drops pending requests and closes the socket. */
    public disconnect(): void {
        this.reconnectStopped = true;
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

    public getSnapshot(): PublicTableSnapshot | null {
        return this.snapshot;
    }

    public getPrivateState(): PrivatePlayerState | null {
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

    public async generateRecoveryCode(): Promise<RecoveryCodeResult> {
        const result = await this.postJson("/api/recovery/generate", "{}");
        if (!result.ok) {
            return { ok: false, error: result.error };
        }
        const recoveryCode = result.body.recoveryCode;
        if (typeof recoveryCode !== "string" || recoveryCode.length === 0) {
            return { ok: false, error: "INVALID_RESPONSE" };
        }
        if (this.privateState !== null && !this.privateState.hasRecoveryCode) {
            this.updatePrivateState({ ...this.privateState, hasRecoveryCode: true });
        }
        return { ok: true, recoveryCode };
    }

    public async redeemRecoveryCode(recoveryCode: string): Promise<RedeemRecoveryCodeResult> {
        const result = await this.postJson("/api/recovery/redeem", JSON.stringify({ recoveryCode }));
        if (!result.ok) {
            const retryAfterMs = readOptionalNumber(result.body, "retryAfterMs");
            return retryAfterMs === undefined
                ? { ok: false, error: result.error }
                : { ok: false, error: result.error, retryAfterMs };
        }
        const guestId = result.body.guestId;
        const balanceHalfChips = result.body.balanceHalfChips;
        const newRecoveryCode = result.body.newRecoveryCode;
        if (
            typeof guestId !== "string" ||
            guestId.length === 0 ||
            typeof balanceHalfChips !== "number" ||
            typeof newRecoveryCode !== "string" ||
            newRecoveryCode.length === 0
        ) {
            return { ok: false, error: "INVALID_RESPONSE" };
        }
        const guestChanged = this.currentGuestId !== null && this.currentGuestId !== guestId;
        this.currentGuestId = guestId;
        if (this.privateState !== null) {
            this.updatePrivateState({ ...this.privateState, guestId, balanceHalfChips, hasRecoveryCode: true });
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
        return { ok: true, guestId, balanceHalfChips, newRecoveryCode };
    }

    public async requestChipReset(): Promise<ChipResetResult> {
        const result = await this.postJson("/api/chips/reset", "{}");
        if (!result.ok) {
            const cooldownEndsAtMs = readOptionalNumber(result.body, "cooldownEndsAtMs");
            return cooldownEndsAtMs === undefined
                ? { ok: false, error: result.error }
                : { ok: false, error: result.error, cooldownEndsAtMs };
        }
        const balanceHalfChips = result.body.balanceHalfChips;
        if (typeof balanceHalfChips !== "number" || !Number.isSafeInteger(balanceHalfChips) || balanceHalfChips < 0) {
            return { ok: false, error: "INVALID_RESPONSE" };
        }
        if (this.privateState !== null) {
            this.updatePrivateState({ ...this.privateState, balanceHalfChips });
        }
        return { ok: true, balanceHalfChips };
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
        const session = await this.postJson("/api/session", "{}");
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
        const guestId = readSessionGuestId(session.body);
        if (guestId === null) {
            this.lastErrorMessage = "INVALID_RESPONSE";
            this.notifyStateChange();
            if (isReconnect) {
                this.scheduleReconnect();
            } else {
                this.setStatus("offline");
            }
            return;
        }
        this.currentGuestId = guestId;

        let socket: WebSocketLike;
        try {
            const url = buildWebSocketUrl(this.serviceUrl, this.pageOrigin);
            socket = this.webSocketFactory(url);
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
            const message = parseServerMessage(event.data);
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

    private handleSocketOpen(socket: WebSocketLike): void {
        this.reconnectAttempt = 0;
        this.sendOnOpenSocket(socket, { type: "hello", protocolVersion: PROTOCOL_VERSION });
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
        this.detachSocketHandlers(socket);
        this.socket = null;
        this.suspendPendingTimers();
        if (this.reconnectStopped) {
            return;
        }
        this.scheduleReconnect();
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

    private handleServerMessage(message: ServerMessage): void {
        switch (message.type) {
            case "welcome":
                this.updateClock(message.serverNowMs);
                this.lastErrorMessage = null;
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

    private handleTableEvent(event: TableEvent): void {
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

    private updatePrivateState(next: PrivatePlayerState): void {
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

    private async postJson(path: string, body: string): Promise<HttpPostResult> {
        let response: Response;
        try {
            response = await this.fetchFn(joinServiceUrl(this.serviceUrl, path), {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body,
            });
        } catch (error) {
            return { ok: false, status: 0, error: errorMessage(error), body: null };
        }

        let payload: unknown = null;
        try {
            payload = await response.json();
        } catch {
            payload = null;
        }
        const bodyRecord = isRecord(payload) ? payload : null;

        if (!response.ok) {
            return {
                ok: false,
                status: response.status,
                error: readErrorCode(bodyRecord, response.status),
                body: bodyRecord,
            };
        }
        if (bodyRecord === null) {
            return { ok: false, status: response.status, error: "INVALID_RESPONSE", body: null };
        }
        return { ok: true, status: response.status, body: bodyRecord };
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

    private notifySnapshot(snapshot: PublicTableSnapshot): void {
        for (const listener of Array.from(this.snapshotListeners)) {
            listener(snapshot);
        }
    }

    private notifyPrivateState(state: PrivatePlayerState): void {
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
