import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RawData, WebSocket } from "ws";
import { Rank, Suit } from "../../../DamnSimple-Blackjack/src/game/Card";
import {
    ClientMessage,
    PROTOCOL_VERSION,
    ServerMessage,
    TablePhase,
} from "../../../DamnSimple-Blackjack/src/multiplayer/Protocol";
import { SerializedCard, ServerShoe } from "../../../DamnSimple-Blackjack/src/multiplayer/ServerShoe";
import { loadConfig } from "../config";
import { parseSessionCookie, SESSION_COOKIE_NAME } from "../http/SessionCookie";
import { RunningServer, startMultiplayerServer } from "../index";
import { RedactedLogger } from "../RedactedLogger";

export const TEST_ORIGIN = "http://localhost:5555";
export const SHOE_FILLER_CARDS = 120;

const SUITS: Record<string, Suit> = {
    h: Suit.Hearts,
    d: Suit.Diamonds,
    c: Suit.Clubs,
    s: Suit.Spades,
};

const CONNECT_TIMEOUT_MS = 5_000;
const DEFAULT_WAIT_TIMEOUT_MS = 5_000;

export function parseCard(code: string): SerializedCard {
    const suit = SUITS[code.slice(-1)];
    if (suit === undefined) {
        throw new Error(`Unknown card suit in "${code}".`);
    }
    return { suit, rank: code.slice(0, -1) as Rank };
}

/** Deals the given cards first, then plain twos so capacity checks never reshuffle the shoe. */
export function fixedShoe(codes: readonly string[]): ServerShoe {
    const filler = Array.from({ length: SHOE_FILLER_CARDS }, () => parseCard("2c"));
    return ServerShoe.fromFixedDraws([...codes.map(parseCard), ...filler]);
}

export function createTempDir(): string {
    return mkdtempSync(join(tmpdir(), "dsb-e2e-"));
}

export function removeTempDir(directory: string): void {
    rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
}

export function serverBaseUrl(port: number): string {
    return `http://127.0.0.1:${port}`;
}

export function serverWsUrl(port: number): string {
    return `ws://127.0.0.1:${port}/ws`;
}

export interface TestServerOptions {
    readonly createShoe?: (() => ServerShoe) | undefined;
    readonly logger?: RedactedLogger | undefined;
    readonly heartbeatIntervalMs?: number | undefined;
    readonly messageRateLimit?: { limit: number; windowMs: number } | undefined;
    readonly env?: Readonly<Record<string, string>> | undefined;
}

export function startTestServer(dbPath: string, options: TestServerOptions = {}): Promise<RunningServer> {
    const config = loadConfig({
        NODE_ENV: "test",
        DB_PATH: dbPath,
        ALLOWED_ORIGINS: TEST_ORIGIN,
        ...options.env,
    });
    return startMultiplayerServer({
        config,
        createShoe: options.createShoe,
        logger: options.logger ?? new RedactedLogger("error", () => undefined),
        heartbeatIntervalMs: options.heartbeatIntervalMs,
        messageRateLimit: options.messageRateLimit,
        port: 0,
    });
}

export interface GuestSession {
    readonly guestId: string;
    readonly balanceHalfChips: number;
    readonly rawToken: string;
    readonly cookieHeader: string;
}

export async function bootstrapGuest(baseUrl: string, origin: string = TEST_ORIGIN): Promise<GuestSession> {
    const response = await fetch(`${baseUrl}/api/session`, {
        method: "POST",
        headers: { Origin: origin },
    });
    if (response.status !== 200) {
        throw new Error(`Session bootstrap failed with status ${response.status}.`);
    }
    const setCookie = response.headers.get("set-cookie");
    if (setCookie === null) {
        throw new Error("Session bootstrap response has no Set-Cookie header.");
    }
    const rawToken = parseSessionCookie(setCookie);
    if (rawToken === null) {
        throw new Error("Session bootstrap Set-Cookie header does not contain a session token.");
    }
    const payload = (await response.json()) as { guestId: string; balanceHalfChips: number };
    return {
        guestId: payload.guestId,
        balanceHalfChips: payload.balanceHalfChips,
        rawToken,
        cookieHeader: `${SESSION_COOKIE_NAME}=${rawToken}`,
    };
}

function rawToString(data: RawData): string {
    if (Array.isArray(data)) {
        return Buffer.concat(data).toString("utf8");
    }
    return Buffer.from(data as ArrayBuffer).toString("utf8");
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs} ms.`)), timeoutMs);
        promise.then(
            (value) => {
                clearTimeout(timer);
                resolve(value);
            },
            (error: unknown) => {
                clearTimeout(timer);
                reject(error);
            },
        );
    });
}

interface CloseInfo {
    readonly code: number;
    readonly reason: string;
}

interface MessageWaiter {
    readonly predicate: (message: ServerMessage) => boolean;
    readonly fromIndex: number;
    readonly resolve: (message: ServerMessage) => void;
    readonly reject: (error: Error) => void;
    readonly timer: NodeJS.Timeout;
}

export interface TestClientOptions {
    readonly port: number;
    readonly cookieHeader: string;
    readonly origin?: string | undefined;
    readonly autoPong?: boolean | undefined;
}

/** A real WebSocket test client that collects server messages and waits for predicates. */
export class TestClient {
    public readonly messages: ServerMessage[] = [];
    public lastError: Error | null = null;

    private readonly socket: WebSocket;
    private readonly waiters = new Set<MessageWaiter>();
    private readonly closedPromise: Promise<CloseInfo>;
    private resolveClosed!: (info: CloseInfo) => void;
    private closedInfo: CloseInfo | null = null;

    private constructor(socket: WebSocket) {
        this.socket = socket;
        this.closedPromise = new Promise<CloseInfo>((resolve) => {
            this.resolveClosed = resolve;
        });

        socket.on("message", (data: RawData) => {
            let message: ServerMessage;
            try {
                message = JSON.parse(rawToString(data)) as ServerMessage;
            } catch (error) {
                this.lastError = error instanceof Error ? error : new Error(String(error));
                return;
            }
            this.messages.push(message);
            this.notifyWaiters(message, this.messages.length - 1);
        });
        socket.on("error", (error: Error) => {
            this.lastError = error;
        });
        socket.on("close", (code: number, reason: Buffer) => {
            this.closedInfo = { code, reason: reason.toString("utf8") };
            this.resolveClosed(this.closedInfo);
            this.rejectWaiters(`Connection closed with code ${code} before the awaited message arrived.`);
        });
    }

    public static connect(options: TestClientOptions): Promise<TestClient> {
        return new Promise((resolve, reject) => {
            const socket = new WebSocket(serverWsUrl(options.port), {
                headers: {
                    Cookie: options.cookieHeader,
                    Origin: options.origin ?? TEST_ORIGIN,
                },
                autoPong: options.autoPong ?? true,
            });
            const client = new TestClient(socket);
            let settled = false;
            const timer = setTimeout(() => {
                if (settled) {
                    return;
                }
                settled = true;
                socket.terminate();
                reject(new Error(`WebSocket connection timed out after ${CONNECT_TIMEOUT_MS} ms.`));
            }, CONNECT_TIMEOUT_MS);
            const settle = (action: () => void): void => {
                if (settled) {
                    return;
                }
                settled = true;
                clearTimeout(timer);
                action();
            };
            socket.once("open", () => settle(() => resolve(client)));
            socket.once("unexpected-response", (_request, response) => {
                response.resume();
                const status = response.statusCode ?? "unknown";
                settle(() => {
                    socket.terminate();
                    reject(new Error(`WebSocket upgrade rejected with status ${status}.`));
                });
            });
            socket.once("error", (error: Error) => {
                settle(() => {
                    socket.terminate();
                    reject(error);
                });
            });
        });
    }

    public mark(): number {
        return this.messages.length;
    }

    public send(message: ClientMessage): void {
        this.sendRaw(JSON.stringify(message));
    }

    public sendRaw(payload: string): void {
        if (this.socket.readyState !== WebSocket.OPEN) {
            throw new Error("Cannot send on a WebSocket that is not open.");
        }
        this.socket.send(payload);
    }

    public close(code = 1000, reason = ""): void {
        if (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING) {
            this.socket.close(code, reason);
        }
    }

    public terminate(): void {
        if (this.socket.readyState !== WebSocket.CLOSED) {
            this.socket.terminate();
        }
        this.rejectWaiters("Test client was terminated.");
    }

    public waitForClose(timeoutMs = DEFAULT_WAIT_TIMEOUT_MS): Promise<CloseInfo> {
        if (this.closedInfo !== null) {
            return Promise.resolve(this.closedInfo);
        }
        return withTimeout(this.closedPromise, timeoutMs, "Waiting for WebSocket close");
    }

    public waitFor(
        predicate: (message: ServerMessage) => boolean,
        timeoutMs = DEFAULT_WAIT_TIMEOUT_MS,
        fromIndex = 0,
    ): Promise<ServerMessage> {
        for (let index = fromIndex; index < this.messages.length; index += 1) {
            const message = this.messages[index];
            if (predicate(message)) {
                return Promise.resolve(message);
            }
        }
        if (this.closedInfo !== null) {
            return Promise.reject(
                new Error(
                    `Connection closed with code ${this.closedInfo.code} before the awaited message arrived. ` +
                        `Received: ${this.describeMessages()}`,
                ),
            );
        }
        return new Promise<ServerMessage>((resolve, reject) => {
            const waiter: MessageWaiter = {
                predicate,
                fromIndex,
                resolve,
                reject,
                timer: setTimeout(() => {
                    this.waiters.delete(waiter);
                    reject(
                        new Error(
                            `Timed out after ${timeoutMs} ms waiting for a message. Received: ` +
                                this.describeMessages(),
                        ),
                    );
                }, timeoutMs),
            };
            this.waiters.add(waiter);
        });
    }

    public waitForType<T extends ServerMessage["type"]>(
        type: T,
        predicate: (message: Extract<ServerMessage, { type: T }>) => boolean = () => true,
        timeoutMs = DEFAULT_WAIT_TIMEOUT_MS,
        fromIndex = 0,
    ): Promise<Extract<ServerMessage, { type: T }>> {
        return this.waitFor(
            (message) => message.type === type && predicate(message as Extract<ServerMessage, { type: T }>),
            timeoutMs,
            fromIndex,
        ) as Promise<Extract<ServerMessage, { type: T }>>;
    }

    private notifyWaiters(message: ServerMessage, index: number): void {
        for (const waiter of [...this.waiters]) {
            if (index >= waiter.fromIndex && waiter.predicate(message)) {
                clearTimeout(waiter.timer);
                this.waiters.delete(waiter);
                waiter.resolve(message);
            }
        }
    }

    private rejectWaiters(reason: string): void {
        for (const waiter of [...this.waiters]) {
            clearTimeout(waiter.timer);
            this.waiters.delete(waiter);
            waiter.reject(new Error(reason));
        }
    }

    private describeMessages(): string {
        const types = this.messages.map((message) => message.type).join(", ");
        return types.length > 0 ? `[${types}]` : "[none]";
    }
}

export interface JoinedClient {
    readonly client: TestClient;
    readonly welcome: Extract<ServerMessage, { type: "welcome" }>;
    readonly snapshot: Extract<ServerMessage, { type: "snapshot" }>["snapshot"];
    readonly privateState: Extract<ServerMessage, { type: "private_state" }>["state"];
}

export async function joinClient(client: TestClient, protocolVersion = PROTOCOL_VERSION): Promise<JoinedClient> {
    client.send({ type: "hello", protocolVersion });
    const welcome = await client.waitForType("welcome");
    const snapshot = await client.waitForType("snapshot");
    const privateState = await client.waitForType("private_state");
    return { client, welcome, snapshot: snapshot.snapshot, privateState: privateState.state };
}

export async function connectAndJoin(
    port: number,
    session: GuestSession,
    options: { readonly autoPong?: boolean | undefined } = {},
): Promise<JoinedClient> {
    const client = await TestClient.connect({
        port,
        cookieHeader: session.cookieHeader,
        origin: TEST_ORIGIN,
        autoPong: options.autoPong,
    });
    return joinClient(client);
}

export function placeBetMessage(joined: JoinedClient, betChips: number, requestId: string): ClientMessage {
    const { snapshot, privateState } = joined;
    if (privateState.betDecisionId === null) {
        throw new Error("Cannot place a bet without a bet decision id.");
    }
    return {
        type: "place_bet",
        requestId,
        roundId: snapshot.roundId,
        seatId: privateState.seatId,
        decisionId: privateState.betDecisionId,
        betChips,
    };
}

export function waitForRequestAck(
    client: TestClient,
    requestId: string,
    timeoutMs = DEFAULT_WAIT_TIMEOUT_MS,
    fromIndex = 0,
): Promise<Extract<ServerMessage, { type: "action_ack" }>> {
    return client.waitForType("action_ack", (message) => message.requestId === requestId, timeoutMs, fromIndex);
}

export function waitForPhaseEvent(
    client: TestClient,
    phase: TablePhase,
    timeoutMs = DEFAULT_WAIT_TIMEOUT_MS,
    fromIndex = 0,
): Promise<Extract<ServerMessage, { type: "event" }>> {
    return client.waitForType(
        "event",
        (message) => message.event.type === "phase_changed" && message.event.phase === phase,
        timeoutMs,
        fromIndex,
    );
}

export async function requestSnapshot(
    client: TestClient,
    timeoutMs = DEFAULT_WAIT_TIMEOUT_MS,
): Promise<Extract<ServerMessage, { type: "snapshot" }>["snapshot"]> {
    const fromIndex = client.mark();
    client.send({ type: "request_snapshot" });
    const message = await client.waitForType("snapshot", () => true, timeoutMs, fromIndex);
    return message.snapshot;
}

export async function waitUntil(predicate: () => boolean, timeoutMs = 2_000, intervalMs = 20): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (!predicate()) {
        if (Date.now() >= deadline) {
            throw new Error(`Condition was not met within ${timeoutMs} ms.`);
        }
        await new Promise<void>((resolve) => setTimeout(resolve, intervalMs));
    }
}
