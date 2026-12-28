// src/multiplayer/TableViewBuilder.ts
import { HandEvaluator } from "../game/rules/HandEvaluator";
import { SplitRules } from "../game/rules/SplitRules";
import { chipsToCents, maxWholeChipBet } from "../core/Money";
import { calculateInsuranceCents } from "./Chips";
import {
    LegalActions,
    PROTOCOL_VERSION,
    PrivatePlayerState,
    PublicCardDto,
    PublicDealerView,
    PublicHandView,
    PublicSeatView,
    PublicTableSnapshot,
    TablePhase,
} from "./Protocol";
import { toRuleCards } from "./RuleCards";
import { CONCIERGE_BELOW_CENTS, InternalCard, InternalHand, InternalSeat, TableRecord } from "./TableTypes";

const LIVE_WAGER_PHASES: ReadonlySet<TablePhase> = new Set<TablePhase>([
    "Betting",
    "Dealing",
    "Insurance",
    "PlayerTurns",
    "DealerTurn",
]);

/** Metadata supplied by the session layer for a private player state. */
export interface PrivateStateMeta {
    hasRecoveryCode: boolean;
    resetCooldownEndsAtMs: number | null;
    conciergeCooldownEndsAtMs: number | null;
}

function isSeatedSeat(seat: InternalSeat): seat is InternalSeat & { seatId: string } {
    return seat.seatId !== null;
}

/** Projects a table card onto the public DTO, hiding the suit and rank of face-down cards. */
export function toPublicCard(card: InternalCard): PublicCardDto {
    if (!card.faceUp) {
        return { kind: "hidden", id: card.id };
    }
    return { kind: "faceUp", id: card.id, suit: card.suit, rank: card.rank };
}

/** Scores only the face-up cards in a hand, leaving hidden cards out of the total. */
export function scoreVisibleCards(cards: readonly InternalCard[]): { score: number; isSoft: boolean } {
    const faceUpCards = cards.filter((card) => card.faceUp);
    if (faceUpCards.length === 0) {
        return { score: 0, isSoft: false };
    }
    return HandEvaluator.calculateScore(toRuleCards(faceUpCards));
}

/** Builds the public view of one hand, including only the visible card faces and score. */
export function buildPublicHandView(hand: InternalHand): PublicHandView {
    const visibleScore = scoreVisibleCards(hand.cards);
    return {
        handId: hand.handId,
        cards: hand.cards.map((card) => toPublicCard(card)),
        betChips: hand.betChips,
        score: visibleScore.score,
        isSoft: visibleScore.isSoft,
        result: hand.result,
        isResolved: hand.isResolved,
        isBlackjack: hand.isBlackjack,
        isSplitAces: hand.isSplitAces,
        isSplitHand: hand.isSplitHand,
        payoutCents: hand.payoutCents,
    };
}

/** Builds the public dealer view with visible score and hole-card reveal state. */
export function buildPublicDealerView(table: TableRecord): PublicDealerView {
    const visibleScore = scoreVisibleCards(table.dealerCards);
    const holeCard = table.dealerCards.find((card) => card.id === table.dealerHoleCardId);
    return {
        cards: table.dealerCards.map((card) => toPublicCard(card)),
        visibleScore: visibleScore.score,
        visibleIsSoft: visibleScore.isSoft,
        holeCardRevealed: table.dealerHoleCardId !== null && holeCard !== undefined && holeCard.faceUp,
    };
}

/** True while the seat's bet is committed and not yet settled. */
export function seatHasLiveWager(table: TableRecord, seat: InternalSeat): boolean {
    return seat.betChips > 0 && LIVE_WAGER_PHASES.has(table.phase);
}

/** Until the deal the opening bet stands alone. Afterwards each hand includes its own stake and any double. */
export function liveStakeCents(table: TableRecord, seat: InternalSeat): number {
    if (!seatHasLiveWager(table, seat)) return 0;
    const chips = seat.hands.length === 0 ? seat.betChips : seat.hands.reduce((sum, hand) => sum + hand.betChips, 0);
    return chipsToCents(chips) + seat.insuranceCents;
}

/** Builds the public view of one seated seat; an empty seat has no public identity. */
export function buildPublicSeatView(table: TableRecord, seat: InternalSeat): PublicSeatView {
    if (seat.seatId === null) {
        throw new Error(`Seat ${seat.seatIndex} has no seatId and cannot be projected.`);
    }
    return {
        seatIndex: seat.seatIndex,
        seatId: seat.seatId,
        label: `Seat ${seat.seatIndex + 1}`,
        status: seat.status,
        isSittingOut: seat.isSittingOut,
        hasBetThisRound: seat.betChips > 0,
        passedThisRound: seat.passedThisRound,
        betChips: seat.betChips,
        insuranceCents: seat.insuranceCents,
        insuranceDecision: seat.insuranceDecision,
        insurancePayoutCents: seat.insurancePayoutCents,
        hands: seat.hands.map((hand) => buildPublicHandView(hand)),
        activeHandId: table.actingSeatIndex === seat.seatIndex ? table.actingHandId : null,
    };
}

/** Builds the public table snapshot safe to broadcast to every connected client. */
export function buildPublicSnapshot(table: TableRecord, nowMs: number): PublicTableSnapshot {
    const seats = table.seats
        .filter(isSeatedSeat)
        .sort((left, right) => left.seatIndex - right.seatIndex)
        .map((seat) => buildPublicSeatView(table, seat));
    return {
        protocolVersion: PROTOCOL_VERSION,
        tableId: table.tableId,
        maxSeats: table.config.maxSeats,
        seq: table.seq,
        phase: table.phase,
        roundId: table.roundId ?? "",
        roundNumber: table.roundNumber,
        shoeCardsRemaining: table.shoe.getRemainingCount(),
        rules: table.config.rules,
        dealer: buildPublicDealerView(table),
        seats,
        actingSeatIndex: table.actingSeatIndex,
        actingHandId: table.actingHandId,
        phaseDeadlineMs: table.phaseDeadlineMs,
        serverNowMs: nowMs,
    };
}

function findActingHand(table: TableRecord, seat: InternalSeat, isPresent: boolean): InternalHand | null {
    if (table.phase !== "PlayerTurns" || table.actingSeatIndex !== seat.seatIndex || !isPresent) {
        return null;
    }
    const hand = seat.hands.find((candidate) => candidate.handId === table.actingHandId);
    if (hand === undefined || hand.isResolved) {
        return null;
    }
    return hand;
}

function computeBettingActions(
    table: TableRecord,
    seat: InternalSeat,
    isPresent: boolean,
    maxBet: number,
): Pick<LegalActions, "canBet" | "canPass" | "canSameBet"> {
    const minBet = table.config.minBetChips;
    const canPass =
        table.phase === "Betting" &&
        isPresent &&
        !seat.isSittingOut &&
        seat.betDecisionId !== null &&
        seat.betChips === 0 &&
        !seat.passedThisRound;
    const canBet = canPass && maxBet >= minBet;
    const canSameBet = canBet && seat.lastBetChips >= minBet && seat.lastBetChips <= maxBet;
    return { canBet, canPass, canSameBet };
}

function computeTurnActions(
    table: TableRecord,
    seat: InternalSeat,
    isPresent: boolean,
    maxBet: number,
): Pick<LegalActions, "canDouble" | "canHit" | "canSplit" | "canStand"> {
    const actingHand = findActingHand(table, seat, isPresent);
    if (actingHand === null) {
        return { canDouble: false, canHit: false, canSplit: false, canStand: false };
    }
    const ruleCards = toRuleCards(actingHand.cards);
    const rules = table.config.rules;
    return {
        canStand: true,
        canHit: scoreVisibleCards(actingHand.cards).score < 21,
        canDouble: SplitRules.canDoubleDown(ruleCards, actingHand.isSplitHand, maxBet, actingHand.betChips, rules),
        canSplit: SplitRules.canSplit(
            { cards: ruleCards, isSplitAces: actingHand.isSplitAces },
            maxBet,
            actingHand.betChips,
            seat.hands.length,
            rules,
        ),
    };
}

function computeInsuranceActions(
    table: TableRecord,
    seat: InternalSeat,
    isPresent: boolean,
    balanceCents: number,
): Pick<LegalActions, "canDeclineInsurance" | "canTakeInsurance"> {
    const insuranceOpen = table.phase === "Insurance" && isPresent && seat.insuranceDecision === "pending";
    const canTakeInsurance =
        insuranceOpen && balanceCents >= calculateInsuranceCents(seat.betChips, table.config.rules);
    return { canTakeInsurance, canDeclineInsurance: insuranceOpen };
}

function canResetChipsFor(
    balanceCents: number,
    minBetCents: number,
    liveWager: boolean,
    resetCooldownEndsAtMs: number | null,
    nowMs: number,
): boolean {
    return (
        balanceCents < minBetCents && !liveWager && (resetCooldownEndsAtMs === null || nowMs >= resetCooldownEndsAtMs)
    );
}

/** Computes the actions a seated player may legally take right now. */
export function computeLegalActions(
    table: TableRecord,
    seat: InternalSeat,
    balanceCents: number,
    resetCooldownEndsAtMs: number | null,
    nowMs: number,
): LegalActions {
    const minBet = table.config.minBetChips;
    const maxBet = maxWholeChipBet(balanceCents);
    const isPresent = seat.status === "occupied";
    const liveWager = seatHasLiveWager(table, seat);
    const betting = computeBettingActions(table, seat, isPresent, maxBet);
    const turn = computeTurnActions(table, seat, isPresent, maxBet);
    const insurance = computeInsuranceActions(table, seat, isPresent, balanceCents);
    return {
        ...betting,
        ...turn,
        ...insurance,
        canLeave: seat.status !== "leaving",
        leaveRequiresWarning: liveWager,
        canResetChips: canResetChipsFor(balanceCents, chipsToCents(minBet), liveWager, resetCooldownEndsAtMs, nowMs),
    };
}

/** When the Chip Runner may bring this player chips, or null while they have enough. */
function runnerAvailableAt(
    table: TableRecord,
    seat: InternalSeat,
    balanceCents: number,
    cooldownEndsAtMs: number | null,
    nowMs: number,
): number | null {
    const hasEnough = balanceCents + liveStakeCents(table, seat) >= CONCIERGE_BELOW_CENTS;
    return hasEnough ? null : (cooldownEndsAtMs ?? nowMs);
}

/** Builds the private state for one seated guest, including legal actions and balance. */
export function buildPrivatePlayerState(
    table: TableRecord,
    guestId: string,
    balanceCents: number,
    meta: PrivateStateMeta,
    nowMs: number,
): PrivatePlayerState {
    const seat = table.seats.find(
        (candidate): candidate is InternalSeat & { seatId: string } =>
            candidate.guestId === guestId && isSeatedSeat(candidate),
    );
    if (seat === undefined) {
        throw new Error(`Guest ${guestId} is not seated at table ${table.tableId}.`);
    }
    return {
        guestId,
        tableId: table.tableId,
        seatIndex: seat.seatIndex,
        seatId: seat.seatId,
        balanceCents,
        cashierUntilMs: seat.cashierUntilMs,
        lastBetChips: seat.lastBetChips,
        betDecisionId: seat.betDecisionId,
        legalActions: computeLegalActions(table, seat, balanceCents, meta.resetCooldownEndsAtMs, nowMs),
        resetCooldownEndsAtMs: meta.resetCooldownEndsAtMs,
        runnerAvailableAtMs: runnerAvailableAt(table, seat, balanceCents, meta.conciergeCooldownEndsAtMs, nowMs),
        hasRecoveryCode: meta.hasRecoveryCode,
    };
}
