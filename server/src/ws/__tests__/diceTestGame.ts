import {
    GameTable,
    LedgerDelta,
    TableGame,
    TableMutationResult,
    findSeatByGuest,
} from "../../../../DamnSimple-Blackjack/src/multiplayer/TableGame";
import type {
    PrivatePlayerState,
    PublicTableSnapshot,
} from "../../../../DamnSimple-Blackjack/src/multiplayer/Protocol";

export const ROLL_EVERY_MS = 10_000;
const SIDES = 6;
const WINNING_ROLL = 0;
const LOSING_ROLL = 1;

interface DiceSeat {
    seatId: string | null;
    guestId: string | null;
    connectionId: string | null;
    betCents: number;
}

export interface DiceTable extends GameTable {
    readonly game: "dice-test";
    seq: number;
    phase: "Empty" | "Rolling";
    seats: DiceSeat[];
    rolls: number[];
    nextRollMs: number | null;
}

function done(table: DiceTable, ledgerDeltas: LedgerDelta[] = []): Extract<TableMutationResult, { ok: true }> {
    table.seq += 1;
    return { ok: true, events: [], ledgerDeltas, nextDeadlineMs: table.nextRollMs };
}

function ledger(table: DiceTable, { guestId, seatId }: DiceSeat, kind: string, deltaCents: number): LedgerDelta {
    const roundId = `r-${table.rolls.length}`;
    const entryId = [table.tableId, roundId, seatId, kind].join(":");
    return { entryId, guestId: guestId as string, roundId, handId: null, kind, deltaCents };
}

/**
 * A game that shares nothing with Blackjack, for tests of the code that every online game uses. As in Craps, a bet
 * stays on the table from roll to roll until one of them settles it.
 */
export const DICE_TEST_GAME: TableGame<DiceTable> = {
    id: "dice-test",
    createTable: (tableId, place) => ({
        game: "dice-test",
        tableId,
        place,
        seq: 0,
        phase: "Empty",
        emptyCloseTimerId: null,
        emptyCloseDeadlineMs: null,
        seats: [0, 1].map(() => ({ seatId: null, guestId: null, connectionId: null, betCents: 0 })),
        rolls: [],
        nextRollMs: null,
    }),
    serialize: (table) => JSON.stringify(table),
    deserialize: (json) => JSON.parse(json) as DiceTable,
    prepareForReconnect: (table, nowMs) => {
        table.nextRollMs = nowMs + ROLL_EVERY_MS;
    },
    seatGuest: (table, guestId, connectionId, nowMs) => {
        const held = findSeatByGuest(table, guestId);
        const seat = held ?? table.seats.find(({ seatId }) => seatId === null);
        if (seat === undefined) {
            return { ok: false, code: "TABLE_BUSY", message: "This table is full." };
        }
        const replacedConnectionId = held?.connectionId ?? null;
        const seatIndex = table.seats.indexOf(seat);
        const seatId = seat.seatId ?? `s-${seatIndex}`;
        Object.assign(seat, { seatId, guestId, connectionId });
        table.phase = "Rolling";
        table.nextRollMs ??= nowMs + ROLL_EVERY_MS;
        return { ...done(table), seatIndex, seatId, isReconnect: held !== null, replacedConnectionId };
    },
    markDisconnected: (table, guestId) => {
        const seat = findSeatByGuest(table, guestId);
        if (seat !== null) {
            seat.connectionId = null;
        }
        return done(table);
    },
    act: (table, guestId, action, { balanceCents }) => {
        const seat = findSeatByGuest(table, guestId);
        if (seat === null || action.type !== "place_bet") {
            return { ok: false, code: "ILLEGAL_ACTION", message: "There is only a bet to make here." };
        }
        const betCents = action.betChips * 100;
        if (betCents > balanceCents) {
            return { ok: false, code: "INSUFFICIENT_FUNDS", message: "You do not have enough chips." };
        }
        seat.betCents += betCents;
        return done(table, [ledger(table, seat, "bet", -betCents)]);
    },
    advanceTimers: (table, nowMs, randomInt) => {
        const roll = randomInt(SIDES);
        table.rolls.push(roll);
        table.nextRollMs = nowMs + ROLL_EVERY_MS;
        const isSettled = roll === WINNING_ROLL || roll === LOSING_ROLL;
        const winners = roll === WINNING_ROLL ? table.seats.filter(({ betCents }) => betCents > 0) : [];
        const payouts = winners.map((seat) => ledger(table, seat, "payout", seat.betCents * 2));
        if (isSettled) {
            table.seats.forEach((seat) => (seat.betCents = 0));
        }
        return done(table, payouts);
    },
    computeNextDeadlineMs: ({ nextRollMs }) => nextRollMs,
    getLiveStakeCents: (table, guestId) => findSeatByGuest(table, guestId)?.betCents ?? 0,
    // The protocol only knows Blackjack's views, so these stand in for this game's own.
    buildPublicSnapshot: ({ rolls }) => ({ rolls }) as unknown as PublicTableSnapshot,
    buildPrivatePlayerState: (table, guestId, balanceCents) =>
        ({ balanceCents, betCents: findSeatByGuest(table, guestId)?.betCents }) as unknown as PrivatePlayerState,
};
