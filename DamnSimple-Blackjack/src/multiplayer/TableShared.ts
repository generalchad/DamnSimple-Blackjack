// src/multiplayer/TableShared.ts
import { SeatActionErrorCode, TableEvent } from "./Protocol";
import { buildPublicSeatView } from "./TableViewBuilder";
import {
    InternalSeat,
    LedgerDelta,
    TableMutationResult,
    TableRecord,
    createEmptySeat,
    nextDecisionId,
    nextRoundId,
} from "./TableTypes";

/** A successful table mutation. */
export type TableMutationOk = Extract<TableMutationResult, { ok: true }>;
/** A rejected table mutation; the table is unchanged. */
export type TableMutationError = Extract<TableMutationResult, { ok: false }>;

/** Identifies the seat a guest acts for. */
export interface SeatRequest {
    guestId: string;
    seatId: string;
}

/** Events, ledger deltas and a close flag collected while one mutation runs. */
export interface MutationEffects {
    events: TableEvent[];
    ledgerDeltas: LedgerDelta[];
    shouldCloseTable: boolean;
}

type TableEventBody = TableEvent extends infer E
    ? E extends TableEvent
        ? Omit<E, "seq" | "tableId" | "serverNowMs">
        : never
    : never;

export type SeatedSeat = InternalSeat & { seatId: string };

export function createEffects(): MutationEffects {
    return { events: [], ledgerDeltas: [], shouldCloseTable: false };
}

export function fail(code: SeatActionErrorCode, message: string): TableMutationError {
    return { ok: false, code, message };
}

export function findSeatedSeat(table: TableRecord, guestId: string): SeatedSeat | null {
    const seat = table.seats.find(
        (candidate): candidate is SeatedSeat => candidate.seatId !== null && candidate.guestId === guestId,
    );
    return seat ?? null;
}

export function seatedSeats(table: TableRecord): SeatedSeat[] {
    return table.seats.filter((seat): seat is SeatedSeat => seat.seatId !== null);
}

/** Number of seats with a seat id (occupied, disconnected, reserved or leaving). */
export function countSeatedSeats(table: TableRecord): number {
    return seatedSeats(table).length;
}

/** Appends an event, numbering it with the table's next sequence number. */
export function emit(table: TableRecord, effects: MutationEffects, nowMs: number, body: TableEventBody): void {
    table.seq += 1;
    effects.events.push({
        ...body,
        seq: table.seq,
        tableId: table.tableId,
        serverNowMs: nowMs,
    } as TableEvent);
}

export function emitPhaseChanged(table: TableRecord, effects: MutationEffects, nowMs: number): void {
    emit(table, effects, nowMs, {
        type: "phase_changed",
        phase: table.phase,
        roundId: table.roundId ?? "",
        roundNumber: table.roundNumber,
        phaseDeadlineMs: table.phaseDeadlineMs,
        actingSeatIndex: table.actingSeatIndex,
        actingHandId: table.actingHandId,
    });
}

export function emitSeatUpdated(table: TableRecord, effects: MutationEffects, nowMs: number, seat: InternalSeat): void {
    emit(table, effects, nowMs, { type: "seat_updated", seat: buildPublicSeatView(table, seat) });
}

/**
 * The earliest pending deadline: the phase deadline, the empty-table close deadline, or a
 * disconnected seat's grace end (`disconnectedAtMs + config.disconnectGraceMs`). Null when none.
 */
export function computeNextDeadlineMs(table: TableRecord): number | null {
    const deadlines: number[] = [];
    if (table.phaseDeadlineMs !== null) {
        deadlines.push(table.phaseDeadlineMs);
    }
    if (table.emptyCloseDeadlineMs !== null) {
        deadlines.push(table.emptyCloseDeadlineMs);
    }
    for (const seat of table.seats) {
        if (seat.status === "reserved" && seat.cashierUntilMs !== null) {
            deadlines.push(seat.cashierUntilMs);
        }
        if (seat.seatId !== null && seat.status === "disconnected" && seat.disconnectedAtMs !== null) {
            deadlines.push(seat.disconnectedAtMs + table.config.disconnectGraceMs);
        }
    }
    if (deadlines.length === 0) {
        return null;
    }
    return deadlines.reduce((earliest, deadline) => Math.min(earliest, deadline));
}

export function finishOk(table: TableRecord, effects: MutationEffects): TableMutationOk {
    return {
        ok: true,
        events: effects.events,
        ledgerDeltas: effects.ledgerDeltas,
        nextDeadlineMs: computeNextDeadlineMs(table),
        ...(effects.shouldCloseTable ? { shouldCloseTable: true } : {}),
    };
}

export function releaseSeat(table: TableRecord, effects: MutationEffects, nowMs: number, seat: InternalSeat): void {
    seat.status = "empty";
    emitSeatUpdated(table, effects, nowMs, seat);
    table.seats[seat.seatIndex] = createEmptySeat(seat.seatIndex);
}

export function clearDealerAndActing(table: TableRecord): void {
    table.dealerCards = [];
    table.dealerHoleCardId = null;
    table.actingSeatIndex = null;
    table.actingHandId = null;
}

export function enterEmpty(table: TableRecord, effects: MutationEffects, nowMs: number): void {
    table.phase = "Empty";
    table.roundId = null;
    table.phaseDeadlineMs = null;
    clearDealerAndActing(table);
    table.emptyCloseDeadlineMs = nowMs + table.config.emptyTableCloseMs;
    emitPhaseChanged(table, effects, nowMs);
    table.emptyCloseTimerId = table.seq;
}

export function enterIdle(table: TableRecord, effects: MutationEffects, nowMs: number): void {
    table.phase = "Idle";
    table.roundId = null;
    table.phaseDeadlineMs = null;
    clearDealerAndActing(table);
    emitPhaseChanged(table, effects, nowMs);
}

function resetSeatForBetting(table: TableRecord, seat: SeatedSeat): void {
    seat.isSittingOut = seat.status === "reserved";
    seat.betChips = 0;
    seat.passedThisRound = false;
    seat.hands = [];
    seat.insuranceCents = 0;
    seat.insuranceDecision = "ineligible";
    seat.insurancePayoutCents = null;
    seat.betDecisionId = seat.isSittingOut ? null : nextDecisionId(table);
}

/** Opens a new betting window, releasing leaving seats first; enters Empty when nobody is seated. */
export function openBettingWindow(table: TableRecord, effects: MutationEffects, nowMs: number): void {
    for (const seat of seatedSeats(table).filter((candidate) => candidate.status === "leaving")) {
        releaseSeat(table, effects, nowMs, seat);
    }
    if (countSeatedSeats(table) === 0) {
        enterEmpty(table, effects, nowMs);
        return;
    }

    table.emptyCloseTimerId = null;
    table.emptyCloseDeadlineMs = null;
    table.roundId = nextRoundId(table);
    table.roundNumber += 1;
    table.phase = "Betting";
    table.phaseDeadlineMs = nowMs + table.config.bettingWindowMs;
    clearDealerAndActing(table);

    const seats = seatedSeats(table);
    for (const seat of seats) {
        resetSeatForBetting(table, seat);
    }
    emitPhaseChanged(table, effects, nowMs);
    for (const seat of seats) {
        emitSeatUpdated(table, effects, nowMs, seat);
    }
}

/** Checks that the guest holds the named seat. */
export function validateSeatRequest(
    table: TableRecord,
    request: SeatRequest,
): { ok: true; seat: SeatedSeat } | TableMutationError {
    const seat = findSeatedSeat(table, request.guestId);
    if (seat === null) {
        return fail("NOT_SEATED", "You are not seated at this table.");
    }
    if (seat.seatId !== request.seatId) {
        return fail("NOT_SEAT_OWNER", "That seat does not belong to you.");
    }
    return { ok: true, seat };
}
