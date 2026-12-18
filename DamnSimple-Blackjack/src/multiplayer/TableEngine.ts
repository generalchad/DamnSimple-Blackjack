import { chipsToHalfChips } from "./Chips";
import { SeatActionErrorCode, TableEvent } from "./Protocol";
import { buildPublicSeatView, seatHasLiveWager } from "./TableViewBuilder";
import {
    InternalSeat,
    LedgerDelta,
    TableMutationResult,
    TableRecord,
    buildLedgerEntryId,
    createEmptySeat,
    nextDecisionId,
    nextRoundId,
    nextSeatId,
} from "./TableTypes";

/** A successful table mutation. */
export type TableMutationOk = Extract<TableMutationResult, { ok: true }>;
/** A rejected table mutation; the table is unchanged. */
export type TableMutationError = Extract<TableMutationResult, { ok: false }>;

/** Result of seating a guest: which seat they hold and which old connection, if any, to close. */
export type SeatGuestResult =
    | (TableMutationOk & {
          seatIndex: number;
          seatId: string;
          isReconnect: boolean;
          replacedConnectionId: string | null;
      })
    | TableMutationError;

/** Identifies the seat a guest acts for. */
export interface SeatRequest {
    guestId: string;
    seatId: string;
}

/** A betting decision for the current window. */
export interface BetDecisionRequest extends SeatRequest {
    roundId: string;
    decisionId: string;
}

interface MutationEffects {
    events: TableEvent[];
    ledgerDeltas: LedgerDelta[];
    shouldCloseTable: boolean;
}

type TableEventBody = TableEvent extends infer E
    ? E extends TableEvent
        ? Omit<E, "seq" | "tableId" | "serverNowMs">
        : never
    : never;

type SeatedSeat = InternalSeat & { seatId: string };

function createEffects(): MutationEffects {
    return { events: [], ledgerDeltas: [], shouldCloseTable: false };
}

function fail(code: SeatActionErrorCode, message: string): TableMutationError {
    return { ok: false, code, message };
}

function findSeatedSeat(table: TableRecord, guestId: string): SeatedSeat | null {
    const seat = table.seats.find(
        (candidate): candidate is SeatedSeat => candidate.seatId !== null && candidate.guestId === guestId,
    );
    return seat ?? null;
}

function seatedSeats(table: TableRecord): SeatedSeat[] {
    return table.seats.filter((seat): seat is SeatedSeat => seat.seatId !== null);
}

function emit(table: TableRecord, effects: MutationEffects, nowMs: number, body: TableEventBody): void {
    table.seq += 1;
    effects.events.push({
        ...body,
        seq: table.seq,
        tableId: table.tableId,
        serverNowMs: nowMs,
    } as TableEvent);
}

function emitPhaseChanged(table: TableRecord, effects: MutationEffects, nowMs: number): void {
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

function emitSeatUpdated(table: TableRecord, effects: MutationEffects, nowMs: number, seat: InternalSeat): void {
    emit(table, effects, nowMs, { type: "seat_updated", seat: buildPublicSeatView(table, seat) });
}

function finishOk(table: TableRecord, effects: MutationEffects): TableMutationOk {
    return {
        ok: true,
        events: effects.events,
        ledgerDeltas: effects.ledgerDeltas,
        nextDeadlineMs: computeNextDeadlineMs(table),
        ...(effects.shouldCloseTable ? { shouldCloseTable: true } : {}),
    };
}

function releaseSeat(table: TableRecord, effects: MutationEffects, nowMs: number, seat: InternalSeat): void {
    seat.status = "empty";
    emitSeatUpdated(table, effects, nowMs, seat);
    table.seats[seat.seatIndex] = createEmptySeat(seat.seatIndex);
}

function clearDealerAndActing(table: TableRecord): void {
    table.dealerCards = [];
    table.dealerHoleCardId = null;
    table.actingSeatIndex = null;
    table.actingHandId = null;
}

function enterEmpty(table: TableRecord, effects: MutationEffects, nowMs: number): void {
    table.phase = "Empty";
    table.roundId = null;
    table.phaseDeadlineMs = null;
    clearDealerAndActing(table);
    table.emptyCloseDeadlineMs = nowMs + table.config.emptyTableCloseMs;
    emitPhaseChanged(table, effects, nowMs);
    table.emptyCloseTimerId = table.seq;
}

function enterIdle(table: TableRecord, effects: MutationEffects, nowMs: number): void {
    table.phase = "Idle";
    table.roundId = null;
    table.phaseDeadlineMs = null;
    clearDealerAndActing(table);
    emitPhaseChanged(table, effects, nowMs);
}

function resetSeatForBetting(table: TableRecord, seat: SeatedSeat): void {
    seat.isSittingOut = false;
    seat.betChips = 0;
    seat.passedThisRound = false;
    seat.hands = [];
    seat.insuranceHalfChips = 0;
    seat.insuranceDecision = "ineligible";
    seat.insurancePayoutHalfChips = null;
    seat.betDecisionId = nextDecisionId(table);
}

function openBettingWindow(table: TableRecord, effects: MutationEffects, nowMs: number): void {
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

function beginDealing(table: TableRecord, effects: MutationEffects, nowMs: number): void {
    // TODO(round-flow): deal the opening cards here once the round flow exists.
    for (const seat of seatedSeats(table)) {
        if (seat.betChips === 0) {
            seat.isSittingOut = true;
        }
    }
    table.phase = "Dealing";
    table.phaseDeadlineMs = null;
    emitPhaseChanged(table, effects, nowMs);
}

function closeBetting(
    table: TableRecord,
    effects: MutationEffects,
    nowMs: number,
    reason: "allDecided" | "deadline",
): void {
    if (reason === "deadline") {
        for (const seat of seatedSeats(table)) {
            if (seat.betChips === 0 && !seat.passedThisRound && !seat.isSittingOut) {
                seat.missedBetWindows += 1;
            }
        }
    }

    for (const seat of table.seats) {
        seat.betDecisionId = null;
    }

    if (reason === "deadline") {
        for (const seat of seatedSeats(table)) {
            if (seat.missedBetWindows >= table.config.idleMissedWindowsLimit && seat.betChips === 0) {
                releaseSeat(table, effects, nowMs, seat);
            }
        }
    }

    if (table.seats.some((seat) => seat.betChips > 0)) {
        beginDealing(table, effects, nowMs);
    } else if (countSeatedSeats(table) === 0) {
        enterEmpty(table, effects, nowMs);
    } else if (table.seats.some((seat) => seat.status === "occupied")) {
        openBettingWindow(table, effects, nowMs);
    } else {
        enterIdle(table, effects, nowMs);
    }
}

function maybeCloseBettingEarly(table: TableRecord, effects: MutationEffects, nowMs: number): void {
    if (table.phase !== "Betting") {
        return;
    }
    const decidingSeats = seatedSeats(table).filter((seat) => seat.status === "occupied" && !seat.isSittingOut);
    if (decidingSeats.length > 0 && decidingSeats.every((seat) => seat.betChips > 0 || seat.passedThisRound)) {
        closeBetting(table, effects, nowMs, "allDecided");
    }
}

function afterSeatRemoved(table: TableRecord, effects: MutationEffects, nowMs: number): void {
    if (countSeatedSeats(table) === 0 && table.phase !== "Empty") {
        enterEmpty(table, effects, nowMs);
    } else if (table.phase === "Betting") {
        maybeCloseBettingEarly(table, effects, nowMs);
    }
}

function validateSeatRequest(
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

function validateBetDecision(
    table: TableRecord,
    request: BetDecisionRequest,
): { ok: true; seat: SeatedSeat } | TableMutationError {
    if (table.phase !== "Betting") {
        return fail("WRONG_PHASE", "Betting is not open right now.");
    }
    const seatResult = validateSeatRequest(table, request);
    if (!seatResult.ok) {
        return seatResult;
    }
    const seat = seatResult.seat;
    if (request.roundId !== table.roundId) {
        return fail("STALE_ROUND", "That round is no longer accepting bets.");
    }
    if (seat.status !== "occupied" || seat.isSittingOut) {
        return fail("ILLEGAL_ACTION", "You cannot bet right now.");
    }
    if (request.decisionId !== seat.betDecisionId) {
        return fail("STALE_DECISION", "That betting decision is no longer valid.");
    }
    if (seat.betChips > 0 || seat.passedThisRound) {
        return fail("ILLEGAL_ACTION", "You have already decided for this round.");
    }
    return { ok: true, seat };
}

/** Seats a guest at their existing seat or the lowest vacant seat; may open a betting window. */
export function seatGuest(table: TableRecord, guestId: string, connectionId: string, nowMs: number): SeatGuestResult {
    const effects = createEffects();
    const existing = findSeatedSeat(table, guestId);
    if (existing !== null) {
        const replacedConnectionId =
            existing.connectionId !== null && existing.connectionId !== connectionId ? existing.connectionId : null;
        const seatIndex = existing.seatIndex;
        const seatId = existing.seatId;
        existing.connectionId = connectionId;
        existing.status = "occupied";
        existing.disconnectedAtMs = null;
        emitSeatUpdated(table, effects, nowMs, existing);
        if (table.phase === "Empty" || table.phase === "Idle") {
            openBettingWindow(table, effects, nowMs);
        }
        return {
            ...finishOk(table, effects),
            seatIndex,
            seatId,
            isReconnect: true,
            replacedConnectionId,
        };
    }

    const seatIndex = table.seats.findIndex((seat) => seat.seatId === null);
    if (seatIndex === -1) {
        return fail("TABLE_BUSY", "This table has no free seat.");
    }
    const seat = table.seats[seatIndex];
    const seatId = nextSeatId(table);
    seat.seatId = seatId;
    seat.guestId = guestId;
    seat.connectionId = connectionId;
    seat.status = "occupied";
    seat.disconnectedAtMs = null;
    seat.missedBetWindows = 0;
    seat.lastBetChips = 0;
    seat.betChips = 0;
    seat.passedThisRound = false;
    seat.hands = [];

    if (table.phase === "Empty" || table.phase === "Idle") {
        emitSeatUpdated(table, effects, nowMs, seat);
        openBettingWindow(table, effects, nowMs);
    } else if (table.phase === "Betting") {
        seat.isSittingOut = false;
        seat.betDecisionId = nextDecisionId(table);
        emitSeatUpdated(table, effects, nowMs, seat);
    } else {
        seat.isSittingOut = true;
        seat.betDecisionId = null;
        emitSeatUpdated(table, effects, nowMs, seat);
    }

    return {
        ...finishOk(table, effects),
        seatIndex,
        seatId,
        isReconnect: false,
        replacedConnectionId: null,
    };
}

/** Places a whole-chip bet in the current betting window and may close it early. */
export function placeBet(
    table: TableRecord,
    request: BetDecisionRequest & { betChips: number },
    balanceHalfChips: number,
    nowMs: number,
): TableMutationResult {
    const validation = validateBetDecision(table, request);
    if (!validation.ok) {
        return validation;
    }
    const seat = validation.seat;
    if (!Number.isSafeInteger(request.betChips)) {
        return fail("INVALID_MESSAGE", "The bet must be a whole number of chips.");
    }
    if (request.betChips < table.config.minBetChips) {
        return fail("BET_BELOW_MINIMUM", "That bet is below the table minimum.");
    }
    const betHalfChips = chipsToHalfChips(request.betChips);
    if (balanceHalfChips < betHalfChips) {
        return fail("INSUFFICIENT_FUNDS", "You do not have enough chips for that bet.");
    }

    const effects = createEffects();
    seat.betChips = request.betChips;
    seat.lastBetChips = request.betChips;
    seat.missedBetWindows = 0;
    effects.ledgerDeltas.push({
        entryId: buildLedgerEntryId({
            tableId: table.tableId,
            roundId: request.roundId,
            seatId: seat.seatId,
            handId: null,
            kind: "bet",
        }),
        guestId: request.guestId,
        roundId: request.roundId,
        handId: null,
        kind: "bet",
        deltaHalfChips: -betHalfChips,
    });
    emit(table, effects, nowMs, {
        type: "bet_placed",
        seatIndex: seat.seatIndex,
        seatId: seat.seatId,
        betChips: request.betChips,
    });
    maybeCloseBettingEarly(table, effects, nowMs);
    return finishOk(table, effects);
}

/** Passes on the current betting window; passing counts as participation and may close it early. */
export function passBet(table: TableRecord, request: BetDecisionRequest, nowMs: number): TableMutationResult {
    const validation = validateBetDecision(table, request);
    if (!validation.ok) {
        return validation;
    }
    const seat = validation.seat;
    const effects = createEffects();
    seat.passedThisRound = true;
    seat.missedBetWindows = 0;
    emit(table, effects, nowMs, {
        type: "seat_passed",
        seatIndex: seat.seatIndex,
        seatId: seat.seatId,
    });
    maybeCloseBettingEarly(table, effects, nowMs);
    return finishOk(table, effects);
}

/** Leaves the table now without a live wager, or after settlement with one. */
export function requestLeave(table: TableRecord, request: SeatRequest, nowMs: number): TableMutationResult {
    const validation = validateSeatRequest(table, request);
    if (!validation.ok) {
        return validation;
    }
    const seat = validation.seat;
    const effects = createEffects();
    if (seat.status === "leaving") {
        return finishOk(table, effects);
    }
    if (seatHasLiveWager(table, seat)) {
        seat.status = "leaving";
        emitSeatUpdated(table, effects, nowMs, seat);
        return finishOk(table, effects);
    }
    releaseSeat(table, effects, nowMs, seat);
    afterSeatRemoved(table, effects, nowMs);
    return finishOk(table, effects);
}

/** Marks a seated guest disconnected; a stale connection id is ignored. */
export function markDisconnected(
    table: TableRecord,
    guestId: string,
    connectionId: string,
    nowMs: number,
): TableMutationResult {
    const seat = findSeatedSeat(table, guestId);
    if (seat === null) {
        return fail("NOT_SEATED", "You are not seated at this table.");
    }
    if (seat.connectionId !== connectionId) {
        return finishOk(table, createEffects());
    }
    const effects = createEffects();
    if (seat.status === "leaving") {
        seat.connectionId = null;
        return finishOk(table, effects);
    }
    seat.status = "disconnected";
    seat.disconnectedAtMs = nowMs;
    seat.connectionId = null;
    emitSeatUpdated(table, effects, nowMs, seat);
    if (table.phase === "Betting") {
        maybeCloseBettingEarly(table, effects, nowMs);
    }
    return finishOk(table, effects);
}

/** Advances disconnect grace, phase deadlines and the empty-table close timer for the given time. */
export function advanceTimers(table: TableRecord, nowMs: number): TableMutationResult {
    const effects = createEffects();

    let releasedAnySeat = false;
    for (let seatIndex = 0; seatIndex < table.seats.length; seatIndex += 1) {
        const seat = table.seats[seatIndex];
        if (
            seat.status === "disconnected" &&
            seat.disconnectedAtMs !== null &&
            seat.disconnectedAtMs + table.config.disconnectGraceMs <= nowMs
        ) {
            if (seatHasLiveWager(table, seat)) {
                seat.status = "leaving";
                emitSeatUpdated(table, effects, nowMs, seat);
            } else {
                releaseSeat(table, effects, nowMs, seat);
                releasedAnySeat = true;
            }
        }
    }
    if (releasedAnySeat) {
        afterSeatRemoved(table, effects, nowMs);
    }

    if (table.phaseDeadlineMs !== null && table.phaseDeadlineMs <= nowMs) {
        switch (table.phase) {
            case "Betting":
                closeBetting(table, effects, nowMs, "deadline");
                break;
            default:
                break;
        }
    }

    if (
        table.phase === "Empty" &&
        table.emptyCloseDeadlineMs !== null &&
        table.emptyCloseDeadlineMs <= nowMs &&
        countSeatedSeats(table) === 0 &&
        table.emptyCloseTimerId !== null
    ) {
        table.emptyCloseDeadlineMs = null;
        effects.shouldCloseTable = true;
    }

    return finishOk(table, effects);
}

/** The seat a guest holds at this table, or null. */
export function findSeatByGuest(table: TableRecord, guestId: string): InternalSeat | null {
    return findSeatedSeat(table, guestId);
}

/** Number of seats with a seat id (occupied, disconnected, reserved or leaving). */
export function countSeatedSeats(table: TableRecord): number {
    return seatedSeats(table).length;
}

/** True when at least one seat is vacant. */
export function hasFreeSeat(table: TableRecord): boolean {
    return table.seats.some((seat) => seat.seatId === null);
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
        if (seat.seatId !== null && seat.status === "disconnected" && seat.disconnectedAtMs !== null) {
            deadlines.push(seat.disconnectedAtMs + table.config.disconnectGraceMs);
        }
    }
    if (deadlines.length === 0) {
        return null;
    }
    return deadlines.reduce((earliest, deadline) => Math.min(earliest, deadline));
}
