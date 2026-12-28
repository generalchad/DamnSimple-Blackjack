import { WebSocket } from "ws";
import {
    CLOSE_SESSION_REPLACED,
    TableClientMessage,
    PROTOCOL_VERSION,
    ServerMessage,
} from "../../../../DamnSimple-Blackjack/src/multiplayer/Protocol";
import { SeatRegistry } from "../../../../DamnSimple-Blackjack/src/multiplayer/SeatRegistry";
import { ServerShoe } from "../../../../DamnSimple-Blackjack/src/multiplayer/ServerShoe";
import { findSeatByGuest } from "../../../../DamnSimple-Blackjack/src/multiplayer/TableEngine";
import type { TableRecord } from "../../../../DamnSimple-Blackjack/src/multiplayer/TableTypes";
import { computeNextDeadlineMs } from "../../../../DamnSimple-Blackjack/src/multiplayer/TableShared";
import { loadConfig } from "../../config";
import { GameDatabase, IN_MEMORY_DB_PATH } from "../../db/Database";
import { GuestRepository } from "../../db/GuestRepository";
import { TablePersistence } from "../../db/TablePersistence";
import { HttpServer } from "../../http/HttpServer";
import { SESSION_COOKIE_NAME } from "../../http/SessionCookie";
import { RedactedLogger } from "../../RedactedLogger";
import { ActorConnection, TableActor, TimerScheduler } from "../TableActor";
import { WsServer } from "../WsServer";

const T0 = 1_000_000;
const STARTING_CENTS = 100_000;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

class FakeConnection implements ActorConnection {
    public readonly messages: ServerMessage[] = [];
    public closedWith: { code: number; reason: string } | null = null;
    public onSend: ((message: ServerMessage) => void) | null = null;

    public constructor(
        public readonly connectionId: string,
        public readonly guestId: string,
        private readonly log: string[],
    ) {}

    public send(message: ServerMessage): void {
        this.messages.push(message);
        this.log.push(`send:${this.guestId}:${message.type}`);
        this.onSend?.(message);
    }

    public close(code: number, reason: string): void {
        this.closedWith = { code, reason };
    }

    public ofType<T extends ServerMessage["type"]>(type: T): Extract<ServerMessage, { type: T }>[] {
        return this.messages.filter((message): message is Extract<ServerMessage, { type: T }> => message.type === type);
    }
}

interface ScheduledTimer {
    callback: () => void;
    delayMs: number;
    cleared: boolean;
}

class FakeScheduler implements TimerScheduler {
    public readonly timers: ScheduledTimer[] = [];

    public set(callback: () => void, delayMs: number): unknown {
        const timer: ScheduledTimer = { callback, delayMs, cleared: false };
        this.timers.push(timer);
        return timer;
    }

    public clear(handle: unknown): void {
        (handle as ScheduledTimer).cleared = true;
    }

    public get active(): ScheduledTimer[] {
        return this.timers.filter((timer) => !timer.cleared);
    }
}

let nowMs: number;
let database: GameDatabase;
let guests: GuestRepository;
let persistence: TablePersistence;
let registry: SeatRegistry;
let scheduler: FakeScheduler;
let log: string[];
let actors: Map<string, TableActor>;
let connectionCount: number;

function createActor(tableId: string): TableActor {
    const existing = actors.get(tableId);
    if (existing !== undefined) {
        return existing;
    }
    const table = registry.tables.get(tableId);
    if (table === undefined) {
        throw new Error(`No table ${tableId}`);
    }
    const actor = new TableActor(table, {
        persistence,
        guests,
        logger: new RedactedLogger("error", () => undefined),
        now: () => nowMs,
        scheduler,
        randomInt: () => 0,
        syncGuestIndex: (id) => registry.syncGuestIndexForTable(id),
        retireTable: (id, atMs) => registry.retireTableIfEmpty(id, atMs),
        onTableClosed: (id) => {
            actors.delete(id);
        },
    });
    actors.set(tableId, actor);
    return actor;
}

function newGuest(): string {
    return guests.createGuestWithSession(STARTING_CENTS).guest.guestId;
}

function connect(guestId: string): FakeConnection {
    connectionCount += 1;
    const connection = new FakeConnection(`conn-${connectionCount}`, guestId, log);
    const joined = registry.joinOrReconnect(guestId, connection.connectionId, nowMs);
    if (!joined.ok) {
        throw new Error(joined.message);
    }
    createActor(joined.tableId).onJoined(joined, connection);
    return connection;
}

function lastPrivateState(connection: FakeConnection) {
    const states = connection.ofType("private_state");
    return states[states.length - 1].state;
}

function betMessage(connection: FakeConnection, betChips: number, requestId: string): TableClientMessage {
    const state = lastPrivateState(connection);
    const snapshot = connection.ofType("snapshot")[0].snapshot;
    return {
        type: "place_bet",
        requestId,
        roundId: snapshot.roundId,
        seatId: state.seatId,
        decisionId: state.betDecisionId as string,
        betChips,
    };
}

function balanceOf(guestId: string): number {
    return guests.getGuest(guestId)?.balanceCents as number;
}

beforeEach(() => {
    nowMs = T0;
    connectionCount = 0;
    log = [];
    actors = new Map();
    scheduler = new FakeScheduler();
    database = GameDatabase.open(IN_MEMORY_DB_PATH);
    guests = new GuestRepository(database, { sessionTtlMs: SESSION_TTL_MS, now: () => nowMs });
    persistence = new TablePersistence(database);
    registry = new SeatRegistry({
        maxTables: 5,
        tableConfig: {},
        randomInt: () => 0,
        createShoe: () => ServerShoe.fromFixedDraws([], () => 0),
    });
});

afterEach(() => {
    for (const actor of actors.values()) {
        actor.dispose();
    }
    jest.restoreAllMocks();
    database.close();
});

describe("joining", () => {
    it("sends welcome, snapshot and private state, and saves the table first", () => {
        const spy = jest.spyOn(persistence, "commitTableMutation");
        const guestId = newGuest();

        const connection = connect(guestId);

        expect(connection.messages.map((message) => message.type)).toEqual(["welcome", "snapshot", "private_state"]);
        expect(spy).toHaveBeenCalledTimes(1);
        expect(persistence.loadAllTables(() => 0)).toHaveLength(1);
        expect(lastPrivateState(connection).legalActions.canBet).toBe(true);
    });

    it("closes the old tab with session_replaced when the guest connects again", () => {
        const guestId = newGuest();
        const first = connect(guestId);

        const second = connect(guestId);

        expect(first.ofType("session_replaced")).toHaveLength(1);
        expect(first.closedWith?.code).toBe(CLOSE_SESSION_REPLACED);
        expect(second.ofType("snapshot")).toHaveLength(1);
        expect(registry.tables.size).toBe(1);
    });

    it("rolls back the table and seat index when saving a join fails", async () => {
        const config = loadConfig({ NODE_ENV: "test", DB_PATH: IN_MEMORY_DB_PATH });
        const logger = new RedactedLogger("error", () => undefined);
        const httpServer = new HttpServer({
            config,
            guests,
            logger,
            now: () => nowMs,
            getLiveStakeCents: () => 0,
            getActiveTableCount: () => registry.tables.size,
        });
        const wsServer = new WsServer({
            httpServer: httpServer.server,
            config,
            guests,
            persistence,
            registry,
            logger,
            now: () => nowMs,
            scheduler,
            randomInt: () => 0,
        });
        const port = await httpServer.listen(0, "127.0.0.1");
        const sockets: WebSocket[] = [];
        const attemptJoin = (rawToken: string): Promise<{ code: number; sawWelcome: boolean }> =>
            new Promise((resolve, reject) => {
                const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, {
                    headers: { Cookie: `${SESSION_COOKIE_NAME}=${rawToken}` },
                });
                sockets.push(ws);
                let sawWelcome = false;
                ws.on("message", (data) => {
                    const msg = JSON.parse(String(data)) as ServerMessage;
                    if (msg.type === "welcome") {
                        sawWelcome = true;
                        resolve({ code: 0, sawWelcome });
                    }
                });
                ws.once("open", () => {
                    ws.send(JSON.stringify({ type: "hello", protocolVersion: PROTOCOL_VERSION }));
                });
                ws.once("close", (code) => {
                    if (!sawWelcome) {
                        resolve({ code, sawWelcome });
                    }
                });
                ws.once("error", reject);
            });

        try {
            const guestA = guests.createGuestWithSession(STARTING_CENTS);
            const guestB = guests.createGuestWithSession(STARTING_CENTS);

            // 1. Failing the very first join leaves no ghost table, actor, or seat-index entry.
            jest.spyOn(persistence, "commitTableMutation").mockImplementationOnce(() => {
                throw new Error("disk full");
            });
            const failedFirst = await attemptJoin(guestA.rawSessionToken);
            expect(failedFirst).toEqual({ code: 1011, sawWelcome: false });
            expect(registry.tables.size).toBe(0);
            expect(wsServer.actors.size).toBe(0);
            expect(registry.guestToTable.get(guestA.guest.guestId)).toBeUndefined();

            // 2. Retrying Guest A succeeds.
            const okA = await attemptJoin(guestA.rawSessionToken);
            expect(okA.sawWelcome).toBe(true);
            const table = registry.getTableForGuest(guestA.guest.guestId);
            if (table === null) {
                throw new Error("Expected Guest A to be seated.");
            }
            const seqBeforeB = table.seq;

            // 3. Failing Guest B's join on the existing table restores both table and guestToTable.
            jest.spyOn(persistence, "commitTableMutation").mockImplementationOnce(() => {
                throw new Error("disk full");
            });
            const failedB = await attemptJoin(guestB.rawSessionToken);
            expect(failedB).toEqual({ code: 1011, sawWelcome: false });
            expect(findSeatByGuest(table, guestB.guest.guestId)).toBeNull();
            expect(registry.guestToTable.get(guestB.guest.guestId)).toBeUndefined();
            expect(findSeatByGuest(table, guestA.guest.guestId)?.status).toBe("occupied");
            expect(table.seq).toBe(seqBeforeB);

            // 4. Retrying Guest B succeeds cleanly.
            const okB = await attemptJoin(guestB.rawSessionToken);
            expect(okB.sawWelcome).toBe(true);
            expect(findSeatByGuest(table, guestB.guest.guestId)?.status).toBe("occupied");

            // 5. Failing a reconnect restores the seat back to disconnected.
            const seatB = findSeatByGuest(table, guestB.guest.guestId);
            if (seatB === null || seatB.connectionId === null) {
                throw new Error("Expected Guest B to hold a live seat.");
            }
            wsServer.actors.get(table.tableId)?.handleDisconnect(seatB.connectionId);
            expect(findSeatByGuest(table, guestB.guest.guestId)?.status).toBe("disconnected");
            jest.spyOn(persistence, "commitTableMutation").mockImplementationOnce(() => {
                throw new Error("disk full");
            });
            const failedReconnect = await attemptJoin(guestB.rawSessionToken);
            expect(failedReconnect).toEqual({ code: 1011, sawWelcome: false });
            expect(findSeatByGuest(table, guestB.guest.guestId)?.status).toBe("disconnected");
            expect(registry.guestToTable.get(guestB.guest.guestId)).toBe(table.tableId);
        } finally {
            for (const ws of sockets) {
                ws.terminate();
            }
            await wsServer.close();
            await httpServer.close();
        }
    });
});

describe("actions", () => {
    it("commits before it acknowledges, broadcasts or pushes private state", () => {
        const guestId = newGuest();
        const connection = connect(guestId);
        const spy = jest.spyOn(persistence, "commitTableMutation");
        spy.mockImplementation(function (this: TablePersistence, ...args) {
            log.push("commit");
            return TablePersistence.prototype.commitTableMutation.apply(this, args);
        });
        log.length = 0;

        actors
            .values()
            .next()
            .value?.handleClientMessage(connection, betMessage(connection, 10, "req-1"));

        const commitAt = log.indexOf("commit");
        expect(commitAt).toBe(0);
        expect(log.slice(1).every((entry) => entry.startsWith("send:"))).toBe(true);
        expect(log[1]).toBe(`send:${guestId}:action_ack`);
        expect(balanceOf(guestId)).toBe(STARTING_CENTS - 1000);
    });

    it("replays the stored acknowledgement for a repeated request id without charging twice", () => {
        const guestId = newGuest();
        const connection = connect(guestId);
        const actor = actors.values().next().value as TableActor;
        const message = betMessage(connection, 10, "req-1");

        actor.handleClientMessage(connection, message);
        const countAfterFirst = connection.messages.length;
        actor.handleClientMessage(connection, message);

        expect(balanceOf(guestId)).toBe(STARTING_CENTS - 1000);
        expect(connection.messages).toHaveLength(countAfterFirst + 1);
        expect(connection.messages[countAfterFirst]).toMatchObject({ type: "action_ack", requestId: "req-1" });
    });

    it("commits identical request ids from different guests without collision or rollback", () => {
        const guestA = newGuest();
        const guestB = newGuest();
        const connectionA = connect(guestA);
        const connectionB = connect(guestB);
        const actor = actors.values().next().value as TableActor;
        const messageA = betMessage(connectionA, 10, "req-1");
        const messageB = betMessage(connectionB, 10, "req-1");

        actor.handleClientMessage(connectionA, messageA);
        actor.handleClientMessage(connectionB, messageB);

        expect(connectionA.ofType("action_error")).toHaveLength(0);
        expect(connectionB.ofType("action_error")).toHaveLength(0);
        expect(connectionA.ofType("action_ack")).toHaveLength(1);
        expect(connectionB.ofType("action_ack")).toHaveLength(1);
        expect(balanceOf(guestA)).toBe(STARTING_CENTS - 1000);
        expect(balanceOf(guestB)).toBe(STARTING_CENTS - 1000);
        expect(findSeatByGuest(actor.table, guestA)).toMatchObject({ betChips: 10 });
        expect(findSeatByGuest(actor.table, guestB)).toMatchObject({ betChips: 10 });

        actor.handleClientMessage(connectionA, messageA);
        actor.handleClientMessage(connectionB, messageB);

        expect(connectionA.ofType("action_ack")).toHaveLength(2);
        expect(connectionB.ofType("action_ack")).toHaveLength(2);
        expect(balanceOf(guestA)).toBe(STARTING_CENTS - 1000);
        expect(balanceOf(guestB)).toBe(STARTING_CENTS - 1000);
    });

    it("rejects an action aimed at another guest's seat and changes nothing", () => {
        const first = newGuest();
        const second = newGuest();
        const connectionA = connect(first);
        const connectionB = connect(second);
        const actor = actors.values().next().value as TableActor;
        const aimedAtA = { ...betMessage(connectionB, 10, "req-x"), seatId: lastPrivateState(connectionA).seatId };

        actor.handleClientMessage(connectionB, aimedAtA as TableClientMessage);

        expect(connectionB.ofType("action_error")[0]).toMatchObject({ code: "NOT_SEAT_OWNER", requestId: "req-x" });
        expect(balanceOf(second)).toBe(STARTING_CENTS);
        expect(findSeatByGuest(registry.tables.get("table-1")!, second)).toMatchObject({ betChips: 0 });
    });

    it("rolls the table back and reports an error when the commit fails, then accepts a retry", () => {
        const guestId = newGuest();
        const connection = connect(guestId);
        const actor = actors.values().next().value as TableActor;
        const message = betMessage(connection, 10, "req-1");
        jest.spyOn(persistence, "commitTableMutation").mockImplementationOnce(() => {
            throw new Error("disk full");
        });

        actor.handleClientMessage(connection, message);

        expect(connection.ofType("action_error")).toHaveLength(1);
        expect(findSeatByGuest(actor.table, guestId)).toMatchObject({ betChips: 0 });
        expect(balanceOf(guestId)).toBe(STARTING_CENTS);

        actor.handleClientMessage(connection, message);

        expect(connection.ofType("action_ack")).toHaveLength(1);
        expect(balanceOf(guestId)).toBe(STARTING_CENTS - 1000);
    });

    it("runs a message sent from inside a callback only after the current operation finishes", () => {
        const guestId = newGuest();
        const connection = connect(guestId);
        const actor = actors.values().next().value as TableActor;
        log.length = 0;
        connection.onSend = (message) => {
            if (message.type === "action_ack") {
                connection.onSend = null;
                actor.handleClientMessage(connection, { type: "request_snapshot" });
            }
        };

        actor.handleClientMessage(connection, betMessage(connection, 10, "req-1"));

        const snapshotAt = log.indexOf(`send:${guestId}:snapshot`);
        const lastPrivateAt = log.lastIndexOf(`send:${guestId}:private_state`);
        expect(snapshotAt).toBeGreaterThan(-1);
        expect(snapshotAt).toBeGreaterThan(log.indexOf(`send:${guestId}:event`));
        expect(snapshotAt).toBeGreaterThan(log.indexOf(`send:${guestId}:private_state`));
        expect(lastPrivateAt).toBeGreaterThan(snapshotAt);
    });
});

describe("timers and disconnects", () => {
    it("keeps exactly one timer armed for the next deadline and re-arms after every change", () => {
        const guestId = newGuest();
        const connection = connect(guestId);
        const actor = actors.values().next().value as TableActor;

        expect(scheduler.active).toHaveLength(1);
        expect(scheduler.active[0].delayMs).toBe((computeNextDeadlineMs(actor.table as TableRecord) as number) - nowMs);
        const firstTimer = scheduler.active[0];

        actor.handleClientMessage(connection, betMessage(connection, 10, "req-1"));

        expect(firstTimer.cleared).toBe(true);
        expect(scheduler.active).toHaveLength(1);
        expect(actor.table.phase).toBe("Dealing");
        expect(scheduler.active[0].delayMs).toBe((computeNextDeadlineMs(actor.table as TableRecord) as number) - nowMs);
    });

    it("advances the phase when its timer fires and saves the result", () => {
        const guestId = newGuest();
        const connection = connect(guestId);
        const actor = actors.values().next().value as TableActor;
        actor.handleClientMessage(connection, betMessage(connection, 10, "req-1"));
        const dealing = scheduler.active[0];
        nowMs += dealing.delayMs;

        dealing.callback();

        expect(actor.table.phase).not.toBe("Dealing");
        const [saved] = persistence.loadAllTables(() => 0);
        expect(saved.phase).toBe(actor.table.phase);
        expect(saved.seq).toBe(actor.table.seq);
    });

    it("marks a seat disconnected when its socket closes and ignores a replaced socket", () => {
        const guestId = newGuest();
        const first = connect(guestId);
        const second = connect(guestId);
        const actor = actors.values().next().value as TableActor;

        actor.handleDisconnect(first.connectionId);
        expect(findSeatByGuest(actor.table, guestId)?.status).toBe("occupied");

        actor.handleDisconnect(second.connectionId);
        expect(findSeatByGuest(actor.table, guestId)?.status).toBe("disconnected");
        const [saved] = persistence.loadAllTables(() => 0);
        expect(saved.seats[0].status).toBe("disconnected");
    });

    it("commits the Cashier hold, ignores duplicate requests and keeps the seat after the socket closes", () => {
        const guestId = newGuest();
        const connection = connect(guestId);
        const actor = actors.values().next().value as TableActor;
        const { seatId } = lastPrivateState(connection);
        const request = { type: "visit_cashier", seatId, requestId: "cashier" } as const;
        actor.handleClientMessage(connection, request);
        expect(lastPrivateState(connection).cashierUntilMs).toBe(T0 + 60000);
        nowMs += 1000;
        actor.handleClientMessage(connection, request);
        actor.handleDisconnect(connection.connectionId);
        const [saved] = persistence.loadAllTables(() => 0);
        expect(saved.seats[0]).toMatchObject({ status: "reserved", cashierUntilMs: T0 + 60000, connectionId: null });
        nowMs = T0 + 59999;
        actor.tick();
        expect(lastPrivateState(connect(guestId))).toMatchObject({ seatId, cashierUntilMs: null });
    });

    it("offers the Chip Runner to a seated player who runs low, and again two minutes after a grant", () => {
        const guestId = newGuest();
        const connection = connect(guestId);
        const actor = actors.values().next().value as TableActor;
        const runnerAt = () => {
            actor.refreshPrivateState(guestId);
            return lastPrivateState(connection).runnerAvailableAtMs;
        };
        const lose = () => database.connection.prepare("UPDATE guests SET balance_cents = 0").run();
        expect(runnerAt()).toBeNull();
        lose();
        expect(runnerAt()).toBe(T0);
        guests.grantConciergeChips(guestId, { belowCents: 10000, refillToCents: 100000, liveStakeCents: 0 });
        expect(runnerAt()).toBeNull();
        lose();
        expect(runnerAt()).toBe(T0 + 120000);
    });

    it("retires an empty table after its close timer and deletes the saved row", () => {
        const guestId = newGuest();
        const connection = connect(guestId);
        const actor = actors.values().next().value as TableActor;
        const seatId = lastPrivateState(connection).seatId;
        actor.handleClientMessage(connection, {
            type: "leave_table",
            requestId: "req-leave",
            roundId: connection.ofType("snapshot")[0].snapshot.roundId,
            seatId,
        });
        expect(connection.closedWith).not.toBeNull();

        nowMs = computeNextDeadlineMs(actor.table as TableRecord) as number;
        scheduler.active[0].callback();

        expect(registry.tables.size).toBe(0);
        expect(actors.size).toBe(0);
        expect(persistence.loadAllTables(() => 0)).toHaveLength(0);
    });
});
