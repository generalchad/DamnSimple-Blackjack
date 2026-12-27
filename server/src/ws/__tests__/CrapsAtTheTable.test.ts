import { CRAPS_TABLE_GAME } from "../../../../DamnSimple-Blackjack/src/multiplayer/CrapsTableGame";
import { OnlineTable, TABLE_GAMES } from "../../../../DamnSimple-Blackjack/src/multiplayer/OnlineGames";
import type {
    AnyViews,
    ServerMessage,
    SharedBetViews,
    TableClientMessage,
} from "../../../../DamnSimple-Blackjack/src/multiplayer/Protocol";
import { SeatRegistry } from "../../../../DamnSimple-Blackjack/src/multiplayer/SeatRegistry";
import { ServerShoe } from "../../../../DamnSimple-Blackjack/src/multiplayer/ServerShoe";
import type { TableGames } from "../../../../DamnSimple-Blackjack/src/multiplayer/TableGame";
import { GameDatabase, IN_MEMORY_DB_PATH } from "../../db/Database";
import { GuestRepository } from "../../db/GuestRepository";
import { TablePersistence } from "../../db/TablePersistence";
import { RedactedLogger } from "../../RedactedLogger";
import { TableActor } from "../TableActor";

const GAMES: TableGames = new Map([...TABLE_GAMES, [CRAPS_TABLE_GAME.id, CRAPS_TABLE_GAME]]);
const PLACE = { room: 1, stationId: "craps-1" };
const STARTING_CENTS = 100_000;
const TOSS = { direction: -1, strength: 4 };

type Message = ServerMessage<SharedBetViews>;

let nowMs: number;
/** The faces that the dice will show. */
let faces: number[];
let alarm: { ring: () => void; atMs: number } | null;
let database: GameDatabase;
let guests: GuestRepository;
let persistence: TablePersistence;
let registry: SeatRegistry;
let requestCount: number;

function startService(): void {
    persistence = new TablePersistence(database, GAMES);
    registry = new SeatRegistry({
        maxTables: 5,
        tableConfig: {},
        createShoe: () => ServerShoe.fromFixedDraws([], () => 0),
        randomInt: () => 0,
        games: GAMES,
    });
}

function runTable(table: OnlineTable): TableActor {
    return new TableActor(table, {
        persistence,
        guests,
        logger: new RedactedLogger("error", () => undefined),
        now: () => nowMs,
        scheduler: {
            set: (ring, delayMs) => (alarm = { ring, atMs: nowMs + Math.max(delayMs, 0) }),
            clear: () => (alarm = null),
        },
        randomInt: () => (faces.shift() as number) - 1,
        syncGuestIndex: (id) => registry.syncGuestIndexForTable(id),
        retireTable: (id, atMs) => registry.retireTableIfEmpty(id, atMs),
        onTableClosed: () => undefined,
        game: registry.gameOf(table),
    });
}

/** Lets time pass, with the table's timer going off whenever it is set to. */
function wait(ms: number): void {
    const untilMs = nowMs + ms;
    while (alarm !== null && alarm.atMs <= untilMs) {
        const { ring, atMs } = alarm;
        alarm = null;
        nowMs = atMs;
        ring();
    }
    nowMs = untilMs;
}

class Player {
    public readonly messages: Message[] = [];
    private readonly connection;

    public constructor(
        private readonly actor: TableActor,
        public readonly guestId: string,
        private readonly connectionId: string,
    ) {
        this.connection = {
            connectionId,
            guestId,
            send: (message: ServerMessage<AnyViews>) => void this.messages.push(message as Message),
            close: () => undefined,
        };
    }

    public sit(): this {
        const table = this.actor.table;
        const joined = registry.joinStation(this.guestId, this.connectionId, PLACE, table, nowMs, "craps");
        if (!joined.ok) {
            throw new Error(joined.message);
        }
        this.actor.onJoined(joined, this.connection);
        return this;
    }

    public send(message: Record<string, unknown>, requestId = `q-${(requestCount += 1)}`): void {
        const { roundId } = CRAPS_TABLE_GAME.buildPublicSnapshot(this.actor.table as never, nowMs);
        const seatId = this.actor.table.seats.find(({ guestId }) => guestId === this.guestId)?.seatId;
        const whole = { roundId, seatId, requestId, ...message } as unknown as TableClientMessage;
        this.actor.handleClientMessage(this.connection, whole);
    }

    public drop(): void {
        this.actor.handleDisconnect(this.connectionId);
    }

    public get rounds() {
        return this.messages.flatMap((message) =>
            message.type === "event" && message.event.type === "round_played" ? [message.event] : [],
        );
    }

    public get balanceCents(): number | undefined {
        return guests.getGuest(this.guestId)?.balanceCents;
    }
}

function newGuest(): string {
    return guests.createGuestWithSession(STARTING_CENTS).guest.guestId;
}

/** A table where both players have $10 on Pass, the first one has the dice, and betting is closed. */
function twoPlayersReadyToThrow(): { actor: TableActor; ann: Player; bob: Player } {
    const annId = newGuest();
    const opened = registry.joinStation(annId, "c-ann", PLACE, null, nowMs, "craps");
    if (!opened.ok) {
        throw new Error(opened.message);
    }
    const actor = runTable(registry.tables.get(opened.tableId) as OnlineTable);
    const ann = new Player(actor, annId, "c-ann").sit();
    const bob = new Player(actor, newGuest(), "c-bob").sit();
    for (const player of [ann, bob]) {
        player.send({ type: "place_bets", bets: { pass: 10 } });
    }
    for (const player of [ann, bob]) {
        player.send({ type: "press_ready" });
    }
    wait(0);
    return { actor, ann, bob };
}

beforeEach(() => {
    nowMs = 1_000_000;
    faces = [];
    alarm = null;
    requestCount = 0;
    database = GameDatabase.open(IN_MEMORY_DB_PATH);
    guests = new GuestRepository(database, { sessionTtlMs: 60_000, now: () => nowMs });
    startService();
});

afterEach(() => {
    jest.restoreAllMocks();
    database.close();
});

describe("Craps on the server", () => {
    it("shows everyone the same throw, and rolls once for a throw that was sent twice", () => {
        const { ann, bob } = twoPlayersReadyToThrow();
        faces = [5, 6];
        ann.send({ type: "throw_dice", toss: TOSS }, "throw");
        ann.send({ type: "throw_dice", toss: TOSS }, "throw");

        expect(ann.rounds).toHaveLength(1);
        expect(bob.rounds).toEqual(ann.rounds);
        expect(bob.rounds[0]).toMatchObject({ toss: TOSS, state: { lastRound: { dice: [5, 6] } } });
        expect(
            ann.messages.filter((message) => message.type === "action_ack" && message.requestId === "throw"),
        ).toHaveLength(2);
        expect([ann.balanceCents, bob.balanceCents]).toEqual([STARTING_CENTS + 1_000, STARTING_CENTS + 1_000]);
    });

    it("takes back a roll that could not be saved, and tells nobody what it was", () => {
        const { ann, bob } = twoPlayersReadyToThrow();
        jest.spyOn(persistence, "commitTableMutation").mockImplementationOnce(() => {
            throw new Error("disk full");
        });
        faces = [1, 2, 5, 6];
        ann.send({ type: "throw_dice", toss: TOSS });
        expect(ann.messages.at(-1)).toMatchObject({ type: "action_error" });
        expect([bob.rounds, bob.balanceCents]).toEqual([[], STARTING_CENTS - 1_000]);

        ann.send({ type: "throw_dice", toss: TOSS });

        expect(bob.rounds).toHaveLength(1);
        expect([ann.balanceCents, bob.balanceCents]).toEqual([STARTING_CENTS + 1_000, STARTING_CENTS + 1_000]);
    });

    it("goes on after a restart with a point set, also for a player who never comes back", () => {
        const { actor, ann, bob } = twoPlayersReadyToThrow();
        faces = [2, 4];
        ann.send({ type: "throw_dice", toss: TOSS });
        bob.drop();
        actor.dispose();

        startService();
        nowMs += 5_000;
        const [saved] = persistence.loadAllTables(() => 0);
        registry.gameOf(saved).prepareForReconnect(saved, nowMs);
        registry.restoreTable(saved);
        const restarted = runTable(saved);
        restarted.persistAndArm();
        const returned = new Player(restarted, ann.guestId, "c-ann-2").sit();
        expect(returned.messages[1]).toMatchObject({
            type: "snapshot",
            snapshot: { state: { point: 6 }, thrower: { seatId: "s-1" }, rules: { fieldTriple: "twelve" } },
        });

        faces = [1, 1, 3, 3];
        wait(120_000);

        expect(returned.rounds).toHaveLength(2);
        expect([ann.balanceCents, bob.balanceCents]).toEqual([STARTING_CENTS + 1_000, STARTING_CENTS + 1_000]);
        expect(registry.getTableForGuest(bob.guestId)).toBeNull();
    });
});
