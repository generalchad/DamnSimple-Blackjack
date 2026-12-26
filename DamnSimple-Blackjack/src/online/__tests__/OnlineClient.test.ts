import { DEFAULT_RULES_CONFIG } from "../../game/rules/RulesConfig";
import { OnlineConnectionStatus } from "../../game/TableSession";
import {
    joinServiceUrl,
    OnlineClient,
    OnlineClientOptions,
    TimerFunctions,
    WebSocketCloseEventLike,
    WebSocketLike,
    WebSocketMessageEventLike,
    WEBSOCKET_CLOSED,
    WEBSOCKET_CONNECTING,
    WEBSOCKET_OPEN,
} from "../OnlineClient";
import {
    ClientMessage,
    LegalActions,
    PrivatePlayerState,
    PROTOCOL_VERSION,
    PublicTableSnapshot,
    ServerMessage,
} from "../../multiplayer/Protocol";

interface ScheduledTimer {
    readonly id: number;
    readonly callback: () => void;
    readonly delayMs: number;
    readonly atMs: number;
}

class FakeTimers implements TimerFunctions {
    public readonly scheduledDelays: number[] = [];
    private currentMs = 1_000;
    private nextId = 1;
    private readonly timers = new Map<number, ScheduledTimer>();

    public setTimeout(callback: () => void, delayMs: number): unknown {
        const id = this.nextId++;
        this.timers.set(id, { id, callback, delayMs, atMs: this.currentMs + delayMs });
        this.scheduledDelays.push(delayMs);
        return id;
    }

    public clearTimeout(handle: unknown): void {
        this.timers.delete(handle as number);
    }

    public now(): number {
        return this.currentMs;
    }

    public advanceBy(ms: number): void {
        this.currentMs += ms;
    }

    public pendingDelays(): number[] {
        return Array.from(this.timers.values())
            .map((timer) => timer.delayMs)
            .sort((left, right) => left - right);
    }

    public pendingCount(): number {
        return this.timers.size;
    }

    public runNext(): void {
        let next: ScheduledTimer | null = null;
        for (const timer of this.timers.values()) {
            if (next === null || timer.atMs < next.atMs || (timer.atMs === next.atMs && timer.id < next.id)) {
                next = timer;
            }
        }
        if (next === null) {
            throw new Error("No scheduled timer");
        }
        this.timers.delete(next.id);
        this.currentMs = Math.max(this.currentMs, next.atMs);
        next.callback();
    }
}

class FakeSocket implements WebSocketLike {
    public readyState = WEBSOCKET_CONNECTING;
    public onopen: (() => void) | null = null;
    public onmessage: ((event: WebSocketMessageEventLike) => void) | null = null;
    public onerror: ((event?: unknown) => void) | null = null;
    public onclose: ((event: WebSocketCloseEventLike) => void) | null = null;
    public readonly sent: string[] = [];
    public readonly closeCalls: Array<{ code: number | undefined; reason: string | undefined }> = [];

    public constructor(public readonly url: string) {}

    public send(data: string): void {
        if (this.readyState !== WEBSOCKET_OPEN) {
            throw new Error("Socket is not open");
        }
        this.sent.push(data);
    }

    public close(code?: number, reason?: string): void {
        this.readyState = WEBSOCKET_CLOSED;
        this.closeCalls.push({ code, reason });
    }

    public open(): void {
        this.readyState = WEBSOCKET_OPEN;
        this.onopen?.();
    }

    public receive(message: ServerMessage): void {
        this.onmessage?.({ data: JSON.stringify(message) });
    }

    public serverClose(): void {
        this.readyState = WEBSOCKET_CLOSED;
        this.onclose?.({ code: 1006, reason: "" });
    }

    public messages(): Array<Record<string, unknown>> {
        return this.sent.map((raw) => JSON.parse(raw) as Record<string, unknown>);
    }

    public messageTypes(): string[] {
        return this.messages().map((message) => String(message.type));
    }
}

interface FetchCall {
    readonly url: string;
    readonly init: RequestInit | undefined;
}

interface Harness {
    readonly client: OnlineClient;
    readonly timers: FakeTimers;
    readonly sockets: FakeSocket[];
    readonly fetchCalls: FetchCall[];
}

function jsonResponse(body: unknown, status = 200): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body,
    } as unknown as Response;
}

function sessionBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        guestId: "guest-1",
        balanceCents: 98050,
        hasRecoveryCode: false,
        protocolVersion: PROTOCOL_VERSION,
        maxSeats: 7,
        ...overrides,
    };
}

function createHarness(
    handler: (url: string, init: RequestInit | undefined) => Response | Promise<Response>,
    options: { serviceUrl?: string; pageOrigin?: string; randomFn?: () => number; requestTimeoutMs?: number } = {},
): Harness {
    const timers = new FakeTimers();
    const sockets: FakeSocket[] = [];
    const fetchCalls: FetchCall[] = [];
    const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        fetchCalls.push({ url, init });
        return handler(url, init);
    }) as typeof fetch;
    const clientOptions: OnlineClientOptions = {
        serviceUrl: options.serviceUrl ?? "https://game.example/mp",
        pageOrigin: options.pageOrigin ?? "https://game.example",
        fetchFn,
        webSocketFactory: (url: string) => {
            const socket = new FakeSocket(url);
            sockets.push(socket);
            return socket;
        },
        timers,
        randomFn: options.randomFn ?? (() => 0),
        requestTimeoutMs: options.requestTimeoutMs ?? 5000,
    };
    const client = new OnlineClient(clientOptions);
    return { client, timers, sockets, fetchCalls };
}

function sessionOnlyHandler(url: string): Response {
    if (url.endsWith("/api/session")) {
        return jsonResponse(sessionBody());
    }
    throw new Error(`Unexpected request: ${url}`);
}

async function flushAsync(): Promise<void> {
    await new Promise<void>((resolve) => setImmediate(resolve));
}

function welcomeMessage(harness: Harness, guestId = "guest-1"): ServerMessage {
    return {
        type: "welcome",
        protocolVersion: PROTOCOL_VERSION,
        guestId,
        tableId: "table-1",
        serverNowMs: harness.timers.now(),
    };
}

async function connectAndOpen(harness: Harness, guestId = "guest-1"): Promise<FakeSocket> {
    await harness.client.connect();
    const socket = harness.sockets[harness.sockets.length - 1];
    socket.open();
    socket.receive(welcomeMessage(harness, guestId));
    return socket;
}

const DEFAULT_LEGAL_ACTIONS: LegalActions = {
    canBet: true,
    canPass: true,
    canSameBet: true,
    canHit: false,
    canStand: false,
    canDouble: false,
    canSplit: false,
    canTakeInsurance: false,
    canDeclineInsurance: false,
    canLeave: true,
    leaveRequiresWarning: false,
    canResetChips: false,
};

function makeSnapshot(seq: number, overrides: Partial<PublicTableSnapshot> = {}): PublicTableSnapshot {
    return {
        protocolVersion: PROTOCOL_VERSION,
        tableId: "table-1",
        maxSeats: 7,
        seq,
        phase: "Betting",
        roundId: "round-1",
        roundNumber: 1,
        shoeCardsRemaining: 200,
        rules: DEFAULT_RULES_CONFIG,
        dealer: { cards: [], visibleScore: 0, visibleIsSoft: false, holeCardRevealed: false },
        seats: [],
        actingSeatIndex: null,
        actingHandId: null,
        phaseDeadlineMs: null,
        serverNowMs: 10_000,
        ...overrides,
    };
}

function makePrivateState(overrides: Partial<PrivatePlayerState> = {}): PrivatePlayerState {
    return {
        guestId: "guest-1",
        tableId: "table-1",
        seatIndex: 0,
        seatId: "seat-1",
        balanceCents: 98050,
        lastBetChips: 25,
        betDecisionId: "decision-1",
        legalActions: DEFAULT_LEGAL_ACTIONS,
        resetCooldownEndsAtMs: null,
        hasRecoveryCode: false,
        ...overrides,
    };
}

function hitMessage(requestId: string): ClientMessage {
    return {
        type: "hit",
        requestId,
        roundId: "round-1",
        seatId: "seat-1",
        handId: "hand-1",
    };
}

describe("joinServiceUrl", () => {
    it("joins root and path bases without producing double slashes", () => {
        expect(joinServiceUrl("/", "/api/session")).toBe("/api/session");
        expect(joinServiceUrl("/mp/", "/api/session")).toBe("/mp/api/session");
        expect(joinServiceUrl("https://example.com/", "/api/recovery/redeem")).toBe(
            "https://example.com/api/recovery/redeem",
        );
        expect(joinServiceUrl("https://example.com/mp", "api/chips/reset")).toBe(
            "https://example.com/mp/api/chips/reset",
        );
    });
});

describe("OnlineClient session bootstrap", () => {
    it("posts /api/session with credentials, connects WS and sends hello", async () => {
        const harness = createHarness(sessionOnlyHandler, { serviceUrl: "/", pageOrigin: "https://game.example" });
        const statuses: OnlineConnectionStatus[] = [];
        harness.client.onConnectionStateChanged((status) => statuses.push(status));

        await harness.client.connect();
        expect(harness.fetchCalls).toHaveLength(1);
        expect(harness.fetchCalls[0].url).toBe("/api/session");
        expect(harness.fetchCalls[0].init).toMatchObject({
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: "{}",
        });
        expect(harness.client.getConnectionStatus()).toBe("connecting");
        expect(harness.sockets).toHaveLength(1);
        expect(harness.sockets[0].url).toBe("wss://game.example/ws");

        harness.sockets[0].open();
        expect(harness.client.getConnectionStatus()).toBe("connecting");
        expect(harness.sockets[0].messages()).toEqual([{ type: "hello", protocolVersion: PROTOCOL_VERSION }]);

        harness.sockets[0].receive(welcomeMessage(harness));
        expect(harness.client.getConnectionStatus()).toBe("connected");
        expect(harness.sockets[0].messages()).toEqual([{ type: "hello", protocolVersion: PROTOCOL_VERSION }]);
        expect(statuses).toEqual(["connecting", "connected"]);
    });

    it("joins absolute service base paths for HTTP and WS", async () => {
        const harness = createHarness(sessionOnlyHandler);
        await harness.client.connect();
        expect(harness.fetchCalls[0].url).toBe("https://game.example/mp/api/session");
        expect(harness.sockets[0].url).toBe("wss://game.example/mp/ws");
    });

    it("tracks clock offset, snapshot and private state updates", async () => {
        const harness = createHarness(sessionOnlyHandler);
        const socket = await connectAndOpen(harness);
        const snapshots: PublicTableSnapshot[] = [];
        const states: PrivatePlayerState[] = [];
        let stateChanges = 0;
        harness.client.onSnapshot((snapshot) => snapshots.push(snapshot));
        harness.client.onPrivateState((state) => states.push(state));
        harness.client.onStateChange(() => {
            stateChanges += 1;
        });

        socket.receive({
            type: "welcome",
            protocolVersion: PROTOCOL_VERSION,
            guestId: "guest-1",
            tableId: "table-1",
            serverNowMs: harness.timers.now() + 250,
        });
        expect(harness.client.getServerNowMs()).toBe(harness.timers.now() + 250);

        const snapshot = makeSnapshot(4, { serverNowMs: harness.timers.now() + 750 });
        socket.receive({ type: "snapshot", snapshot });
        expect(snapshots).toEqual([snapshot]);
        expect(harness.client.getSnapshot()).toEqual(snapshot);
        expect(harness.client.getLastSeq()).toBe(4);
        expect(harness.client.getServerNowMs()).toBe(harness.timers.now() + 750);

        const privateState = makePrivateState({ balanceCents: 61700 });
        socket.receive({ type: "private_state", state: privateState });
        expect(states).toEqual([privateState]);
        expect(harness.client.getPrivateState()).toEqual(privateState);
        expect(stateChanges).toBeGreaterThan(0);

        harness.timers.advanceBy(300);
        expect(harness.client.getServerNowMs()).toBe(harness.timers.now() + 750);
    });

    it("transitions to offline on a network error or non-2xx session response", async () => {
        const networkHarness = createHarness(() => Promise.reject(new Error("Failed to fetch")));
        const statuses: OnlineConnectionStatus[] = [];
        networkHarness.client.onConnectionStateChanged((status) => statuses.push(status));
        await networkHarness.client.connect();
        expect(networkHarness.client.getConnectionStatus()).toBe("offline");
        expect(networkHarness.client.getLastErrorMessage()).toBe("Failed to fetch");
        expect(networkHarness.sockets).toHaveLength(0);
        expect(networkHarness.timers.pendingCount()).toBe(0);
        expect(statuses).toEqual(["connecting", "offline"]);

        const httpHarness = createHarness(() => jsonResponse({ error: "UNAVAILABLE" }, 503));
        await httpHarness.client.connect();
        expect(httpHarness.client.getConnectionStatus()).toBe("offline");
        expect(httpHarness.client.getLastErrorMessage()).toBe("UNAVAILABLE");
        expect(httpHarness.sockets).toHaveLength(0);
    });
});

describe("OnlineClient events and sequencing", () => {
    it("delivers ordered events, ignores duplicates and reloads snapshots on seq gaps", async () => {
        const harness = createHarness(sessionOnlyHandler);
        const socket = await connectAndOpen(harness);
        socket.receive({ type: "snapshot", snapshot: makeSnapshot(5) });
        const received: number[] = [];
        harness.client.onEvent((event) => received.push(event.seq));

        const event6 = {
            type: "seat_passed" as const,
            seq: 6,
            tableId: "table-1",
            serverNowMs: 10_100,
            seatIndex: 0,
            seatId: "seat-1",
        };
        socket.receive({ type: "event", event: event6 });
        expect(received).toEqual([6]);
        expect(harness.client.getLastSeq()).toBe(6);

        socket.receive({ type: "event", event: event6 });
        socket.receive({ type: "event", event: { ...event6, seq: 4 } });
        expect(received).toEqual([6]);
        expect(harness.client.getLastSeq()).toBe(6);

        const sentBeforeGap = socket.sent.length;
        socket.receive({ type: "event", event: { ...event6, seq: 8 } });
        expect(received).toEqual([6]);
        expect(harness.client.getLastSeq()).toBe(6);
        expect(socket.sent.length).toBe(sentBeforeGap + 1);
        expect(JSON.parse(socket.sent[socket.sent.length - 1])).toEqual({ type: "request_snapshot" });

        const snapshot8 = makeSnapshot(8);
        socket.receive({ type: "snapshot", snapshot: snapshot8 });
        expect(harness.client.getLastSeq()).toBe(8);
        socket.receive({ type: "event", event: { ...event6, seq: 9 } });
        expect(received).toEqual([6, 9]);
    });
});

describe("OnlineClient actions and pending requests", () => {
    it("waits for a committed Cashier hold and never repeats the visit on reconnect", async () => {
        const harness = createHarness(sessionOnlyHandler);
        const { client } = harness;
        const visit = jest.fn();
        expect(client.reserveForCashier(visit)).toBe(false);
        const socket = await connectAndOpen(harness);
        socket.receive({ type: "private_state", state: makePrivateState() });
        expect(client.reserveForCashier(visit)).toBe(true);
        const message = socket.messages().find((m) => m.type === "visit_cashier");
        expect(message).toMatchObject({ seatId: "seat-1" });
        expect(client.reserveForCashier(visit)).toBe(false);
        expect(visit).not.toHaveBeenCalled();
        socket.receive({ type: "action_ack", requestId: String(message?.requestId), seq: 2, serverNowMs: 1000 });
        expect(visit).not.toHaveBeenCalled();
        const held = makePrivateState({ cashierUntilMs: client.getServerNowMs() + 60000 });
        socket.receive({ type: "private_state", state: held });
        socket.receive({ type: "private_state", state: held });
        expect(visit).toHaveBeenCalledTimes(1);
        expect(visit).toHaveBeenCalledWith(60000);
        socket.receive({ type: "private_state", state: makePrivateState() });
        expect(client.reserveForCashier(visit)).toBe(true);
        socket.serverClose();
        expect(client.isRequestInFlight()).toBe(false);
    });

    it("never queues offline actions and generates unique request IDs when connected", async () => {
        const harness = createHarness(sessionOnlyHandler);
        expect(harness.client.sendAction((requestId) => hitMessage(requestId))).toBeNull();
        expect(harness.client.isRequestInFlight()).toBe(false);

        const socket = await connectAndOpen(harness);
        const firstId = harness.client.sendAction((requestId) => hitMessage(requestId));
        const secondId = harness.client.sendAction((requestId) => hitMessage(requestId));
        expect(firstId).toBeTruthy();
        expect(secondId).toBeTruthy();
        expect(firstId).not.toBe(secondId);
        expect(harness.client.isRequestInFlight()).toBe(true);

        const hits = socket.messages().filter((message) => message.type === "hit");
        expect(hits).toHaveLength(2);
        expect(hits.map((message) => message.requestId)).toEqual([firstId, secondId]);
        expect(harness.timers.pendingDelays()).toEqual([5000, 5000]);

        socket.receive({
            type: "action_ack",
            requestId: firstId as string,
            seq: 1,
            serverNowMs: harness.timers.now(),
        });
        expect(harness.client.isRequestInFlight()).toBe(true);
        socket.receive({
            type: "action_ack",
            requestId: secondId as string,
            seq: 2,
            serverNowMs: harness.timers.now(),
        });
        expect(harness.client.isRequestInFlight()).toBe(false);
        expect(harness.timers.pendingDelays()).toEqual([]);
    });

    it("retries a timed-out action once with the same requestId, then emits an error", async () => {
        const harness = createHarness(sessionOnlyHandler);
        const socket = await connectAndOpen(harness);
        const errors: Array<{ code: string; message: string; requestId: string | null }> = [];
        harness.client.onActionError((code, message, requestId) => errors.push({ code, message, requestId }));

        const requestId = harness.client.sendAction((id) => hitMessage(id));
        expect(requestId).toBeTruthy();
        expect(harness.timers.pendingDelays()).toEqual([5000]);

        harness.timers.runNext();
        const hitsAfterRetry = socket.messages().filter((message) => message.type === "hit");
        expect(hitsAfterRetry).toHaveLength(2);
        expect(hitsAfterRetry.map((message) => message.requestId)).toEqual([requestId, requestId]);
        expect(harness.timers.pendingDelays()).toEqual([5000]);

        harness.timers.runNext();
        expect(harness.client.isRequestInFlight()).toBe(false);
        expect(harness.timers.pendingCount()).toBe(0);
        expect(errors).toHaveLength(1);
        expect(errors[0].requestId).toBe(requestId);
        expect(errors[0].code).toBe("REQUEST_TIMEOUT");
        expect(errors[0].message.length).toBeGreaterThan(0);
        expect(harness.client.getLastErrorMessage()).toBe(errors[0].message);
    });

    it("re-sends a pending action with the same requestId after a transient reconnect", async () => {
        const harness = createHarness(sessionOnlyHandler);
        const firstSocket = await connectAndOpen(harness);
        const connectionStatuses: OnlineConnectionStatus[] = [];
        harness.client.onConnectionStateChanged((status) => connectionStatuses.push(status));
        const requestId = harness.client.sendAction((id) => hitMessage(id));
        expect(requestId).toBeTruthy();

        firstSocket.serverClose();
        expect(harness.client.getConnectionStatus()).toBe("reconnecting");
        expect(harness.timers.pendingDelays()).toEqual([1000]);

        harness.timers.runNext();
        await flushAsync();
        expect(harness.fetchCalls).toHaveLength(2);
        expect(harness.sockets).toHaveLength(2);
        const secondSocket = harness.sockets[1];
        secondSocket.open();
        expect(harness.client.getConnectionStatus()).toBe("reconnecting");
        expect(secondSocket.messageTypes()).toEqual(["hello"]);
        secondSocket.receive(welcomeMessage(harness));
        expect(harness.client.getConnectionStatus()).toBe("connected");
        expect(connectionStatuses).toContain("reconnecting");
        expect(secondSocket.messageTypes()).toEqual(["hello", "hit"]);
        const resent = secondSocket.messages()[1];
        expect(resent.requestId).toBe(requestId);
        expect(harness.client.isRequestInFlight()).toBe(true);

        secondSocket.receive({
            type: "action_ack",
            requestId: requestId as string,
            seq: 1,
            serverNowMs: harness.timers.now(),
        });
        expect(harness.client.isRequestInFlight()).toBe(false);
        expect(harness.timers.pendingCount()).toBe(0);
    });

    it("clears pending state on action_error and exposes the error message", async () => {
        const harness = createHarness(sessionOnlyHandler);
        const socket = await connectAndOpen(harness);
        const errors: Array<{ code: string; message: string; requestId: string | null }> = [];
        harness.client.onActionError((code, message, requestId) => errors.push({ code, message, requestId }));
        const requestId = harness.client.sendAction((id) => hitMessage(id));

        socket.receive({
            type: "action_error",
            requestId,
            code: "ILLEGAL_ACTION",
            message: "You cannot hit that hand.",
            serverNowMs: harness.timers.now(),
        });
        expect(harness.client.isRequestInFlight()).toBe(false);
        expect(harness.timers.pendingCount()).toBe(0);
        expect(errors).toEqual([{ code: "ILLEGAL_ACTION", message: "You cannot hit that hand.", requestId }]);
        expect(harness.client.getLastErrorMessage()).toBe("You cannot hit that hand.");

        harness.client.clearLastError();
        expect(harness.client.getLastErrorMessage()).toBeNull();
    });
});

describe("OnlineClient reconnect policy", () => {
    it("backs off exponentially from 1s to a 15s cap with jitter", async () => {
        let failSessions = false;
        const harness = createHarness((url) => {
            if (!url.endsWith("/api/session")) {
                throw new Error(`Unexpected request: ${url}`);
            }
            if (failSessions) {
                return Promise.reject(new Error("service down"));
            }
            return jsonResponse(sessionBody());
        });
        const socket = await connectAndOpen(harness);
        failSessions = true;
        socket.serverClose();
        expect(harness.client.getConnectionStatus()).toBe("reconnecting");
        expect(harness.timers.pendingDelays()).toEqual([1000]);

        const expectedDelays = [2000, 4000, 8000, 15000, 15000];
        for (const expectedDelay of expectedDelays) {
            harness.timers.runNext();
            await flushAsync();
            expect(harness.timers.pendingDelays()).toEqual([expectedDelay]);
            expect(harness.client.getConnectionStatus()).toBe("reconnecting");
        }
        expect(harness.timers.scheduledDelays).toEqual([1000, 2000, 4000, 8000, 15000, 15000]);
        expect(harness.client.getLastErrorMessage()).toBe("service down");
    });

    it("adds up to 20 percent jitter using randomFn", async () => {
        const harness = createHarness(sessionOnlyHandler, { randomFn: () => 1 });
        const socket = await connectAndOpen(harness);
        socket.serverClose();
        expect(harness.timers.pendingDelays()).toEqual([1200]);
    });

    it("stops reconnecting on deliberate disconnect and clears pending work", async () => {
        const harness = createHarness(sessionOnlyHandler);
        const socket = await connectAndOpen(harness);
        harness.client.sendAction((id) => hitMessage(id));
        const statuses: OnlineConnectionStatus[] = [];
        harness.client.onConnectionStateChanged((status) => statuses.push(status));

        harness.client.disconnect();
        expect(harness.client.getConnectionStatus()).toBe("disconnected");
        expect(statuses).toEqual(["disconnected"]);
        expect(socket.closeCalls).toHaveLength(1);
        expect(harness.client.isRequestInFlight()).toBe(false);
        expect(harness.timers.pendingCount()).toBe(0);
        expect(harness.client.sendAction((id) => hitMessage(id))).toBeNull();
    });

    it("stops reconnecting on session_replaced and version_mismatch", async () => {
        const replacedHarness = createHarness(sessionOnlyHandler);
        const replacedSocket = await connectAndOpen(replacedHarness);
        replacedHarness.client.sendAction((id) => hitMessage(id));
        replacedSocket.receive({
            type: "session_replaced",
            serverNowMs: replacedHarness.timers.now(),
        });
        expect(replacedHarness.client.getConnectionStatus()).toBe("session_replaced");
        expect(replacedSocket.closeCalls).toHaveLength(1);
        expect(replacedHarness.client.isRequestInFlight()).toBe(false);
        expect(replacedHarness.timers.pendingCount()).toBe(0);
        await flushAsync();
        expect(replacedHarness.sockets).toHaveLength(1);

        const mismatchHarness = createHarness(sessionOnlyHandler);
        const mismatchSocket = await connectAndOpen(mismatchHarness);
        mismatchHarness.client.sendAction((id) => hitMessage(id));
        mismatchSocket.receive({
            type: "version_mismatch",
            serverProtocolVersion: PROTOCOL_VERSION + 1,
            clientProtocolVersion: PROTOCOL_VERSION,
            serverNowMs: mismatchHarness.timers.now(),
        });
        expect(mismatchHarness.client.getConnectionStatus()).toBe("version_mismatch");
        expect(mismatchSocket.closeCalls).toHaveLength(1);
        expect(mismatchHarness.client.isRequestInFlight()).toBe(false);
        expect(mismatchHarness.timers.pendingCount()).toBe(0);
        await flushAsync();
        expect(mismatchHarness.sockets).toHaveLength(1);
    });

    it("stops automatic reconnect on table_busy but allows explicit connect to retry", async () => {
        const harness = createHarness(sessionOnlyHandler);
        const firstSocket = await connectAndOpen(harness);
        firstSocket.receive({
            type: "table_busy",
            message: "All tables are full.",
            serverNowMs: harness.timers.now(),
        });
        expect(harness.client.getConnectionStatus()).toBe("table_busy");
        expect(harness.client.getLastErrorMessage()).toBe("All tables are full.");
        expect(firstSocket.closeCalls).toHaveLength(1);
        expect(harness.timers.pendingCount()).toBe(0);

        await harness.client.connect();
        expect(harness.client.getConnectionStatus()).toBe("connecting");
        expect(harness.fetchCalls).toHaveLength(2);
        expect(harness.sockets).toHaveLength(2);
        harness.sockets[1].open();
        harness.sockets[1].receive(welcomeMessage(harness));
        expect(harness.client.getConnectionStatus()).toBe("connected");
    });
});

describe("OnlineClient handshake failures", () => {
    it("stops retrying and goes offline when sockets keep closing before welcome", async () => {
        const harness = createHarness(sessionOnlyHandler);
        const statuses: OnlineConnectionStatus[] = [];
        harness.client.onConnectionStateChanged((status) => statuses.push(status));

        await harness.client.connect();
        harness.sockets[0].serverClose();
        expect(harness.client.getConnectionStatus()).toBe("reconnecting");

        harness.timers.runNext();
        await flushAsync();
        harness.sockets[1].open();
        harness.sockets[1].serverClose();
        expect(harness.client.getConnectionStatus()).toBe("reconnecting");

        harness.timers.runNext();
        await flushAsync();
        harness.sockets[2].open();
        harness.sockets[2].serverClose();

        expect(harness.client.getConnectionStatus()).toBe("offline");
        expect(statuses).not.toContain("connected");
        expect(harness.client.getLastErrorMessage()).toMatch(/cookies/);
        expect(harness.timers.pendingCount()).toBe(0);
        expect(harness.fetchCalls).toHaveLength(3);
        expect(harness.sockets).toHaveLength(3);

        await harness.client.connect();
        expect(harness.fetchCalls).toHaveLength(4);
        harness.sockets[3].open();
        harness.sockets[3].receive(welcomeMessage(harness));
        expect(harness.client.getConnectionStatus()).toBe("connected");
    });

    it("counts only consecutive failures: a welcome resets the budget", async () => {
        const harness = createHarness(sessionOnlyHandler);
        const first = await connectAndOpen(harness);
        first.serverClose();
        harness.timers.runNext();
        await flushAsync();
        harness.sockets[1].open();
        harness.sockets[1].serverClose();
        harness.timers.runNext();
        await flushAsync();
        harness.sockets[2].open();
        harness.sockets[2].receive(welcomeMessage(harness));
        expect(harness.client.getConnectionStatus()).toBe("connected");

        harness.sockets[2].serverClose();
        expect(harness.client.getConnectionStatus()).toBe("reconnecting");
    });
});

describe("OnlineClient guest changes", () => {
    it("reconnects as the redeemed guest and drops requests made as the old guest", async () => {
        let nextRedeem: Response = jsonResponse({});
        let sessionGuestId = "guest-2";
        const harness = createHarness((url) => {
            if (url.endsWith("/api/session")) {
                return jsonResponse(sessionBody({ guestId: sessionGuestId }));
            }
            return nextRedeem;
        });
        const oldSocket = await connectAndOpen(harness, "guest-2");
        oldSocket.receive({ type: "private_state", state: makePrivateState({ guestId: "guest-2" }) });
        expect(harness.client.sendAction((id) => hitMessage(id))).toBeTruthy();

        sessionGuestId = "guest-1";
        nextRedeem = jsonResponse({ guestId: "guest-1", balanceCents: 125_000, newRecoveryCode: "NEW-CODE" });
        const result = await harness.client.redeemRecoveryCode("OLD-CODE");

        expect(result).toMatchObject({ ok: true, guestId: "guest-1" });
        expect(harness.client.getPrivateState()).toMatchObject({ guestId: "guest-1", balanceCents: 125_000 });
        expect(harness.client.isRequestInFlight()).toBe(false);
        expect(oldSocket.closeCalls).toEqual([{ code: 1000, reason: "session_changed" }]);

        await flushAsync();
        expect(harness.sockets).toHaveLength(2);
        harness.sockets[1].open();
        harness.sockets[1].receive(welcomeMessage(harness, "guest-1"));
        expect(harness.client.getConnectionStatus()).toBe("connected");
    });
});

describe("OnlineClient HTTP helpers", () => {
    it("generates a recovery code and updates local hasRecoveryCode", async () => {
        let nextResponse: Response = jsonResponse({});
        const harness = createHarness((url) => {
            if (url.endsWith("/api/session")) {
                return jsonResponse(sessionBody());
            }
            return nextResponse;
        });
        const socket = await connectAndOpen(harness);
        socket.receive({ type: "private_state", state: makePrivateState({ hasRecoveryCode: false }) });
        const states: PrivatePlayerState[] = [];
        harness.client.onPrivateState((state) => states.push(state));

        nextResponse = jsonResponse({ recoveryCode: "RECOVERY-123" });
        const result = await harness.client.generateRecoveryCode();
        expect(result).toEqual({ ok: true, recoveryCode: "RECOVERY-123" });
        const call = harness.fetchCalls[harness.fetchCalls.length - 1];
        expect(call.url).toBe("https://game.example/mp/api/recovery/generate");
        expect(call.init).toMatchObject({
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: "{}",
        });
        expect(harness.client.getPrivateState()?.hasRecoveryCode).toBe(true);
        expect(states[states.length - 1].hasRecoveryCode).toBe(true);
    });

    it("redeems a recovery code, updates local state, and handles 400 and 429 errors", async () => {
        let nextResponse: Response = jsonResponse({});
        const harness = createHarness((url) => {
            if (url.endsWith("/api/session")) {
                return jsonResponse(sessionBody());
            }
            return nextResponse;
        });
        const socket = await connectAndOpen(harness);
        socket.receive({ type: "private_state", state: makePrivateState({ guestId: "guest-1" }) });

        nextResponse = jsonResponse({
            guestId: "guest-1",
            balanceCents: 125_000,
            newRecoveryCode: "NEW-CODE",
        });
        const result = await harness.client.redeemRecoveryCode("OLD-CODE");
        expect(result).toEqual({
            ok: true,
            guestId: "guest-1",
            balanceCents: 125_000,
            newRecoveryCode: "NEW-CODE",
        });
        const call = harness.fetchCalls[harness.fetchCalls.length - 1];
        expect(call.url).toBe("https://game.example/mp/api/recovery/redeem");
        expect(call.init).toMatchObject({
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ recoveryCode: "OLD-CODE" }),
        });
        expect(harness.client.getPrivateState()).toMatchObject({
            guestId: "guest-1",
            balanceCents: 125_000,
            hasRecoveryCode: true,
        });
        expect(socket.messageTypes()).toContain("request_snapshot");

        nextResponse = jsonResponse({ error: "INVALID_RECOVERY_CODE" }, 400);
        expect(await harness.client.redeemRecoveryCode("BAD")).toEqual({
            ok: false,
            error: "INVALID_RECOVERY_CODE",
        });

        nextResponse = jsonResponse({ error: "RATE_LIMITED", retryAfterMs: 4500 }, 429);
        expect(await harness.client.redeemRecoveryCode("BAD")).toEqual({
            ok: false,
            error: "RATE_LIMITED",
            retryAfterMs: 4500,
        });
    });

    it("requests a chip reset and handles success, 409 and 429 responses", async () => {
        let nextResponse: Response = jsonResponse({});
        const harness = createHarness((url) => {
            if (url.endsWith("/api/session")) {
                return jsonResponse(sessionBody());
            }
            return nextResponse;
        });
        const socket = await connectAndOpen(harness);
        socket.receive({ type: "private_state", state: makePrivateState({ balanceCents: 98050 }) });
        const states: PrivatePlayerState[] = [];
        harness.client.onPrivateState((state) => states.push(state));

        nextResponse = jsonResponse({ balanceCents: 100_000 });
        expect(await harness.client.requestChipReset()).toEqual({ ok: true, balanceCents: 100_000 });
        const call = harness.fetchCalls[harness.fetchCalls.length - 1];
        expect(call.url).toBe("https://game.example/mp/api/chips/reset");
        expect(call.init).toMatchObject({
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: "{}",
        });
        expect(harness.client.getPrivateState()?.balanceCents).toBe(100_000);
        expect(states[states.length - 1].balanceCents).toBe(100_000);

        nextResponse = jsonResponse({ error: "NOT_BROKE" }, 409);
        expect(await harness.client.requestChipReset()).toEqual({ ok: false, error: "NOT_BROKE" });

        nextResponse = jsonResponse({ error: "COOLDOWN", cooldownEndsAtMs: 987654 }, 429);
        expect(await harness.client.requestChipReset()).toEqual({
            ok: false,
            error: "COOLDOWN",
            cooldownEndsAtMs: 987654,
        });
    });

    it("returns typed failure results on network errors", async () => {
        const harness = createHarness((url) => {
            if (url.endsWith("/api/session")) {
                return jsonResponse(sessionBody());
            }
            return Promise.reject(new Error("network down"));
        });
        await connectAndOpen(harness);
        expect(await harness.client.generateRecoveryCode()).toEqual({ ok: false, error: "network down" });
        expect(await harness.client.requestChipReset()).toEqual({ ok: false, error: "network down" });
    });
});
