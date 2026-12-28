import { OnlineTable, TABLE_GAMES } from "../../../../DamnSimple-Blackjack/src/multiplayer/OnlineGames";
import type { ServerMessage, TableClientMessage } from "../../../../DamnSimple-Blackjack/src/multiplayer/Protocol";
import { SeatRegistry } from "../../../../DamnSimple-Blackjack/src/multiplayer/SeatRegistry";
import { ServerShoe } from "../../../../DamnSimple-Blackjack/src/multiplayer/ServerShoe";
import { TableGames } from "../../../../DamnSimple-Blackjack/src/multiplayer/TableGame";
import { GameDatabase, IN_MEMORY_DB_PATH } from "../../db/Database";
import { GuestRepository } from "../../db/GuestRepository";
import { TablePersistence } from "../../db/TablePersistence";
import { RedactedLogger } from "../../RedactedLogger";
import { TableActor } from "../TableActor";
import { DICE_TEST_GAME, DiceTable, ROLL_EVERY_MS } from "./diceTestGame";

const GAMES: TableGames = new Map([...TABLE_GAMES, [DICE_TEST_GAME.id, DICE_TEST_GAME]]);
const DICE = DICE_TEST_GAME.id;
const STARTING_CENTS = 100_000;
const DICE_PLACE = { room: 1, stationId: "dice-1" };
const DICE_STATIONS = ["dice-1", "dice-2"];
const CARDS_PLACE = { room: 1, stationId: "cards-1" };

let nowMs: number;
let rolls: number[];
let database: GameDatabase;
let guests: GuestRepository;
let persistence: TablePersistence;
let registry: SeatRegistry;
let actors: TableActor[];

function newRegistry(maxTables = 5): SeatRegistry {
    return new SeatRegistry({
        maxTables,
        tableConfig: {},
        randomInt: () => 0,
        createShoe: () => ServerShoe.fromFixedDraws([], () => 0),
        games: GAMES,
    });
}

function runTable(table: OnlineTable): TableActor {
    const actor = new TableActor(table, {
        persistence,
        guests,
        logger: new RedactedLogger("error", () => undefined),
        now: () => nowMs,
        scheduler: { set: () => null, clear: () => undefined },
        randomInt: () => rolls.shift() as number,
        syncGuestIndex: (id) => registry.syncGuestIndexForTable(id),
        retireTable: (id, atMs) => registry.retireTableIfEmpty(id, atMs),
        onTableClosed: () => undefined,
        game: registry.gameOf(table),
    });
    actors.push(actor);
    return actor;
}

function newGuest(): string {
    return guests.createGuestWithSession(STARTING_CENTS).guest.guestId;
}

function balanceOf(guestId: string): number | undefined {
    return guests.getGuest(guestId)?.balanceCents;
}

/** Sits a guest down at the dice and returns the table with their connection to it. */
function sitAtDice(guestId: string) {
    const target = registry.findStationTarget(guestId, DICE_PLACE, DICE_STATIONS, DICE);
    if (!target.ok) {
        throw new Error(target.message);
    }
    const joined = registry.joinStation(guestId, "conn-1", DICE_PLACE, target.table, nowMs, DICE);
    if (!joined.ok) {
        throw new Error(joined.message);
    }
    const table = registry.tables.get(joined.tableId) as OnlineTable;
    const messages: ServerMessage[] = [];
    const connection = {
        connectionId: "conn-1",
        guestId,
        send: (message: ServerMessage) => void messages.push(message),
        close: () => undefined,
    };
    const actor = runTable(table);
    actor.onJoined(joined, connection);
    return { actor, connection, messages, table: table as unknown as DiceTable };
}

function bet(betChips: number, requestId = "bet-1"): TableClientMessage {
    return { type: "place_bet", requestId, roundId: "r-0", seatId: "s-0", decisionId: "d-1", betChips };
}

function roll(actor: TableActor): void {
    nowMs += ROLL_EVERY_MS;
    actor.tick();
}

beforeEach(() => {
    nowMs = 1_000_000;
    rolls = [];
    actors = [];
    database = GameDatabase.open(IN_MEMORY_DB_PATH);
    guests = new GuestRepository(database, { sessionTtlMs: 60_000, now: () => nowMs });
    persistence = new TablePersistence(database, GAMES);
    registry = newRegistry();
});

afterEach(() => {
    actors.forEach((actor) => actor.dispose());
    jest.restoreAllMocks();
    database.close();
});

describe("a second game at the shared tables", () => {
    it("keeps a bet from roll to roll, over a dropped connection and a restart, and pays it once", () => {
        rolls = [4, 3, 0, 0];
        const guestId = newGuest();
        const { actor, connection, messages } = sitAtDice(guestId);
        expect(messages.map(({ type }) => type)).toEqual(["welcome", "snapshot", "private_state"]);

        actor.handleClientMessage(connection, bet(50));
        actor.handleClientMessage(connection, bet(50));
        expect(messages.filter(({ type }) => type === "action_ack")).toHaveLength(2);
        expect(balanceOf(guestId)).toBe(95_000);
        roll(actor);
        actor.handleDisconnect(connection.connectionId);
        roll(actor);
        expect(registry.getLiveStakeCents(guestId)).toBe(5_000);

        actor.dispose();
        registry = newRegistry();
        const [saved] = persistence.loadAllTables(() => 0);
        expect(registry.gameOf(saved)).toBe(DICE_TEST_GAME);
        expect(saved).toMatchObject({ rolls: [4, 3], seats: [{ guestId, betCents: 5_000 }, { seatId: null }] });
        registry.gameOf(saved).prepareForReconnect(saved, nowMs);
        registry.restoreTable(saved);
        const { actor: restarted } = sitAtDice(guestId);
        roll(restarted);
        roll(restarted);

        expect(balanceOf(guestId)).toBe(105_000);
        expect(registry.getLiveStakeCents(guestId)).toBe(0);
    });

    it("takes back a bet that could not be saved", () => {
        const guestId = newGuest();
        const { actor, connection, messages, table } = sitAtDice(guestId);
        jest.spyOn(persistence, "commitTableMutation").mockImplementationOnce(() => {
            throw new Error("disk full");
        });

        actor.handleClientMessage(connection, bet(50));

        expect(messages.at(-1)).toMatchObject({ type: "action_error", requestId: "bet-1" });
        expect([table.seats[0].betCents, balanceOf(guestId)]).toEqual([0, STARTING_CENTS]);
        actor.handleClientMessage(connection, bet(50));
        expect([table.seats[0].betCents, balanceOf(guestId)]).toEqual([5_000, 95_000]);
    });

    it("sends a player with a seat at another game back to it", () => {
        const guestId = newGuest();
        const cards = registry.joinStation(guestId, "conn-1", CARDS_PLACE, null, nowMs);
        expect(cards.ok).toBe(true);

        expect(registry.findStationTarget(guestId, DICE_PLACE, DICE_STATIONS, DICE)).toMatchObject({
            ok: false,
            reason: "seated_elsewhere",
            offer: CARDS_PLACE,
        });
    });

    it("only offers tables of the same game, also when the map now has it where another was", () => {
        registry = newRegistry(2);
        registry.joinStation("a", "conn-a", DICE_PLACE, null, nowMs, DICE);
        registry.joinStation("b", "conn-b", { room: 1, stationId: "dice-2" }, null, nowMs);

        expect(registry.findStationTarget("c", { room: 1, stationId: "dice-2" }, DICE_STATIONS, DICE)).toMatchObject({
            ok: false,
            reason: "full",
            offer: DICE_PLACE,
        });
        expect(registry.findStationTarget("c", CARDS_PLACE, ["cards-1"])).toMatchObject({
            reason: "busy",
            offer: null,
        });
    });

    it("never seats a page from before the shared floor at a game it cannot show", () => {
        const guestId = newGuest();
        const { table } = sitAtDice(guestId);

        expect(registry.joinOrReconnect(guestId, "conn-2", nowMs)).toMatchObject({ ok: false, code: "TABLE_BUSY" });
        const other = registry.joinOrReconnect("other", "conn-3", nowMs);

        expect(other.ok && registry.tables.get(other.tableId)?.game).toBe("blackjack");
        expect(table.seats[0].connectionId).toBe("conn-1");
    });
});
