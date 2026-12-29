// src/multiplayer/TableGame.ts
import type { RandomInt } from "../core/RandomInt";
import type { TablePlace } from "./FloorProtocol";
import type { AnyViews, SeatActionErrorCode, TableClientMessage, TableViews } from "./Protocol";
import type { ServerShoe } from "./ServerShoe";

/**
 * The only game there was before tables named theirs. A table saved without a game is one of these, and so is every
 * table that a page from before the shared floor can show.
 */
export const FIRST_GAME = "blackjack";

/** What the shared code reads of a seat. */
export interface TableSeat {
    readonly seatId: string | null;
    readonly guestId: string | null;
}

/** What the shared code reads of a table. The rest belongs to its game. */
export interface GameTable {
    /** The id of its `TableGame`. */
    readonly game: string;
    readonly tableId: string;
    /** Where it stands on the casino floor. Null for a table opened by a page from before the shared floor. */
    readonly place: TablePlace | null;
    /** Counts the events, so that a browser notices a missed one. */
    readonly seq: number;
    /** "Empty" while nobody has a seat. The other phases are the game's own. */
    readonly phase: string;
    /** Set while the table is empty, with the time at which it may close. */
    readonly emptyCloseTimerId: number | null;
    readonly emptyCloseDeadlineMs: number | null;
    readonly seats: readonly TableSeat[];
}

/** One balance change to apply with a table mutation. Positive amounts credit the guest. */
export interface LedgerDelta {
    /** The same change always gets the same id, so that it can never be applied twice. */
    entryId: string;
    guestId: string;
    roundId: string;
    handId: string | null;
    kind: string;
    deltaCents: number;
}

/** What a table did, or why it did nothing. A rejected mutation leaves the table as it was. */
export type TableMutationResult<Delta extends LedgerDelta = LedgerDelta, Event = AnyViews["event"]> =
    | {
          ok: true;
          events: Event[];
          ledgerDeltas: Delta[];
          nextDeadlineMs: number | null;
          shouldCloseTable?: boolean;
      }
    | { ok: false; code: SeatActionErrorCode; message: string };

/** Which seat a guest holds after sitting down, and which old connection, if any, to close. */
export interface SeatAssignment {
    seatIndex: number;
    seatId: string;
    isReconnect: boolean;
    replacedConnectionId: string | null;
}

export type SeatGuestResult<Event = AnyViews["event"]> =
    | (Extract<TableMutationResult<LedgerDelta, Event>, { ok: true }> & SeatAssignment)
    | Extract<TableMutationResult, { ok: false }>;

/** Something a seated player asks the game to do. The shared code answers the other messages itself. */
export type TableAction = Exclude<TableClientMessage, { type: "hello" | "ping" | "request_snapshot" | "match_pose" }>;

/** What a game may need to know to carry out an action. */
export interface ActionContext {
    readonly balanceCents: number;
    readonly nowMs: number;
    readonly randomInt: RandomInt;
}

/** What the service adds to a player's private state. */
export interface PrivateStateMeta {
    hasRecoveryCode: boolean;
    resetCooldownEndsAtMs: number | null;
    conciergeCooldownEndsAtMs: number | null;
}

/** The service's settings for new tables. A game takes what it has a use for. */
export interface NewTableSetup {
    readonly tableConfig: { readonly maxSeats?: number };
    readonly createShoe: () => ServerShoe;
    readonly randomInt: RandomInt;
}

type Result<Views extends TableViews> = TableMutationResult<LedgerDelta, Views["event"]>;

/**
 * A game that several players play at one table. It says what happens at the table; the shared code seats guests, saves
 * each change before anyone hears of it, undoes one that could not be saved, answers a repeated request once and calls
 * back at each deadline. A game has no browser or server code, so that solo play can run the same rules in the page.
 *
 * Every method that changes a table changes the one it is given. Money moves only through `ledgerDeltas`.
 */
export interface TableGame<Table extends GameTable = GameTable, Views extends TableViews = AnyViews> {
    /** Also the kind of its stations on the casino floor. */
    readonly id: string;
    /** How many seats each of its tables has. Left out, the service's own settings say so. */
    readonly seatCount?: number;

    createTable(tableId: string, place: TablePlace | null, setup: NewTableSetup): Table;
    /** JSON of an object that names the game under `game`. */
    serialize(table: Table): string;
    /** Throws for anything that is not a sound table of this game. */
    deserialize(json: string, randomInt: RandomInt): Table;
    /** Holds every seat of a table loaded after a restart until its player has had time to reconnect. */
    prepareForReconnect(table: Table, nowMs: number): void;

    /** Gives a guest their own seat back, or else a free one. */
    seatGuest(table: Table, guestId: string, connectionId: string, nowMs: number): SeatGuestResult<Views["event"]>;
    /** Keeps the seat, the bets and any open decision for a player whose connection dropped. */
    markDisconnected(table: Table, guestId: string, connectionId: string, nowMs: number): Result<Views>;
    act(table: Table, guestId: string, action: TableAction, context: ActionContext): Result<Views>;
    /** Does whatever has come due: a phase that ran out, a held seat, an empty table. */
    advanceTimers(table: Table, nowMs: number, randomInt: RandomInt): Result<Views>;
    /** When `advanceTimers` next has something to do. */
    computeNextDeadlineMs(table: Table): number | null;

    /** What a guest has at stake at this table. */
    getLiveStakeCents(table: Table, guestId: string): number;
    /** What everyone may see. */
    buildPublicSnapshot(table: Table, nowMs: number): Views["snapshot"];
    /** What only this seated guest may see. */
    buildPrivatePlayerState(
        table: Table,
        guestId: string,
        balanceCents: number,
        meta: PrivateStateMeta,
        nowMs: number,
    ): Views["privateState"];
}

/** The games a service runs, by id. */
export type TableGames = ReadonlyMap<string, TableGame>;

export function getTableGame(games: TableGames, id: string): TableGame {
    const game = games.get(id);
    if (game === undefined) {
        throw new Error(`There is no online game "${id}".`);
    }
    return game;
}

/** Restores a saved table with the game that it names. */
export function deserializeGameTable(games: TableGames, json: string, randomInt: RandomInt): GameTable {
    const { game = FIRST_GAME } = JSON.parse(json) as { game?: string };
    return getTableGame(games, game).deserialize(json, randomInt);
}

/** The seat a guest holds at this table, or null. */
export function findSeatByGuest<Table extends { readonly seats: readonly TableSeat[] }>(
    table: Table,
    guestId: string,
): (Table["seats"][number] & { seatId: string }) | null {
    const seat = table.seats.find((candidate) => candidate.seatId !== null && candidate.guestId === guestId);
    return (seat ?? null) as (Table["seats"][number] & { seatId: string }) | null;
}

/** Number of seats that a guest holds, connected or not. */
export function countSeatedSeats({ seats }: Pick<GameTable, "seats">): number {
    return seats.filter(({ seatId }) => seatId !== null).length;
}

export function hasFreeSeat({ seats }: Pick<GameTable, "seats">): boolean {
    return seats.some(({ seatId }) => seatId === null);
}
