import { chipsToCents } from "../core/Money";
import { expireRoundPhase, onSeatLeaving, startRoundDeal } from "./TableRoundFlow";
import {
    MutationEffects,
    SeatRequest,
    SeatedSeat,
    TableMutationError,
    TableMutationOk,
    countSeatedSeats,
    createEffects,
    emit,
    emitPhaseChanged,
    emitSeatUpdated,
    enterEmpty,
    enterIdle,
    fail,
    finishOk,
    findSeatedSeat,
    openBettingWindow,
    releaseSeat,
    seatedSeats,
    validateSeatRequest,
} from "./TableShared";
import {
    InternalSeat,
    TableMutationResult,
    TableRecord,
    buildLedgerEntryId,
    nextDecisionId,
    nextSeatId,
} from "./TableTypes";
import { seatHasLiveWager } from "./TableViewBuilder";

export type { SeatRequest, TableMutationError, TableMutationOk } from "./TableShared";
export { computeNextDeadlineMs, countSeatedSeats } from "./TableShared";

/** Result of seating a guest: which seat they hold and which old connection, if any, to close. */
export type SeatGuestResult =
    | (TableMutationOk & {
          seatIndex: number;
          seatId: string;
          isReconnect: boolean;
          replacedConnectionId: string | null;
      })
    | TableMutationError;

/** A betting decision for the current window. */
export interface BetDecisionRequest extends SeatRequest {
    roundId: string;
    decisionId: string;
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
        startRoundDeal(table, effects, nowMs);
    } else if (countSeatedSeats(table) === 0) {
        enterEmpty(table, effects, nowMs);
    } else if (table.seats.some((seat) => seat.status === "occupied")) {
        openBettingWindow(table, effects, nowMs);
    } else {
        enterIdle(table, effects, nowMs);
    }
}

/**
 * Closes betting once every connected player has bet or passed. With no connected player left
 * to decide, a bet already placed by a disconnected or leaving seat is dealt without waiting.
 */
function maybeCloseBettingEarly(table: TableRecord, effects: MutationEffects, nowMs: number): void {
    if (table.phase !== "Betting") {
        return;
    }
    const seated = seatedSeats(table);
    const decidingSeats = seated.filter((seat) => seat.status === "occupied" && !seat.isSittingOut);
    const everyoneDecided = decidingSeats.every((seat) => seat.betChips > 0 || seat.passedThisRound);
    const hasBet = seated.some((seat) => seat.betChips > 0);
    if (everyoneDecided && (decidingSeats.length > 0 || hasBet)) {
        closeBetting(table, effects, nowMs, "allDecided");
    }
}

function markSeatLeaving(table: TableRecord, effects: MutationEffects, nowMs: number, seat: SeatedSeat): void {
    seat.status = "leaving";
    emitSeatUpdated(table, effects, nowMs, seat);
    onSeatLeaving(table, effects, nowMs, seat);
}

function afterSeatRemoved(table: TableRecord, effects: MutationEffects, nowMs: number): void {
    if (countSeatedSeats(table) === 0 && table.phase !== "Empty") {
        enterEmpty(table, effects, nowMs);
    } else if (table.phase === "Betting") {
        maybeCloseBettingEarly(table, effects, nowMs);
    }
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

/**
 * Gives a player whose connection drops during their own turn time to come back, once a turn, so that nobody can
 * hold up the table by dropping again and again.
 */
function grantTurnGrace(table: TableRecord, effects: MutationEffects, nowMs: number, seat: SeatedSeat): void {
    const isActing = table.phase === "PlayerTurns" && table.actingSeatIndex === seat.seatIndex;
    if (!isActing || table.phaseDeadlineMs === null || seat.turnGraceRoundId === table.roundId) {
        return;
    }
    seat.turnGraceRoundId = table.roundId;
    table.phaseDeadlineMs = Math.max(table.phaseDeadlineMs, nowMs + table.config.disconnectGraceMs);
    emitPhaseChanged(table, effects, nowMs);
}

/** Seats a guest at their existing seat or the lowest vacant seat; may open a betting window. */
export function seatGuest(table: TableRecord, guestId: string, connectionId: string, nowMs: number): SeatGuestResult {
    const effects = createEffects();
    const existing = findSeatedSeat(table, guestId);
    if (existing !== null) {
        const isNewConnection = existing.connectionId !== connectionId;
        const replacedConnectionId = isNewConnection ? existing.connectionId : null;
        const seatIndex = existing.seatIndex;
        const seatId = existing.seatId;
        existing.connectionId = connectionId;
        if (existing.status === "reserved") {
            existing.cashierUntilMs = null;
            if (table.phase === "Betting") {
                existing.isSittingOut = false;
                existing.betDecisionId = nextDecisionId(table);
            }
        }
        existing.status = "occupied";
        existing.disconnectedAtMs = null;
        emitSeatUpdated(table, effects, nowMs, existing);
        if (isNewConnection) {
            // A phone that loses its signal closes no socket, so its return can be the first sign that it was gone.
            grantTurnGrace(table, effects, nowMs, existing);
        }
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
    balanceCents: number,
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
    const betCents = chipsToCents(request.betChips);
    if (balanceCents < betCents) {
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
        deltaCents: -betCents,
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

const CASHIER_HOLD_MS = 60_000;

/** A visit keeps the seat across betting windows, without making other players wait for a bet. */
export function visitCashier(table: TableRecord, request: SeatRequest, nowMs: number): TableMutationResult {
    const validation = validateSeatRequest(table, request);
    if (!validation.ok) return validation;
    const { seat } = validation;
    if (seat.status !== "occupied" || seatHasLiveWager(table, seat)) {
        return fail("ILLEGAL_ACTION", "Visit the Cashier between bets.");
    }
    const effects = createEffects();
    seat.status = "reserved";
    seat.cashierUntilMs = nowMs + CASHIER_HOLD_MS;
    seat.isSittingOut = true;
    seat.missedBetWindows = 0;
    seat.betDecisionId = null;
    emitSeatUpdated(table, effects, nowMs, seat);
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
        markSeatLeaving(table, effects, nowMs, seat);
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
    if (seat.status === "leaving" || seat.status === "reserved") {
        seat.connectionId = null;
        return finishOk(table, effects);
    }
    seat.status = "disconnected";
    seat.disconnectedAtMs = nowMs;
    seat.connectionId = null;
    emitSeatUpdated(table, effects, nowMs, seat);
    grantTurnGrace(table, effects, nowMs, seat);
    maybeCloseBettingEarly(table, effects, nowMs);
    return finishOk(table, effects);
}

/** Advances disconnect grace, phase deadlines and the empty-table close timer for the given time. */
export function advanceTimers(table: TableRecord, nowMs: number): TableMutationResult {
    const effects = createEffects();

    let releasedAnySeat = false;
    for (let seatIndex = 0; seatIndex < table.seats.length; seatIndex += 1) {
        const seat = table.seats[seatIndex];
        if (seat.status === "reserved" && seat.cashierUntilMs !== null && seat.cashierUntilMs <= nowMs) {
            releaseSeat(table, effects, nowMs, seat);
            releasedAnySeat = true;
            continue;
        }
        if (
            seat.seatId !== null &&
            seat.status === "disconnected" &&
            seat.disconnectedAtMs !== null &&
            seat.disconnectedAtMs + table.config.disconnectGraceMs <= nowMs
        ) {
            if (seatHasLiveWager(table, seat)) {
                markSeatLeaving(table, effects, nowMs, seat as SeatedSeat);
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
        if (table.phase === "Betting") {
            closeBetting(table, effects, nowMs, "deadline");
        } else {
            expireRoundPhase(table, effects, nowMs);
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

/** True when at least one seat is vacant. */
export function hasFreeSeat(table: TableRecord): boolean {
    return table.seats.some((seat) => seat.seatId === null);
}
