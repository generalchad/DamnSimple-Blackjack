import { randomUUID } from "node:crypto";
import type * as http from "node:http";
import type { Duplex } from "node:stream";
import { RawData, WebSocket, WebSocketServer } from "ws";
import {
    ClientMessage,
    MAX_WS_PAYLOAD_BYTES,
    PROTOCOL_VERSION,
    ServerMessage,
    parseClientMessage,
} from "../../../DamnSimple-Blackjack/src/multiplayer/Protocol";
import { RandomIntFn } from "../../../DamnSimple-Blackjack/src/multiplayer/ServerShoe";
import { SeatRegistry } from "../../../DamnSimple-Blackjack/src/multiplayer/SeatRegistry";
import { countSeatedSeats, hasFreeSeat } from "../../../DamnSimple-Blackjack/src/multiplayer/TableEngine";
import { serializeTable } from "../../../DamnSimple-Blackjack/src/multiplayer/TableSerializer";
import { TableRecord } from "../../../DamnSimple-Blackjack/src/multiplayer/TableTypes";
import type { ServerConfig } from "../config";
import type { GuestRepository } from "../db/GuestRepository";
import type { TablePersistence } from "../db/TablePersistence";
import { authenticateRequest } from "../http/HttpServer";
import type { RedactedLogger } from "../RedactedLogger";
import {
    ActorConnection,
    CLOSE_SESSION_REPLACED,
    CLOSE_TABLE_BUSY,
    CLOSE_VERSION_MISMATCH,
    TableActor,
    TimerScheduler,
} from "./TableActor";

const WS_PATH = "/ws";
const DEFAULT_HEARTBEAT_MS = 15_000;
const DEFAULT_MESSAGE_LIMIT = 30;
const DEFAULT_MESSAGE_WINDOW_MS = 5_000;
/** A client this far over the limit is dropped instead of answered. */
const MESSAGE_ABUSE_FACTOR = 3;
const CLOSE_POLICY = 1008;
const CLOSE_UNSUPPORTED = 1003;
const CLOSE_GOING_AWAY = 1001;
const SHUTDOWN_GRACE_MS = 1_000;
const SHUTDOWN_POLL_MS = 20;

export interface WsServerOptions {
    readonly httpServer: http.Server;
    readonly config: ServerConfig;
    readonly guests: GuestRepository;
    readonly persistence: TablePersistence;
    readonly registry: SeatRegistry;
    readonly logger: RedactedLogger;
    readonly now?: (() => number) | undefined;
    readonly scheduler?: TimerScheduler | undefined;
    readonly randomInt?: RandomIntFn | undefined;
    readonly heartbeatIntervalMs?: number | undefined;
    readonly messageRateLimit?: { limit: number; windowMs: number } | undefined;
}

/** One authenticated socket: it is both the actor's connection and the heartbeat's subject. */
class ClientSession implements ActorConnection {
    public actor: TableActor | null = null;
    public isAlive = true;
    public isRevoked = false;
    private readonly recentMessages: number[] = [];

    public constructor(
        public readonly connectionId: string,
        public readonly guestId: string,
        public readonly socket: WebSocket,
    ) {}

    public send(message: ServerMessage): void {
        if (this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify(message));
        }
    }

    public close(code: number, reason: string): void {
        if (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING) {
            this.socket.close(code, reason);
        }
    }

    /** Records a message and returns how many arrived inside the window, this one included. */
    public countMessage(nowMs: number, windowMs: number): number {
        this.recentMessages.push(nowMs);
        while (this.recentMessages.length > 0 && this.recentMessages[0] <= nowMs - windowMs) {
            this.recentMessages.shift();
        }
        return this.recentMessages.length;
    }
}

function rawToString(data: RawData): string {
    if (Array.isArray(data)) {
        return Buffer.concat(data).toString("utf8");
    }
    return Buffer.from(data as ArrayBuffer).toString("utf8");
}

/**
 * The WebSocket gateway: it authenticates the upgrade, negotiates the protocol version, routes a
 * guest to a table through the registry and hands each message to that table's actor.
 */
export class WsServer {
    public readonly actors = new Map<string, TableActor>();

    private readonly options: WsServerOptions;
    private readonly now: () => number;
    private readonly wss: WebSocketServer;
    private readonly sessions = new Set<ClientSession>();
    private readonly heartbeat: NodeJS.Timeout;
    private readonly onUpgrade: (req: http.IncomingMessage, socket: Duplex, head: Buffer) => void;
    private readonly rateLimit: { limit: number; windowMs: number };

    public constructor(options: WsServerOptions) {
        this.options = options;
        this.now = options.now ?? Date.now;
        this.rateLimit = options.messageRateLimit ?? {
            limit: DEFAULT_MESSAGE_LIMIT,
            windowMs: DEFAULT_MESSAGE_WINDOW_MS,
        };
        this.wss = new WebSocketServer({ noServer: true, maxPayload: MAX_WS_PAYLOAD_BYTES });
        this.onUpgrade = (req, socket, head) => this.handleUpgrade(req, socket, head);
        options.httpServer.on("upgrade", this.onUpgrade);
        this.heartbeat = setInterval(() => this.checkHeartbeats(), options.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_MS);
        this.heartbeat.unref();
    }

    /** Gives each table loaded at startup its actor, saves it and arms its timers. */
    public restoreTables(tables: readonly TableRecord[]): void {
        for (const table of tables) {
            this.actorFor(table).persistAndArm();
        }
    }

    /** Pushes a fresh private state to a guest whose balance changed through the HTTP API. */
    public notifyBalanceChanged(guestId: string): void {
        const table = this.options.registry.getTableForGuest(guestId);
        if (table !== null) {
            this.actors.get(table.tableId)?.refreshPrivateState(guestId);
        }
    }

    /** Closes every open WebSocket for a guest whose sessions were revoked (for example, recovery redeem). */
    public revokeGuestSessions(guestId: string): void {
        const nowMs = this.now();
        for (const client of [...this.sessions]) {
            if (client.guestId !== guestId || client.isRevoked) {
                continue;
            }
            // Drop any buffered/in-flight frames immediately; seat grace runs on socket close.
            client.isRevoked = true;
            client.send({ type: "session_replaced", serverNowMs: nowMs });
            client.close(CLOSE_SESSION_REPLACED, "session_replaced");
        }
    }

    public async close(): Promise<void> {
        clearInterval(this.heartbeat);
        this.options.httpServer.off("upgrade", this.onUpgrade);
        for (const session of this.sessions) {
            session.close(CLOSE_GOING_AWAY, "server_shutdown");
        }
        for (const actor of this.actors.values()) {
            actor.dispose();
        }
        await this.waitForSessionsToClose();
        await new Promise<void>((resolve) => this.wss.close(() => resolve()));
    }

    /** Gives clients a moment to finish the close handshake, then drops any that did not. */
    private async waitForSessionsToClose(): Promise<void> {
        const deadline = Date.now() + SHUTDOWN_GRACE_MS;
        while (this.sessions.size > 0 && Date.now() < deadline) {
            await new Promise<void>((resolve) => setTimeout(resolve, SHUTDOWN_POLL_MS));
        }
        for (const session of this.sessions) {
            session.socket.terminate();
        }
    }

    private actorFor(table: TableRecord): TableActor {
        const existing = this.actors.get(table.tableId);
        if (existing !== undefined) {
            return existing;
        }
        const { registry, persistence, guests, logger } = this.options;
        const actor = new TableActor(table, {
            persistence,
            guests,
            logger,
            now: this.now,
            scheduler: this.options.scheduler,
            randomInt: this.options.randomInt,
            syncGuestIndex: (tableId) => registry.syncGuestIndexForTable(tableId),
            retireTable: (tableId, nowMs) => registry.retireTableIfEmpty(tableId, nowMs),
            onTableClosed: (tableId) => {
                this.actors.delete(tableId);
            },
        });
        this.actors.set(table.tableId, actor);
        return actor;
    }

    private rejectUpgrade(socket: Duplex, status: number, text: string): void {
        socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
        socket.destroy();
    }

    private handleUpgrade(req: http.IncomingMessage, socket: Duplex, head: Buffer): void {
        const pathname = new URL(req.url ?? "/", "http://localhost").pathname;
        if (pathname !== WS_PATH) {
            this.rejectUpgrade(socket, 404, "Not Found");
            return;
        }
        const allowed = this.options.config.allowedOrigins;
        if (allowed.length > 0 && !allowed.includes(req.headers.origin ?? "")) {
            this.rejectUpgrade(socket, 403, "Forbidden");
            return;
        }
        const session = authenticateRequest(req, this.options.guests);
        if (session === null) {
            this.rejectUpgrade(socket, 401, "Unauthorized");
            return;
        }
        this.wss.handleUpgrade(req, socket, head, (ws) => this.onConnection(ws, session.guest.guestId));
    }

    private onConnection(ws: WebSocket, guestId: string): void {
        const client = new ClientSession(randomUUID(), guestId, ws);
        this.sessions.add(client);
        let hasHello = false;

        ws.on("pong", () => {
            client.isAlive = true;
        });
        ws.on("error", (error) => {
            this.options.logger.warn("WebSocket error", { error: String(error) });
        });
        ws.on("close", () => {
            this.sessions.delete(client);
            client.actor?.handleDisconnect(client.connectionId);
        });
        ws.on("message", (data, isBinary) => {
            if (client.isRevoked) {
                return;
            }
            if (isBinary) {
                client.close(CLOSE_UNSUPPORTED, "text_only");
                return;
            }
            if (this.isOverRateLimit(client)) {
                return;
            }
            const parsed = parseClientMessage(rawToString(data));
            if (!parsed.ok) {
                client.send({
                    type: "action_error",
                    requestId: null,
                    code: "INVALID_MESSAGE",
                    message: parsed.reason,
                    serverNowMs: this.now(),
                });
                return;
            }
            const message: ClientMessage = parsed.message;
            if (!hasHello) {
                if (message.type !== "hello") {
                    client.close(CLOSE_POLICY, "hello_required");
                    return;
                }
                hasHello = true;
                this.handleHello(client, message.protocolVersion);
                return;
            }
            if (message.type !== "hello") {
                client.actor?.handleClientMessage(client, message);
            }
        });
    }

    /** True when the message must be dropped; far over the limit the socket is closed. */
    private isOverRateLimit(client: ClientSession): boolean {
        const count = client.countMessage(this.now(), this.rateLimit.windowMs);
        if (count <= this.rateLimit.limit) {
            return false;
        }
        if (count > this.rateLimit.limit * MESSAGE_ABUSE_FACTOR) {
            client.close(CLOSE_POLICY, "rate_limited");
            return true;
        }
        client.send({
            type: "action_error",
            requestId: null,
            code: "RATE_LIMITED",
            message: "You are sending messages too quickly.",
            serverNowMs: this.now(),
        });
        return true;
    }

    private handleHello(client: ClientSession, clientProtocolVersion: number): void {
        const nowMs = this.now();
        if (clientProtocolVersion !== PROTOCOL_VERSION) {
            client.send({
                type: "version_mismatch",
                serverProtocolVersion: PROTOCOL_VERSION,
                clientProtocolVersion,
                serverNowMs: nowMs,
            });
            client.close(CLOSE_VERSION_MISMATCH, "version_mismatch");
            return;
        }
        const targetBeforeJoin = this.findJoinTargetTable(client.guestId);
        const tableBackup = targetBeforeJoin === null ? null : serializeTable(targetBeforeJoin);
        const joined = this.options.registry.joinOrReconnect(client.guestId, client.connectionId, nowMs);
        if (!joined.ok) {
            client.send({ type: "table_busy", message: joined.message, serverNowMs: nowMs });
            client.close(CLOSE_TABLE_BUSY, "table_busy");
            return;
        }
        const table = this.options.registry.tables.get(joined.tableId);
        if (table === undefined) {
            client.close(1011, "internal_error");
            return;
        }
        const actor = this.actorFor(table);
        client.actor = actor;
        const rollbackJoin = (): void => {
            if (tableBackup !== null && targetBeforeJoin?.tableId === table.tableId) {
                actor.restoreSnapshot(tableBackup);
            } else {
                this.options.registry.tables.delete(table.tableId);
                actor.dispose();
                this.actors.delete(table.tableId);
            }
            this.options.registry.syncGuestIndexForTable(table.tableId);
            client.actor = null;
        };
        actor.onJoined(joined, client, rollbackJoin);
    }

    private findJoinTargetTable(guestId: string): TableRecord | null {
        const existing = this.options.registry.getTableForGuest(guestId);
        if (existing !== null) {
            return existing;
        }
        let best: TableRecord | null = null;
        for (const table of this.options.registry.tables.values()) {
            if (hasFreeSeat(table) && (best === null || countSeatedSeats(table) > countSeatedSeats(best))) {
                best = table;
            }
        }
        return best;
    }

    private checkHeartbeats(): void {
        for (const client of this.sessions) {
            if (!client.isAlive) {
                client.socket.terminate();
                continue;
            }
            client.isAlive = false;
            client.socket.ping();
        }
    }
}
