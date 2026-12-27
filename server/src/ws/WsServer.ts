import { randomUUID } from "node:crypto";
import type * as http from "node:http";
import type { Duplex } from "node:stream";
import { RawData, WebSocket, WebSocketServer } from "ws";
import type { RandomInt } from "../../../DamnSimple-Blackjack/src/core/RandomInt";
import { CASINO_FLOOR } from "../../../DamnSimple-Blackjack/src/casino/floor/CasinoFloor";
import {
    FloorClientMessage,
    StationRefusal,
    TablePlace,
    isFloorClientMessage,
} from "../../../DamnSimple-Blackjack/src/multiplayer/FloorProtocol";
import {
    ClientMessage,
    CLOSE_SESSION_REPLACED,
    FloorHello,
    MAX_WS_PAYLOAD_BYTES,
    PROTOCOL_VERSION,
    ServerMessage,
    parseClientMessage,
} from "../../../DamnSimple-Blackjack/src/multiplayer/Protocol";
import type { OnlineTable } from "../../../DamnSimple-Blackjack/src/multiplayer/OnlineGames";
import type { JoinOrReconnectResult, SeatRegistry } from "../../../DamnSimple-Blackjack/src/multiplayer/SeatRegistry";
import type { ServerConfig } from "../config";
import type { GuestRepository } from "../db/GuestRepository";
import type { TablePersistence } from "../db/TablePersistence";
import { authenticateRequest } from "../http/HttpServer";
import type { RedactedLogger } from "../RedactedLogger";
import { FloorLobby, GameAt } from "./FloorLobby";
import type { FloorSocket, Visitor } from "./LobbyActor";
import {
    ActorConnection,
    CLOSE_TABLE_BUSY,
    CLOSE_VERSION_MISMATCH,
    SYSTEM_SCHEDULER,
    TableActor,
    TimerScheduler,
} from "./TableActor";

export const CLOSE_FLOOR_FULL = 4004;
/** Floor updates are skipped for a socket with this much still to send. Table messages never are. */
const BACKLOG_BYTES = 32 * 1024;

const WS_PATH = "/ws";
const DEFAULT_HEARTBEAT_MS = 15_000;
const DEFAULT_MESSAGE_LIMIT = 30;
const DEFAULT_MESSAGE_WINDOW_MS = 5_000;
/** A client this far over the limit is dropped instead of answered. */
const MESSAGE_ABUSE_FACTOR = 3;
const CLOSE_POLICY = 1008;
const CLOSE_UNSUPPORTED = 1003;
const CLOSE_GOING_AWAY = 1001;
const CLOSE_INTERNAL = 1011;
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
    readonly randomInt?: RandomInt | undefined;
    readonly heartbeatIntervalMs?: number | undefined;
    readonly messageRateLimit?: { limit: number; windowMs: number } | undefined;
    readonly gameAt?: GameAt | undefined;
}

/** A seat at a table, and the connection that its actor knows the player by. */
interface TableLink {
    readonly actor: TableActor;
    readonly connection: ActorConnection;
}

/** One authenticated socket: it is both the actor's connection and the heartbeat's subject. */
class ClientSession implements ActorConnection, FloorSocket {
    public table: TableLink | null = null;
    /** The player on the shared floor, or null for a page from before it, whose socket is only for a table. */
    public visitor: Visitor | null = null;
    public isAlive = true;
    public isRevoked = false;
    private readonly recentMessages: number[] = [];

    public constructor(
        public readonly connectionId: string,
        public readonly guestId: string,
        public readonly socket: WebSocket,
    ) {}

    public send(message: ServerMessage): void {
        this.sendText(JSON.stringify(message));
    }

    public sendText(text: string): void {
        if (this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(text);
        }
    }

    public isBacklogged(): boolean {
        return this.socket.bufferedAmount > BACKLOG_BYTES;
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

/**
 * One sitting at a table, for a player on the shared floor. The table can end it without closing the socket, and
 * each sitting has an id of its own, so that an old one cannot disturb the next.
 */
class StationConnection implements ActorConnection {
    public readonly connectionId = randomUUID();
    public readonly guestId: string;

    public constructor(private readonly client: ClientSession) {
        this.guestId = client.guestId;
    }

    public send(message: ServerMessage): void {
        if (this.isCurrent()) {
            this.client.send(message);
        }
    }

    public close(code: number, reason: string): void {
        if (this.isCurrent()) {
            this.client.table = null;
            this.client.send({ type: "station_closed", code, reason });
        }
    }

    private isCurrent(): boolean {
        return this.client.table?.connection === this;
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
    public readonly lobby: FloorLobby;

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
        this.lobby = new FloorLobby({
            layout: CASINO_FLOOR,
            registry: options.registry,
            maxSeats: options.config.maxSeats,
            maxVisitors: options.config.maxFloorPlayers,
            now: this.now,
            scheduler: options.scheduler ?? SYSTEM_SCHEDULER,
            gameAt: options.gameAt,
        });
        this.wss = new WebSocketServer({ noServer: true, maxPayload: MAX_WS_PAYLOAD_BYTES });
        this.onUpgrade = (req, socket, head) => this.handleUpgrade(req, socket, head);
        options.httpServer.on("upgrade", this.onUpgrade);
        this.heartbeat = setInterval(() => this.checkHeartbeats(), options.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_MS);
        this.heartbeat.unref();
    }

    /** Gives each table loaded at startup its actor, saves it and arms its timers. */
    public restoreTables(tables: readonly OnlineTable[]): void {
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
        this.lobby.dispose();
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

    private actorFor(table: OnlineTable): TableActor {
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
            game: registry.gameOf(table),
            syncGuestIndex: (tableId) => {
                registry.syncGuestIndexForTable(tableId);
                this.noteTableChange(table);
            },
            retireTable: (tableId, nowMs) => registry.retireTableIfEmpty(tableId, nowMs),
            onTableClosed: (tableId) => {
                this.actors.delete(tableId);
                this.noteTableChange(table);
            },
        });
        this.actors.set(table.tableId, actor);
        return actor;
    }

    private noteTableChange({ place }: OnlineTable): void {
        if (place !== null) {
            this.lobby.noteTableChange(place.room);
        }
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
            this.leaveTable(client);
            if (client.visitor !== null) {
                this.lobby.leave(client.visitor);
            }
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
                this.handleHello(client, message.protocolVersion, message.floor);
                return;
            }
            if (isFloorClientMessage(message)) {
                this.handleFloorMessage(client, message);
            } else if (message.type !== "hello" && client.table !== null) {
                client.table.actor.handleClientMessage(client.table.connection, message);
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

    private handleHello(client: ClientSession, clientProtocolVersion: number, floor: FloorHello | undefined): void {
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
        if (floor !== undefined) {
            client.visitor = this.lobby.enter(client, floor.room);
            if (client.visitor === null) {
                client.send({ type: "floor_full", serverNowMs: nowMs });
                client.close(CLOSE_FLOOR_FULL, "floor_full");
            }
            return;
        }
        const { registry } = this.options;
        const target = registry.findJoinTarget(client.guestId);
        this.seat(client, client, target, () => registry.joinOrReconnect(client.guestId, client.connectionId, nowMs));
    }

    private handleFloorMessage(client: ClientSession, message: FloorClientMessage): void {
        const { visitor } = client;
        if (visitor === null) {
            return;
        }
        switch (message.type) {
            case "join_station": {
                const room = message.room ?? this.lobby.getRoomNumber(visitor);
                if (room !== null) {
                    this.joinStation(client, visitor, { room, stationId: message.stationId });
                }
                return;
            }
            case "leave_station":
                this.leaveTable(client);
                return;
            default:
                this.lobby.act(visitor, message);
        }
    }

    private joinStation(client: ClientSession, visitor: Visitor, place: TablePlace): void {
        this.leaveTable(client);
        const { registry } = this.options;
        const nowMs = this.now();
        const refuse = (reason: StationRefusal, message: string, offer: TablePlace | null): void =>
            client.send({
                type: "station_refused",
                stationId: place.stationId,
                reason,
                message,
                offer,
                serverNowMs: nowMs,
            });
        const offered = this.lobby.findOnlineGame(place.stationId);
        if (offered === null) {
            refuse("busy", "This table is not open.", null);
            return;
        }
        const target = registry.findStationTarget(client.guestId, place, offered.stationIds, offered.game);
        if (!target.ok) {
            refuse(target.reason, target.message, target.offer);
            return;
        }
        const connection = new StationConnection(client);
        const table = this.seat(client, connection, target.table, () =>
            registry.joinStation(client.guestId, connection.connectionId, place, target.table, nowMs, offered.game),
        );
        if (table?.place != null) {
            this.lobby.moveToRoom(visitor, table.place.room);
        }
    }

    /** Lets go of the table as a closed socket does: the seat is kept for the time a player has to reconnect. */
    private leaveTable(client: ClientSession): void {
        const { table } = client;
        client.table = null;
        table?.actor.handleDisconnect(table.connection.connectionId);
    }

    /**
     * Seats a player and hands them to the table's actor, which saves the table before it tells anyone. If that
     * fails, everything here goes back to how it was.
     * @param target The table that `join` will pick, or null if it will open one.
     */
    private seat(
        client: ClientSession,
        connection: ActorConnection,
        target: OnlineTable | null,
        join: () => JoinOrReconnectResult,
    ): OnlineTable | null {
        const { registry } = this.options;
        const backup = target === null ? null : registry.gameOf(target).serialize(target);
        const joined = join();
        if (!joined.ok) {
            // Not through the connection, which only speaks for a player who has a seat.
            client.send({ type: "table_busy", message: joined.message, serverNowMs: this.now() });
            connection.close(CLOSE_TABLE_BUSY, "table_busy");
            return null;
        }
        const table = registry.tables.get(joined.tableId);
        if (table === undefined) {
            connection.close(CLOSE_INTERNAL, "internal_error");
            return null;
        }
        const actor = this.actorFor(table);
        client.table = { actor, connection };
        let isSeated = true;
        const undoJoin = (): void => {
            isSeated = false;
            if (backup !== null && target?.tableId === table.tableId) {
                actor.restoreSnapshot(backup);
            } else {
                registry.tables.delete(table.tableId);
                actor.dispose();
                this.actors.delete(table.tableId);
            }
            registry.syncGuestIndexForTable(table.tableId);
        };
        actor.onJoined(joined, connection, undoJoin);
        return isSeated ? table : null;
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
