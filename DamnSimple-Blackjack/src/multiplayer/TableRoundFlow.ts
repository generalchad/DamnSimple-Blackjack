// src/multiplayer/TableRoundFlow.ts
import { Rank } from "../game/Card";
import { GameResult } from "../game/GameState";
import { DealerRules } from "../game/rules/DealerRules";
import { HandEvaluator } from "../game/rules/HandEvaluator";
import { evaluateHandOutcome } from "../game/rules/HandOutcome";
import { isInsuranceEligible } from "../game/rules/InsuranceRules";
import { SplitRules } from "../game/rules/SplitRules";
import {
    calculateHandPayoutHalfChips,
    calculateInsuranceHalfChips,
    calculateInsurancePayoutHalfChips,
    chipsToHalfChips,
} from "./Chips";
import { toRuleCards } from "./RuleCards";
import {
    MutationEffects,
    SeatRequest,
    SeatedSeat,
    TableMutationError,
    createEffects,
    emit,
    emitPhaseChanged,
    emitSeatUpdated,
    enterEmpty,
    enterIdle,
    fail,
    finishOk,
    openBettingWindow,
    releaseSeat,
    seatedSeats,
    validateSeatRequest,
    countSeatedSeats,
} from "./TableShared";
import {
    TableMutationResult,
    InternalCard,
    InternalHand,
    TableRecord,
    buildLedgerEntryId,
    nextCardId,
    nextHandId,
} from "./TableTypes";
import { buildPublicDealerView, buildPublicHandView, buildPublicSeatView, toPublicCard } from "./TableViewBuilder";

const OPENING_CARDS_PER_BETTOR = 2;
const DEALER_OPENING_CARDS = 2;
const MAX_SAFE_FUNDS = Number.MAX_SAFE_INTEGER;
const BLACKJACK_SCORE = 21;

/** A request that names one hand of the acting seat. */
export interface TurnRequest extends SeatRequest {
    roundId: string;
    handId: string;
}

/** A shared-insurance decision for the seat's first hand. */
export type InsuranceRequest = TurnRequest;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function scoreOf(hand: InternalHand): { score: number; isSoft: boolean } {
    return HandEvaluator.calculateScore(toRuleCards(hand.cards));
}

function cardsInPlay(table: TableRecord): { suit: InternalCard["suit"]; rank: InternalCard["rank"] }[] {
    const all = [...table.dealerCards, ...table.seats.flatMap((seat) => seat.hands.flatMap((hand) => hand.cards))];
    return all.map((card) => ({ suit: card.suit, rank: card.rank }));
}

function createHand(table: TableRecord, betChips: number, isSplitHand: boolean, isSplitAces: boolean): InternalHand {
    return {
        handId: nextHandId(table),
        cards: [],
        betChips,
        result: GameResult.InProgress,
        isResolved: false,
        isBlackjack: false,
        isSplitAces,
        isSplitHand,
        isDoubled: false,
        payoutHalfChips: null,
    };
}

function drawCard(table: TableRecord, faceUp: boolean): InternalCard {
    const drawn = table.shoe.draw(cardsInPlay(table));
    return { id: nextCardId(table), suit: drawn.suit, rank: drawn.rank, faceUp };
}

function dealToHand(
    table: TableRecord,
    effects: MutationEffects,
    nowMs: number,
    seat: SeatedSeat,
    hand: InternalHand,
): void {
    const card = drawCard(table, true);
    hand.cards.push(card);
    emit(table, effects, nowMs, {
        type: "card_dealt",
        seatIndex: seat.seatIndex,
        handId: hand.handId,
        card: toPublicCard(card),
    });
}

function dealToDealer(table: TableRecord, effects: MutationEffects, nowMs: number, faceUp: boolean): void {
    const card = drawCard(table, faceUp);
    table.dealerCards.push(card);
    if (!faceUp && table.dealerHoleCardId === null) {
        table.dealerHoleCardId = card.id;
    }
    emit(table, effects, nowMs, { type: "card_dealt", seatIndex: null, handId: null, card: toPublicCard(card) });
}

function emitHandUpdated(
    table: TableRecord,
    effects: MutationEffects,
    nowMs: number,
    seat: SeatedSeat,
    hand: InternalHand,
): void {
    emit(table, effects, nowMs, {
        type: "hand_updated",
        seatIndex: seat.seatIndex,
        seatId: seat.seatId,
        hand: buildPublicHandView(hand),
    });
}

/** Resolves a hand that can take no further decision: split Aces, 21 or a bust. */
function resolveIfFinished(hand: InternalHand): boolean {
    const finished =
        SplitRules.shouldAutoStandAfterSplit({ cards: toRuleCards(hand.cards), isSplitAces: hand.isSplitAces }) ||
        scoreOf(hand).score >= BLACKJACK_SCORE;
    if (finished) {
        hand.isResolved = true;
    }
    return hand.isResolved;
}

function seatForfeitsTurns(table: TableRecord, seat: SeatedSeat, nowMs: number): boolean {
    if (seat.status === "leaving") {
        return true;
    }
    return (
        seat.status === "disconnected" &&
        seat.disconnectedAtMs !== null &&
        seat.disconnectedAtMs + table.config.disconnectGraceMs <= nowMs
    );
}

// ---------------------------------------------------------------------------
// Dealing
// ---------------------------------------------------------------------------

/**
 * Locks the bettors, checks shoe capacity and deals the opening cards in seat order: the
 * dealer's hole card, one card per bettor, the dealer's upcard, then each bettor's second card.
 */
export function startRoundDeal(table: TableRecord, effects: MutationEffects, nowMs: number): void {
    const seated = seatedSeats(table);
    const bettors = seated.filter((seat) => seat.betChips > 0);
    for (const seat of seated) {
        if (seat.betChips === 0) {
            seat.isSittingOut = true;
        }
    }

    if (table.shoe.ensureCapacityForRound(bettors.length)) {
        emit(table, effects, nowMs, { type: "shoe_reshuffled", shoeCardsRemaining: table.shoe.getRemainingCount() });
    }

    table.dealerCards = [];
    table.dealerHoleCardId = null;
    for (const seat of bettors) {
        seat.hands = [createHand(table, seat.betChips, false, false)];
    }

    const totalCards = DEALER_OPENING_CARDS + OPENING_CARDS_PER_BETTOR * bettors.length;
    table.phase = "Dealing";
    table.phaseDeadlineMs = nowMs + totalCards * table.config.dealCadenceMs + table.config.dealBufferMs;
    emitPhaseChanged(table, effects, nowMs);

    dealToDealer(table, effects, nowMs, false);
    for (const seat of bettors) {
        dealToHand(table, effects, nowMs, seat, seat.hands[0]);
    }
    dealToDealer(table, effects, nowMs, true);
    for (const seat of bettors) {
        dealToHand(table, effects, nowMs, seat, seat.hands[0]);
    }
}

/**
 * Ends the shared deal interval. Naturals are marked finished but neither revealed nor paid,
 * so a dealer blackjack is never leaked. An Ace upcard opens one shared insurance window.
 */
export function finishDealInterval(table: TableRecord, effects: MutationEffects, nowMs: number): void {
    const dealerCards = toRuleCards(table.dealerCards);
    let anyPending = false;

    for (const seat of seatedSeats(table)) {
        const hand = seat.hands[0];
        if (hand === undefined) {
            continue;
        }
        const handCards = toRuleCards(hand.cards);
        if (HandEvaluator.isBlackjack(handCards)) {
            hand.isBlackjack = true;
            hand.isResolved = true;
        }
        const eligible = isInsuranceEligible({
            playerHandCount: seat.hands.length,
            activeHandIndex: 0,
            activeHandCards: handCards,
            dealerHand: dealerCards,
            offerAlreadyResolved: false,
        });
        if (eligible) {
            const canStillDecide = !seatForfeitsTurns(table, seat, nowMs);
            seat.insuranceDecision = canStillDecide ? "pending" : "declined";
            anyPending = anyPending || canStillDecide;
        }
        emitSeatUpdated(table, effects, nowMs, seat);
    }

    if (anyPending) {
        table.phase = "Insurance";
        table.phaseDeadlineMs = nowMs + table.config.insuranceWindowMs;
        emitPhaseChanged(table, effects, nowMs);
        return;
    }
    advanceToNextTurnOrDealer(table, effects, nowMs);
}

// ---------------------------------------------------------------------------
// Insurance
// ---------------------------------------------------------------------------

function declineSeatInsurance(table: TableRecord, effects: MutationEffects, nowMs: number, seat: SeatedSeat): void {
    seat.insuranceDecision = "declined";
    seat.insuranceHalfChips = 0;
    emit(table, effects, nowMs, {
        type: "insurance_decided",
        seatIndex: seat.seatIndex,
        seatId: seat.seatId,
        decision: "declined",
        insuranceHalfChips: 0,
    });
    emitSeatUpdated(table, effects, nowMs, seat);
}

function hasPendingInsurance(table: TableRecord): boolean {
    return seatedSeats(table).some((seat) => seat.insuranceDecision === "pending");
}

/** Closes the insurance window; silence from a pending seat counts as a decline. */
export function closeInsurance(table: TableRecord, effects: MutationEffects, nowMs: number): void {
    for (const seat of seatedSeats(table)) {
        if (seat.insuranceDecision === "pending") {
            declineSeatInsurance(table, effects, nowMs, seat);
        }
    }
    advanceToNextTurnOrDealer(table, effects, nowMs);
}

function validateInsuranceRequest(
    table: TableRecord,
    request: InsuranceRequest,
): { ok: true; seat: SeatedSeat } | TableMutationError {
    if (table.phase !== "Insurance") {
        return fail("WRONG_PHASE", "Insurance is not open right now.");
    }
    const seatResult = validateSeatRequest(table, request);
    if (!seatResult.ok) {
        return seatResult;
    }
    const seat = seatResult.seat;
    if (request.roundId !== table.roundId) {
        return fail("STALE_ROUND", "That round is no longer offering insurance.");
    }
    if (seat.hands[0]?.handId !== request.handId) {
        return fail("UNKNOWN_HAND", "That hand is not yours.");
    }
    if (seat.insuranceDecision === "ineligible") {
        return fail("INSURANCE_NOT_ELIGIBLE", "Insurance is not available for your hand.");
    }
    if (seat.insuranceDecision !== "pending") {
        return fail("ILLEGAL_ACTION", "You have already decided on insurance.");
    }
    return { ok: true, seat };
}

/** Takes insurance for half the seat's bet; closes the window early once everyone has decided. */
export function takeInsurance(
    table: TableRecord,
    request: InsuranceRequest,
    balanceHalfChips: number,
    nowMs: number,
): TableMutationResult {
    const validation = validateInsuranceRequest(table, request);
    if (!validation.ok) {
        return validation;
    }
    const seat = validation.seat;
    const stakeHalfChips = calculateInsuranceHalfChips(seat.betChips, table.config.rules);
    if (balanceHalfChips < stakeHalfChips) {
        return fail("INSUFFICIENT_FUNDS", "You do not have enough chips for insurance.");
    }

    const effects = createEffects();
    seat.insuranceDecision = "taken";
    seat.insuranceHalfChips = stakeHalfChips;
    effects.ledgerDeltas.push({
        entryId: buildLedgerEntryId({
            tableId: table.tableId,
            roundId: request.roundId,
            seatId: seat.seatId,
            handId: null,
            kind: "insurance",
        }),
        guestId: request.guestId,
        roundId: request.roundId,
        handId: null,
        kind: "insurance",
        deltaHalfChips: -stakeHalfChips,
    });
    emit(table, effects, nowMs, {
        type: "insurance_decided",
        seatIndex: seat.seatIndex,
        seatId: seat.seatId,
        decision: "taken",
        insuranceHalfChips: stakeHalfChips,
    });
    emitSeatUpdated(table, effects, nowMs, seat);
    if (!hasPendingInsurance(table)) {
        closeInsurance(table, effects, nowMs);
    }
    return finishOk(table, effects);
}

/** Declines insurance; closes the window early once everyone has decided. */
export function declineInsurance(table: TableRecord, request: InsuranceRequest, nowMs: number): TableMutationResult {
    const validation = validateInsuranceRequest(table, request);
    if (!validation.ok) {
        return validation;
    }
    const effects = createEffects();
    declineSeatInsurance(table, effects, nowMs, validation.seat);
    if (!hasPendingInsurance(table)) {
        closeInsurance(table, effects, nowMs);
    }
    return finishOk(table, effects);
}

// ---------------------------------------------------------------------------
// Turns
// ---------------------------------------------------------------------------

function findNextOpenHand(table: TableRecord): { seat: SeatedSeat; hand: InternalHand } | null {
    for (const seat of seatedSeats(table)) {
        const hand = seat.hands.find((candidate) => !candidate.isResolved);
        if (hand !== undefined) {
            return { seat, hand };
        }
    }
    return null;
}

function setActingHand(
    table: TableRecord,
    effects: MutationEffects,
    nowMs: number,
    seat: SeatedSeat,
    hand: InternalHand,
): void {
    table.phase = "PlayerTurns";
    table.actingSeatIndex = seat.seatIndex;
    table.actingHandId = hand.handId;
    table.phaseDeadlineMs = nowMs + table.config.turnTimeoutMs;
    emitPhaseChanged(table, effects, nowMs);
}

/**
 * Moves to the next unresolved hand in seat then hand order, or to the dealer when none is left.
 * Mandatory draws and automatic stands apply even to a seat that has gone away.
 */
export function advanceToNextTurnOrDealer(table: TableRecord, effects: MutationEffects, nowMs: number): void {
    for (;;) {
        const next = findNextOpenHand(table);
        if (next === null) {
            runDealerAndSettle(table, effects, nowMs);
            return;
        }
        const { seat, hand } = next;
        if (hand.cards.length === 1) {
            dealToHand(table, effects, nowMs, seat, hand);
            if (resolveIfFinished(hand)) {
                emitHandUpdated(table, effects, nowMs, seat, hand);
                continue;
            }
        }
        if (seatForfeitsTurns(table, seat, nowMs)) {
            hand.isResolved = true;
            emitHandUpdated(table, effects, nowMs, seat, hand);
            continue;
        }
        setActingHand(table, effects, nowMs, seat, hand);
        return;
    }
}

function findActingHand(table: TableRecord): { seat: SeatedSeat; hand: InternalHand } | null {
    if (table.actingSeatIndex === null) {
        return null;
    }
    const seat = table.seats[table.actingSeatIndex];
    if (seat === undefined || seat.seatId === null) {
        return null;
    }
    const hand = seat.hands.find((candidate) => candidate.handId === table.actingHandId);
    return hand === undefined ? null : { seat: seat as SeatedSeat, hand };
}

/** Stands the acting hand and moves on. Used when the turn clock runs out or the seat leaves. */
function standActingHand(table: TableRecord, effects: MutationEffects, nowMs: number): void {
    const acting = findActingHand(table);
    if (acting !== null) {
        acting.hand.isResolved = true;
        emitHandUpdated(table, effects, nowMs, acting.seat, acting.hand);
    }
    advanceToNextTurnOrDealer(table, effects, nowMs);
}

/**
 * Reacts to a seat that is leaving for good: it declines pending insurance and stands its turn.
 * A disconnect within grace gives up nothing, so a quick reconnect can still decide.
 */
export function onSeatLeaving(table: TableRecord, effects: MutationEffects, nowMs: number, seat: SeatedSeat): void {
    if (table.phase === "Insurance" && seat.insuranceDecision === "pending") {
        declineSeatInsurance(table, effects, nowMs, seat);
        if (!hasPendingInsurance(table)) {
            closeInsurance(table, effects, nowMs);
        }
        return;
    }
    if (table.phase === "PlayerTurns" && table.actingSeatIndex === seat.seatIndex) {
        standActingHand(table, effects, nowMs);
    }
}

function validateTurn(
    table: TableRecord,
    request: TurnRequest,
): { ok: true; seat: SeatedSeat; hand: InternalHand } | TableMutationError {
    if (table.phase !== "PlayerTurns") {
        return fail("WRONG_PHASE", "It is not the player-turn phase.");
    }
    const seatResult = validateSeatRequest(table, request);
    if (!seatResult.ok) {
        return seatResult;
    }
    const seat = seatResult.seat;
    if (request.roundId !== table.roundId) {
        return fail("STALE_ROUND", "That round is over.");
    }
    const hand = seat.hands.find((candidate) => candidate.handId === request.handId);
    if (hand === undefined) {
        return fail("UNKNOWN_HAND", "That hand does not exist.");
    }
    if (table.actingSeatIndex !== seat.seatIndex || table.actingHandId !== hand.handId) {
        return fail("NOT_YOUR_TURN", "It is not your turn.");
    }
    if (seat.status !== "occupied" || hand.isResolved) {
        return fail("ILLEGAL_ACTION", "You cannot act on that hand.");
    }
    return { ok: true, seat, hand };
}

function afterDecision(
    table: TableRecord,
    effects: MutationEffects,
    nowMs: number,
    seat: SeatedSeat,
    hand: InternalHand,
): void {
    emitHandUpdated(table, effects, nowMs, seat, hand);
    if (hand.isResolved) {
        advanceToNextTurnOrDealer(table, effects, nowMs);
        return;
    }
    table.phaseDeadlineMs = nowMs + table.config.turnTimeoutMs;
    emitPhaseChanged(table, effects, nowMs);
}

function stakeDelta(
    table: TableRecord,
    request: TurnRequest,
    seat: SeatedSeat,
    handId: string,
    kind: "double" | "split",
    betChips: number,
): MutationEffects["ledgerDeltas"][number] {
    return {
        entryId: buildLedgerEntryId({
            tableId: table.tableId,
            roundId: request.roundId,
            seatId: seat.seatId,
            handId,
            kind,
        }),
        guestId: request.guestId,
        roundId: request.roundId,
        handId,
        kind,
        deltaHalfChips: -chipsToHalfChips(betChips),
    };
}

/** Draws one card for the acting hand; a hand at 21 or over stands. */
export function playerHit(table: TableRecord, request: TurnRequest, nowMs: number): TableMutationResult {
    const validation = validateTurn(table, request);
    if (!validation.ok) {
        return validation;
    }
    const { seat, hand } = validation;
    if (scoreOf(hand).score >= BLACKJACK_SCORE) {
        return fail("ILLEGAL_ACTION", "That hand cannot take another card.");
    }
    const effects = createEffects();
    dealToHand(table, effects, nowMs, seat, hand);
    resolveIfFinished(hand);
    afterDecision(table, effects, nowMs, seat, hand);
    return finishOk(table, effects);
}

/** Ends the acting hand's decisions. */
export function playerStand(table: TableRecord, request: TurnRequest, nowMs: number): TableMutationResult {
    const validation = validateTurn(table, request);
    if (!validation.ok) {
        return validation;
    }
    const { seat, hand } = validation;
    const effects = createEffects();
    hand.isResolved = true;
    afterDecision(table, effects, nowMs, seat, hand);
    return finishOk(table, effects);
}

/** Doubles the stake, draws exactly one card and stands. */
export function playerDouble(
    table: TableRecord,
    request: TurnRequest,
    balanceHalfChips: number,
    nowMs: number,
): TableMutationResult {
    const validation = validateTurn(table, request);
    if (!validation.ok) {
        return validation;
    }
    const { seat, hand } = validation;
    const canDouble = SplitRules.canDoubleDown(
        toRuleCards(hand.cards),
        hand.isSplitHand,
        MAX_SAFE_FUNDS,
        hand.betChips,
        table.config.rules,
    );
    if (!canDouble) {
        return fail("ILLEGAL_ACTION", "You cannot double this hand.");
    }
    if (balanceHalfChips < chipsToHalfChips(hand.betChips)) {
        return fail("INSUFFICIENT_FUNDS", "You do not have enough chips to double.");
    }

    const effects = createEffects();
    effects.ledgerDeltas.push(stakeDelta(table, request, seat, hand.handId, "double", hand.betChips));
    hand.betChips *= 2;
    hand.isDoubled = true;
    dealToHand(table, effects, nowMs, seat, hand);
    hand.isResolved = true;
    afterDecision(table, effects, nowMs, seat, hand);
    return finishOk(table, effects);
}

/**
 * Splits a pair into two hands with matching stakes. The second card moves to a new hand that
 * waits with one card, and the original hand receives a replacement now. A split consumes no seat.
 */
export function playerSplit(
    table: TableRecord,
    request: TurnRequest,
    balanceHalfChips: number,
    nowMs: number,
): TableMutationResult {
    const validation = validateTurn(table, request);
    if (!validation.ok) {
        return validation;
    }
    const { seat, hand } = validation;
    const canSplit = SplitRules.canSplit(
        { cards: toRuleCards(hand.cards), isSplitAces: hand.isSplitAces },
        MAX_SAFE_FUNDS,
        hand.betChips,
        seat.hands.length,
        table.config.rules,
    );
    if (!canSplit) {
        return fail("ILLEGAL_ACTION", "You cannot split this hand.");
    }
    if (balanceHalfChips < chipsToHalfChips(hand.betChips)) {
        return fail("INSUFFICIENT_FUNDS", "You do not have enough chips to split.");
    }

    const effects = createEffects();
    const isAces = hand.cards[0].rank === Rank.Ace;
    const movedCard = hand.cards.pop() as InternalCard;
    const newHand = createHand(table, hand.betChips, true, isAces);
    newHand.cards.push(movedCard);
    hand.isSplitHand = true;
    hand.isSplitAces = isAces;
    seat.hands.splice(seat.hands.indexOf(hand) + 1, 0, newHand);

    effects.ledgerDeltas.push(stakeDelta(table, request, seat, newHand.handId, "split", newHand.betChips));
    emit(table, effects, nowMs, {
        type: "hand_split",
        seatIndex: seat.seatIndex,
        seatId: seat.seatId,
        sourceHandId: hand.handId,
        newHandId: newHand.handId,
        movedCard: toPublicCard(movedCard),
    });
    dealToHand(table, effects, nowMs, seat, hand);
    resolveIfFinished(hand);
    afterDecision(table, effects, nowMs, seat, hand);
    return finishOk(table, effects);
}

// ---------------------------------------------------------------------------
// Dealer and settlement
// ---------------------------------------------------------------------------

function dealerMustDraw(table: TableRecord, dealerHasBlackjack: boolean): boolean {
    if (dealerHasBlackjack) {
        return false;
    }
    return seatedSeats(table).some((seat) =>
        seat.hands.some((hand) => !hand.isBlackjack && scoreOf(hand).score <= BLACKJACK_SCORE),
    );
}

function settleSeat(
    table: TableRecord,
    effects: MutationEffects,
    seat: SeatedSeat,
    dealerScore: number,
    dealerHasBlackjack: boolean,
): void {
    const rules = table.config.rules;
    const roundId = table.roundId ?? "";
    if (seat.guestId === null) {
        return;
    }
    for (const hand of seat.hands) {
        const forPayout = {
            bet: hand.betChips,
            isBlackjack: hand.isBlackjack,
            isSplitAces: hand.isSplitAces,
            cards: toRuleCards(hand.cards),
        };
        const payoutHalfChips = calculateHandPayoutHalfChips(forPayout, dealerScore, dealerHasBlackjack, rules);
        hand.result = evaluateHandOutcome(forPayout, dealerScore, dealerHasBlackjack, rules).result;
        hand.payoutHalfChips = payoutHalfChips;
        hand.isResolved = true;
        if (payoutHalfChips > 0) {
            effects.ledgerDeltas.push({
                entryId: buildLedgerEntryId({
                    tableId: table.tableId,
                    roundId,
                    seatId: seat.seatId,
                    handId: hand.handId,
                    kind: "hand_payout",
                }),
                guestId: seat.guestId,
                roundId,
                handId: hand.handId,
                kind: "hand_payout",
                deltaHalfChips: payoutHalfChips,
            });
        }
    }

    if (seat.insuranceDecision === "taken") {
        const insurancePayout = calculateInsurancePayoutHalfChips(seat.insuranceHalfChips, dealerHasBlackjack, rules);
        seat.insurancePayoutHalfChips = insurancePayout;
        if (insurancePayout > 0) {
            effects.ledgerDeltas.push({
                entryId: buildLedgerEntryId({
                    tableId: table.tableId,
                    roundId,
                    seatId: seat.seatId,
                    handId: null,
                    kind: "insurance_payout",
                }),
                guestId: seat.guestId,
                roundId,
                handId: null,
                kind: "insurance_payout",
                deltaHalfChips: insurancePayout,
            });
        }
    }
}

/**
 * Reveals the hole card once, plays the dealer once and settles every hand and insurance stake
 * together, so each stake is credited exactly once.
 */
export function runDealerAndSettle(table: TableRecord, effects: MutationEffects, nowMs: number): void {
    table.phase = "DealerTurn";
    table.phaseDeadlineMs = null;
    table.actingSeatIndex = null;
    table.actingHandId = null;
    emitPhaseChanged(table, effects, nowMs);

    const holeCard = table.dealerCards[0];
    holeCard.faceUp = true;
    emit(table, effects, nowMs, { type: "dealer_hole_revealed", card: toPublicCard(holeCard) });

    const dealerHasBlackjack = HandEvaluator.isBlackjack(toRuleCards(table.dealerCards));
    if (dealerMustDraw(table, dealerHasBlackjack)) {
        for (;;) {
            const { score, isSoft } = HandEvaluator.calculateScore(toRuleCards(table.dealerCards));
            if (!DealerRules.shouldDealerHit(score, isSoft, table.config.rules)) {
                break;
            }
            dealToDealer(table, effects, nowMs, true);
        }
    }

    const dealerScore = HandEvaluator.calculateScore(toRuleCards(table.dealerCards)).score;
    for (const seat of seatedSeats(table)) {
        settleSeat(table, effects, seat, dealerScore, dealerHasBlackjack);
    }

    emit(table, effects, nowMs, {
        type: "round_settled",
        roundId: table.roundId ?? "",
        roundNumber: table.roundNumber,
        dealer: buildPublicDealerView(table),
        seats: seatedSeats(table).map((seat) => buildPublicSeatView(table, seat)),
    });
    for (const seat of seatedSeats(table).filter((candidate) => candidate.status === "leaving")) {
        releaseSeat(table, effects, nowMs, seat);
    }

    table.phase = "Settlement";
    table.phaseDeadlineMs = nowMs + table.config.settlementDisplayMs;
    emitPhaseChanged(table, effects, nowMs);
}

/** Ends the settlement display and opens the next betting window, Idle or Empty. */
export function finishSettlement(table: TableRecord, effects: MutationEffects, nowMs: number): void {
    if (countSeatedSeats(table) === 0) {
        enterEmpty(table, effects, nowMs);
    } else if (table.seats.some((seat) => seat.status === "occupied")) {
        openBettingWindow(table, effects, nowMs);
    } else {
        enterIdle(table, effects, nowMs);
    }
}

/** Runs the transition that follows an expired deadline in a round phase. */
export function expireRoundPhase(table: TableRecord, effects: MutationEffects, nowMs: number): void {
    switch (table.phase) {
        case "Dealing":
            finishDealInterval(table, effects, nowMs);
            break;
        case "Insurance":
            closeInsurance(table, effects, nowMs);
            break;
        case "PlayerTurns":
            standActingHand(table, effects, nowMs);
            break;
        case "Settlement":
            finishSettlement(table, effects, nowMs);
            break;
        default:
            break;
    }
}
