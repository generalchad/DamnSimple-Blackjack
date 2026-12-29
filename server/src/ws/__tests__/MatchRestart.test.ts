import { PEBBLES } from "../../../../DamnSimple-Blackjack/src/core/__tests__/pebbles";
import { createMatchTableGame } from "../../../../DamnSimple-Blackjack/src/multiplayer/MatchTableGame";
import type { MatchDeed, MatchSnapshot } from "../../../../DamnSimple-Blackjack/src/multiplayer/MatchProtocol";
import { OnlineTable, TABLE_GAMES } from "../../../../DamnSimple-Blackjack/src/multiplayer/OnlineGames";
import type {
    AnyViews,
    ServerMessage,
    TableClientMessage,
} from "../../../../DamnSimple-Blackjack/src/multiplayer/Protocol";
import { SeatRegistry } from "../../../../DamnSimple-Blackjack/src/multiplayer/SeatRegistry";
import { ServerShoe } from "../../../../DamnSimple-Blackjack/src/multiplayer/ServerShoe";
import type { TableGame, TableGames } from "../../../../DamnSimple-Blackjack/src/multiplayer/TableGame";
import { GameDatabase, IN_MEMORY_DB_PATH } from "../../db/Database";
import { GuestRepository } from "../../db/GuestRepository";
import { TablePersistence } from "../../db/TablePersistence";
import { RedactedLogger } from "../../RedactedLogger";
import { TableActor } from "../TableActor";

const GAMES: TableGames = new Map([
    ...TABLE_GAMES,
    [PEBBLES.id, createMatchTableGame(PEBBLES) as unknown as TableGame],
]);
const PLACE = { room: 1, stationId: "pebbles-1" };
const STARTING_CENTS = 100_000;

let nowMs: number;
let database: GameDatabase;
let guests: GuestRepository;
let persistence: TablePersistence;
let registry: SeatRegistry;
let actor: TableActor | null;
let requests: number;

function startService(): void {
    registry = new SeatRegistry({
        maxTables: 5,
        tableConfig: {},
        randomInt: () => 0,
        createShoe: () => ServerShoe.fromFixedDraws([], () => 0),
        games: GAMES,
    });
    actor = null;
    for (const table of persistence.loadAllTables(() => 0)) {
        registry.gameOf(table).prepareForReconnect(table, nowMs);
        registry.restoreTable(table);
    }
}

function actorOf(table: OnlineTable): TableActor {
    actor ??= new TableActor(table, {
        persistence,
        guests,
        logger: new RedactedLogger("error", () => undefined),
        now: () => nowMs,
        scheduler: { set: () => null, clear: () => undefined },
        randomInt: () => 0,
        syncGuestIndex: (id) => registry.syncGuestIndexForTable(id),
        retireTable: (id, atMs) => registry.retireTableIfEmpty(id, atMs),
        onTableClosed: () => undefined,
        game: registry.gameOf(table),
    });
    return actor;
}

/** Sits a guest down, or back at their own seat, and returns how to play from there. */
function sit(guestId: string, connectionId: string) {
    const target = registry.findStationTarget(guestId, PLACE, [PLACE.stationId], PEBBLES.id);
    const table = target.ok ? target.table : null;
    const joined = registry.joinStation(guestId, connectionId, PLACE, table, nowMs, PEBBLES.id);
    if (!joined.ok) {
        throw new Error(joined.message);
    }
    const messages: ServerMessage<AnyViews>[] = [];
    const connection = {
        connectionId,
        guestId,
        send: (message: ServerMessage<AnyViews>) => void messages.push(message),
        close: () => undefined,
    };
    actorOf(registry.tables.get(joined.tableId)!).onJoined(joined, connection);
    const view = (): MatchSnapshot => {
        const { game, tableId } = { game: GAMES.get(PEBBLES.id)!, tableId: joined.tableId };
        return game.buildPublicSnapshot(registry.tables.get(tableId)!, nowMs) as MatchSnapshot;
    };
    const act = (deed: MatchDeed): void => {
        requests += 1;
        const ids = { requestId: `q-${requests}`, roundId: view().roundId, seatId: joined.seatId };
        actor!.handleClientMessage(connection, { ...deed, ...ids } as TableClientMessage);
    };
    const pose = (numbers: readonly number[]): void =>
        actor!.handleClientMessage(connection, { type: "match_pose", pose: numbers });
    return { act, pose, view, messages, drop: () => actor!.handleDisconnect(connectionId) };
}

beforeEach(() => {
    nowMs = 1_000_000;
    requests = 0;
    database = GameDatabase.open(IN_MEMORY_DB_PATH);
    guests = new GuestRepository(database, { sessionTtlMs: 3_600_000, now: () => nowMs });
    persistence = new TablePersistence(database, GAMES);
    startService();
});

afterEach(() => {
    actor?.dispose();
    database.close();
});

it("keeps a match through a dropped connection and a restart of the service, and no chips move", () => {
    const [annId, boId] = [0, 1].map(() => guests.createGuestWithSession(STARTING_CENTS).guest.guestId);
    const ann = sit(annId, "a-1");
    const bo = sit(boId, "b-1");
    ann.act({ type: "press_ready" });
    bo.act({ type: "press_ready" });
    ann.act({ type: "match_move", move: { take: 3 } });
    expect(bo.messages.at(-2)).toMatchObject({
        type: "event",
        event: { type: "match_updated", played: { move: { take: 3 } }, table: { state: { left: 7 } } },
    });

    bo.drop();
    nowMs += 45_000;
    const boAgain = sit(boId, "b-2");
    boAgain.act({ type: "match_move", move: { take: 2 } });
    expect(boAgain.view().state).toMatchObject({ left: 5 });

    actor!.dispose();
    nowMs += 30_000;
    startService();
    const annAgain = sit(annId, "a-2");
    expect(annAgain.messages).toContainEqual(
        expect.objectContaining({ type: "snapshot", snapshot: expect.objectContaining({ phase: "Playing" }) }),
    );
    annAgain.act({ type: "match_move", move: { take: 1 } });
    expect(annAgain.view()).toMatchObject({ state: { left: 4 }, turnSeatId: "s-2" });
    expect(guests.getGuest(annId)?.balanceCents).toBe(STARTING_CENTS);
});

it("shows everyone else what a player does with their hands and feet, and keeps nothing of it", () => {
    const [annId, boId] = [0, 1].map(() => guests.createGuestWithSession(STARTING_CENTS).guest.guestId);
    const ann = sit(annId, "a-1");
    const bo = sit(boId, "b-1");
    const [annHas, boHas, seq] = [ann.messages.length, bo.messages.length, ann.view().seq];
    ann.pose([1, 250, -40]);
    expect(bo.messages.slice(boHas)).toEqual([{ type: "match_pose", seatId: "s-1", pose: [1, 250, -40] }]);
    expect(ann.messages).toHaveLength(annHas);
    expect(ann.view().seq).toBe(seq);

    // Somebody whose connection dropped shows nothing any more.
    ann.drop();
    const before = bo.messages.length;
    ann.pose([0, 0, 0]);
    expect(bo.messages).toHaveLength(before);
});
