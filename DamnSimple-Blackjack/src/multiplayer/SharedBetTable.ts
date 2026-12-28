import type { RandomInt } from "../core/RandomInt";
import { readRules, RuleSet, standardRules } from "../core/RuleOptions";
import { ChipBets, SeatCents, SharedBetEngine, SharedBetState, stakeCents } from "../core/SharedBets";
import type { TablePlace } from "./FloorProtocol";
import type { SeatStatus } from "./Protocol";
import {
    invalid,
    readArray,
    readBoolean,
    readNonNegativeInteger,
    readNullable,
    readObject,
    readOneOf,
    readPlace,
    readString,
} from "./SavedFields";
import type { SharedBetPhase } from "./SharedBetProtocol";
import type { GameTable } from "./TableGame";
import { DISCONNECT_GRACE_MS } from "./TableTimes";

const TABLE_VERSION = 1;
const INITIAL_SEQ = 1;
const PHASES: readonly SharedBetPhase[] = ["Empty", "Idle", "Betting", "Throwing"];
const SEAT_STATUSES: readonly SeatStatus[] = ["empty", "occupied", "reserved", "disconnected", "leaving"];

export interface SharedBetSeat {
    readonly seatIndex: number;
    /** Different each time somebody sits down, so that bets never pass from one player to the next. */
    seatId: string | null;
    guestId: string | null;
    connectionId: string | null;
    status: SeatStatus;
    /** Until when the seat waits for a player who dropped or went to the Cashier. */
    heldUntilMs: number | null;
    isReady: boolean;
    missedWindows: number;
}

export type TakenSeat = SharedBetSeat & { seatId: string; guestId: string };

/** Everything the server keeps of a table where every seat bets on the same cards or dice. */
export interface SharedBetTable<State = SharedBetState, Rules = object> extends GameTable {
    readonly game: string;
    readonly tableId: string;
    readonly place: TablePlace | null;
    seq: number;
    phase: SharedBetPhase;
    phaseDeadlineMs: number | null;
    emptyCloseTimerId: number | null;
    emptyCloseDeadlineMs: number | null;
    rules: Rules;
    state: State;
    seats: SharedBetSeat[];
    roundNumber: number;
    /** The seat whose turn it is, or was last. The next turn goes to a seat after it. */
    throwerIndex: number;
    /** The player who has the dice until their turn ends. */
    throwerSeatId: string | null;
    isHoldingDice: boolean;
    nextSeatNumber: number;
    /** Numbers the changes in the ledger, so that each one can only be made once. */
    nextEntryNumber: number;
    /** Stakes to pay back, by seat, because the saved bets could not be right. */
    owedCents: SeatCents;
}

export function newSeat(seatIndex: number): SharedBetSeat {
    return {
        seatIndex,
        seatId: null,
        guestId: null,
        connectionId: null,
        status: "empty",
        heldUntilMs: null,
        isReady: false,
        missedWindows: 0,
    };
}

export function newSharedBetTable<
    Bets extends ChipBets,
    State extends SharedBetState<Bets>,
    Rules extends RuleSet<Rules>,
>(
    engine: SharedBetEngine<Bets, State, Rules>,
    { tableId, place, maxSeats }: { tableId: string; place: TablePlace | null; maxSeats: number },
    randomInt: RandomInt,
): SharedBetTable<State, Rules> {
    const rules = standardRules(engine.ruleList);
    return {
        game: engine.id,
        tableId,
        place,
        seq: INITIAL_SEQ,
        phase: "Empty",
        phaseDeadlineMs: null,
        emptyCloseTimerId: null,
        emptyCloseDeadlineMs: null,
        rules,
        state: engine.readState(null, rules, randomInt).state,
        seats: Array.from({ length: maxSeats }, (_, seatIndex) => newSeat(seatIndex)),
        roundNumber: 0,
        throwerIndex: maxSeats - 1,
        throwerSeatId: null,
        isHoldingDice: false,
        nextSeatNumber: 1,
        nextEntryNumber: 1,
        owedCents: {},
    };
}

export function takenSeats({ seats }: Pick<SharedBetTable, "seats">): TakenSeat[] {
    return seats.filter((seat): seat is TakenSeat => seat.seatId !== null && seat.guestId !== null);
}

export function hasBets(table: Pick<SharedBetTable, "state">, { seatId }: Pick<TakenSeat, "seatId">): boolean {
    return stakeCents(table.state, seatId) > 0;
}

export function roundIdOf({ roundNumber }: Pick<SharedBetTable, "roundNumber">): string {
    return `r-${roundNumber}`;
}

export function serializeSharedBetTable(table: SharedBetTable): string {
    const { game, ...rest } = table;
    return JSON.stringify({ game, version: TABLE_VERSION, table: rest });
}

function readSeat(value: unknown, path: string): SharedBetSeat {
    const record = readObject(value, path);
    const at = (name: string): string => `${path}.${name}`;
    const seat: SharedBetSeat = {
        seatIndex: readNonNegativeInteger(record.seatIndex, at("seatIndex")),
        seatId: readNullable(record.seatId, at("seatId"), readString),
        guestId: readNullable(record.guestId, at("guestId"), readString),
        connectionId: readNullable(record.connectionId, at("connectionId"), readString),
        status: readOneOf(record.status, SEAT_STATUSES, at("status")),
        heldUntilMs: readNullable(record.heldUntilMs, at("heldUntilMs"), readNonNegativeInteger),
        isReady: readBoolean(record.isReady, at("isReady")),
        missedWindows: readNonNegativeInteger(record.missedWindows, at("missedWindows")),
    };
    const isTaken = seat.status !== "empty";
    if ((seat.seatId !== null) !== isTaken || (seat.guestId !== null) !== isTaken) {
        invalid(path, "expected a seat that is either taken or empty.");
    }
    return seat;
}

function readOwed(value: unknown, path: string): SeatCents {
    return Object.fromEntries(
        Object.entries(readObject(value, path)).map(([seatId, cents]) => [
            seatId,
            readNonNegativeInteger(cents, `${path}.${seatId}`),
        ]),
    );
}

/**
 * Restores a saved table. It throws for one whose seats or numbers cannot be right. Bets that no longer fit the
 * game's rules are paid back instead, so that a change to a game cannot keep the service from starting.
 */
export function deserializeSharedBetTable<
    Bets extends ChipBets,
    State extends SharedBetState<Bets>,
    Rules extends RuleSet<Rules>,
>(engine: SharedBetEngine<Bets, State, Rules>, json: string, randomInt: RandomInt): SharedBetTable<State, Rules> {
    const envelope = readObject(JSON.parse(json), "envelope");
    if (envelope.game !== engine.id || envelope.version !== TABLE_VERSION) {
        invalid("envelope", `expected a table of ${engine.id}, version ${TABLE_VERSION}.`);
    }
    const record = readObject(envelope.table, "table");
    const at = (name: string): string => `table.${name}`;
    const seats = readArray(record.seats, at("seats"), readSeat);
    if (seats.length === 0 || seats.some(({ seatIndex }, index) => seatIndex !== index)) {
        invalid(at("seats"), "expected every seat in order.");
    }
    const throwerIndex = readNonNegativeInteger(record.throwerIndex, at("throwerIndex"));
    if (throwerIndex >= seats.length) {
        invalid(at("throwerIndex"), "expected one of the seats.");
    }
    const rules = readRules(engine.ruleList, record.rules);
    const { state, returnedCents } = engine.readState(record.state, rules, randomInt);
    const seatIds = new Set(seats.map(({ seatId }) => seatId));
    if (Object.keys(state.bets).some((seatId) => !seatIds.has(seatId))) {
        invalid(at("state.bets"), "expected bets of players with a seat.");
    }
    return {
        game: engine.id,
        tableId: readString(record.tableId, at("tableId")),
        place: readNullable(record.place, at("place"), readPlace),
        seq: readNonNegativeInteger(record.seq, at("seq")),
        phase: readOneOf(record.phase, PHASES, at("phase")),
        phaseDeadlineMs: readNullable(record.phaseDeadlineMs, at("phaseDeadlineMs"), readNonNegativeInteger),
        emptyCloseTimerId: readNullable(record.emptyCloseTimerId, at("emptyCloseTimerId"), readNonNegativeInteger),
        emptyCloseDeadlineMs: readNullable(
            record.emptyCloseDeadlineMs,
            at("emptyCloseDeadlineMs"),
            readNonNegativeInteger,
        ),
        rules,
        state,
        seats,
        roundNumber: readNonNegativeInteger(record.roundNumber, at("roundNumber")),
        throwerIndex,
        throwerSeatId: readNullable(record.throwerSeatId, at("throwerSeatId"), readString),
        isHoldingDice: readBoolean(record.isHoldingDice, at("isHoldingDice")),
        nextSeatNumber: readNonNegativeInteger(record.nextSeatNumber, at("nextSeatNumber")),
        nextEntryNumber: readNonNegativeInteger(record.nextEntryNumber, at("nextEntryNumber")),
        owedCents: addCents(readOwed(record.owedCents, at("owedCents")), returnedCents),
    };
}

function addCents(one: SeatCents, other: SeatCents): SeatCents {
    const sum = { ...one };
    for (const [seatId, cents] of Object.entries(other).filter(([, amount]) => amount > 0)) {
        sum[seatId] = (sum[seatId] ?? 0) + cents;
    }
    return sum;
}

/** Holds every seat after a restart. The service dropped the players, so each of them gets the full time to return. */
export function prepareSharedBetTableForReconnect(table: SharedBetTable, nowMs: number): void {
    const graceEndsMs = nowMs + DISCONNECT_GRACE_MS;
    for (const seat of takenSeats(table)) {
        seat.connectionId = null;
        if (seat.status === "occupied") {
            seat.status = "disconnected";
        }
        if (seat.status !== "leaving") {
            seat.heldUntilMs = Math.max(seat.heldUntilMs ?? 0, graceEndsMs);
        }
    }
    if (table.phaseDeadlineMs !== null) {
        table.phaseDeadlineMs = Math.max(table.phaseDeadlineMs, graceEndsMs);
    }
}
