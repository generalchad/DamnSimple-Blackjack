// src/multiplayer/OnlineSnapshotReducer.ts
import { Card, Rank } from "../game/Card";
import { GameResult } from "../game/GameState";
import { HandEvaluator } from "../game/rules/HandEvaluator";
import { PublicCardDto, PublicHandView, PublicSeatView, PublicTableSnapshot, TableEvent } from "./Protocol";

function toFaceUpCard(card: PublicCardDto): Card | null {
    if (card.kind !== "faceUp") {
        return null;
    }
    const result = new Card(card.suit, card.rank);
    result.setFaceUp(true);
    return result;
}

export function toVisibleCards(cards: readonly PublicCardDto[]): Card[] {
    const result: Card[] = [];
    for (const card of cards) {
        const visible = toFaceUpCard(card);
        if (visible !== null) {
            result.push(visible);
        }
    }
    return result;
}

function scoreVisibleCards(cards: readonly PublicCardDto[]): { score: number; isSoft: boolean } {
    const visible = toVisibleCards(cards);
    if (visible.length === 0) {
        return { score: 0, isSoft: false };
    }
    return HandEvaluator.calculateScore(visible);
}

function withHandScore(hand: PublicHandView, cards: readonly PublicCardDto[]): PublicHandView {
    const { score, isSoft } = scoreVisibleCards(cards);
    return { ...hand, cards: [...cards], score, isSoft };
}

function findSeatIndex(seats: readonly PublicSeatView[], seatIndex: number, seatId?: string): number {
    let index = seats.findIndex((seat) => seat.seatIndex === seatIndex);
    if (index === -1 && seatId !== undefined) {
        index = seats.findIndex((seat) => seat.seatId === seatId);
    }
    return index;
}

function replaceSeatInSnapshot(
    snapshot: PublicTableSnapshot,
    seatIndex: number,
    update: (seat: PublicSeatView) => PublicSeatView,
): PublicTableSnapshot {
    const index = findSeatIndex(snapshot.seats, seatIndex);
    if (index === -1) {
        return snapshot;
    }
    const seats = snapshot.seats.slice();
    const current = seats[index];
    seats[index] = update(current);
    return { ...snapshot, seats };
}

/**
 * Applies one ordered table event to a local snapshot copy. It mirrors the
 * public projection the server sends, so HUD reads stay live between snapshots.
 */
export function applyEventToSnapshot(snapshot: PublicTableSnapshot, event: TableEvent): PublicTableSnapshot {
    const base: PublicTableSnapshot = { ...snapshot, seq: event.seq, serverNowMs: event.serverNowMs };
    switch (event.type) {
        case "phase_changed": {
            const clearsDealer = event.phase === "Betting" || event.phase === "Empty" || event.phase === "Idle";
            const seats = base.seats.map((seat) => ({
                ...seat,
                activeHandId: seat.seatIndex === event.actingSeatIndex ? event.actingHandId : null,
            }));
            return {
                ...base,
                phase: event.phase,
                roundId: event.roundId,
                roundNumber: event.roundNumber,
                phaseDeadlineMs: event.phaseDeadlineMs,
                actingSeatIndex: event.actingSeatIndex,
                actingHandId: event.actingHandId,
                seats,
                dealer: clearsDealer
                    ? { cards: [], visibleScore: 0, visibleIsSoft: false, holeCardRevealed: false }
                    : base.dealer,
            };
        }
        case "seat_updated": {
            if (event.seat.status === "empty") {
                const seats = base.seats.filter((seat) => seat.seatIndex !== event.seat.seatIndex);
                return { ...base, seats };
            }
            const index = base.seats.findIndex((seat) => seat.seatIndex === event.seat.seatIndex);
            if (index === -1) {
                const seats = [...base.seats, event.seat].sort((left, right) => left.seatIndex - right.seatIndex);
                return { ...base, seats };
            }
            const seats = base.seats.slice();
            seats[index] = event.seat;
            return { ...base, seats };
        }
        case "bet_placed":
            return replaceSeatInSnapshot(base, event.seatIndex, (seat) => ({
                ...seat,
                betChips: event.betChips,
                hasBetThisRound: event.betChips > 0,
                passedThisRound: false,
            }));
        case "seat_passed":
            return replaceSeatInSnapshot(base, event.seatIndex, (seat) => ({
                ...seat,
                passedThisRound: true,
            }));
        case "card_dealt": {
            if (event.seatIndex === null || event.handId === null) {
                if (base.dealer.cards.some((card) => card.id === event.card.id)) {
                    return base;
                }
                const cards = [...base.dealer.cards, event.card];
                const { score, isSoft } = scoreVisibleCards(cards);
                return {
                    ...base,
                    dealer: { ...base.dealer, cards, visibleScore: score, visibleIsSoft: isSoft },
                };
            }
            const seatIndex = findSeatIndex(base.seats, event.seatIndex);
            if (seatIndex === -1) {
                return base;
            }
            const seat = base.seats[seatIndex];
            const handIndex = seat.hands.findIndex((hand) => hand.handId === event.handId);
            if (handIndex === -1) {
                const cards = [event.card];
                const { score, isSoft } = scoreVisibleCards(cards);
                const newHand: PublicHandView = {
                    handId: event.handId,
                    cards,
                    betChips: seat.betChips,
                    score,
                    isSoft,
                    result: GameResult.InProgress,
                    isResolved: false,
                    isBlackjack: false,
                    isSplitAces: false,
                    isSplitHand: false,
                    payoutHalfChips: null,
                };
                const seats = base.seats.slice();
                seats[seatIndex] = { ...seat, hands: [...seat.hands, newHand] };
                return { ...base, seats };
            }
            const hand = seat.hands[handIndex];
            if (hand.cards.some((card) => card.id === event.card.id)) {
                return base;
            }
            const hands = seat.hands.slice();
            hands[handIndex] = withHandScore(hand, [...hand.cards, event.card]);
            const seats = base.seats.slice();
            seats[seatIndex] = { ...seat, hands };
            return { ...base, seats };
        }
        case "dealer_hole_revealed": {
            const existingIndex = base.dealer.cards.findIndex((card) => card.id === event.card.id);
            const cards = base.dealer.cards.slice();
            if (existingIndex === -1) {
                cards.push(event.card);
            } else {
                cards[existingIndex] = event.card;
            }
            const { score, isSoft } = scoreVisibleCards(cards);
            return {
                ...base,
                dealer: {
                    ...base.dealer,
                    cards,
                    visibleScore: score,
                    visibleIsSoft: isSoft,
                    holeCardRevealed: true,
                },
            };
        }
        case "insurance_decided": {
            const index = findSeatIndex(base.seats, event.seatIndex, event.seatId);
            if (index === -1) {
                return base;
            }
            const seats = base.seats.slice();
            const seat = seats[index];
            seats[index] = {
                ...seat,
                insuranceDecision: event.decision,
                insuranceHalfChips: event.insuranceHalfChips,
            };
            return { ...base, seats };
        }
        case "hand_split": {
            const seatIndex = findSeatIndex(base.seats, event.seatIndex, event.seatId);
            if (seatIndex === -1) {
                return base;
            }
            const seat = base.seats[seatIndex];
            const sourceIndex = seat.hands.findIndex((hand) => hand.handId === event.sourceHandId);
            if (sourceIndex === -1 || seat.hands.some((hand) => hand.handId === event.newHandId)) {
                return base;
            }
            const source = seat.hands[sourceIndex];
            const movedIndex = source.cards.findIndex((card) => card.id === event.movedCard.id);
            const movedCard = movedIndex === -1 ? event.movedCard : source.cards[movedIndex];
            const remainingCards =
                movedIndex === -1 ? source.cards.slice() : source.cards.filter((_, index) => index !== movedIndex);
            const isAces = source.isSplitAces || (movedCard.kind === "faceUp" && movedCard.rank === Rank.Ace);
            const updatedSource = withHandScore({ ...source, isSplitHand: true, isSplitAces: isAces }, remainingCards);
            const newCards = [movedCard];
            const { score, isSoft } = scoreVisibleCards(newCards);
            const newHand: PublicHandView = {
                handId: event.newHandId,
                cards: newCards,
                betChips: source.betChips,
                score,
                isSoft,
                result: GameResult.InProgress,
                isResolved: false,
                isBlackjack: false,
                isSplitAces: isAces,
                isSplitHand: true,
                payoutHalfChips: null,
            };
            const hands = seat.hands.slice();
            hands[sourceIndex] = updatedSource;
            hands.splice(sourceIndex + 1, 0, newHand);
            const seats = base.seats.slice();
            seats[seatIndex] = { ...seat, hands };
            return { ...base, seats };
        }
        case "hand_updated": {
            const seatIndex = findSeatIndex(base.seats, event.seatIndex, event.seatId);
            if (seatIndex === -1) {
                return base;
            }
            const seat = base.seats[seatIndex];
            const handIndex = seat.hands.findIndex((hand) => hand.handId === event.hand.handId);
            const hands = seat.hands.slice();
            if (handIndex === -1) {
                hands.push(event.hand);
            } else {
                hands[handIndex] = event.hand;
            }
            const seats = base.seats.slice();
            seats[seatIndex] = { ...seat, hands };
            return { ...base, seats };
        }
        case "round_settled": {
            const seats = [...event.seats].sort((left, right) => left.seatIndex - right.seatIndex);
            return {
                ...base,
                roundId: event.roundId,
                roundNumber: event.roundNumber,
                dealer: event.dealer,
                seats,
            };
        }
        case "shoe_reshuffled":
            return { ...base, shoeCardsRemaining: event.shoeCardsRemaining };
    }
}
