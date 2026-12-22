import { Rank, Suit } from "../../game/Card";
import { Constants } from "../../Constants";
import {
    PublicCardDto,
    PublicHandView,
    PublicSeatView,
    PublicTableSnapshot,
    TableEvent,
} from "../../multiplayer/Protocol";
import { computeSeatAnchor, computeSeatCardTransform, CARD_LAYER_STEP, rotateXZ } from "./SeatArcLayout";

/** Scale and spacing of a neighbour's hands while the player has them spread open to inspect. */
const EXPANDED_HAND_SCALE = 0.36;
const EXPANDED_HAND_GAP = 0.56;
const EXPANDED_FAN_SPAN = 0.16;

/** A card as the table shows it: suit and rank are known only once it is face up. */
export interface CardView {
    id: string;
    suit: Suit | null;
    rank: Rank | null;
    faceUp: boolean;
}

export interface HandView {
    handId: string;
    cards: CardView[];
}

export interface SeatCardsView {
    seatIndex: number;
    hands: HandView[];
    activeHandId: string | null;
}

/** What the renderer must do after the model changed; it always re-lays out afterwards. */
export type ModelChange =
    | { kind: "added"; cardId: string; animate: boolean }
    | { kind: "revealed"; cardId: string }
    | { kind: "removed"; cardIds: string[] }
    | { kind: "phase"; phase: string }
    | { kind: "reset" };

/** Where one card rests and which way up. Plain numbers; the renderer builds its Babylon types. */
export interface CardTarget {
    x: number;
    y: number;
    z: number;
    yawRadians: number;
    scale: number;
    faceUp: boolean;
}

function toCardView(card: PublicCardDto): CardView {
    return card.kind === "faceUp"
        ? { id: card.id, suit: card.suit, rank: card.rank, faceUp: true }
        : { id: card.id, suit: null, rank: null, faceUp: false };
}

function toHandView(hand: PublicHandView): HandView {
    return { handId: hand.handId, cards: hand.cards.map(toCardView) };
}

/**
 * The cards a multi-seat table shows, kept from server snapshots and ordered events. It holds
 * no Babylon types, so the layout of a full table is tested in Node.
 */
export class MultiSeatModel {
    public maxSeats = 7;
    public localSeatIndex: number | null = null;
    public shoeCardsRemaining = 0;
    public readonly seats = new Map<number, SeatCardsView>();
    public dealer: CardView[] = [];

    /** Replaces everything with the snapshot's view. */
    public applySnapshot(snapshot: PublicTableSnapshot, localSeatIndex: number | null): ModelChange[] {
        const previous = this.allCardIds();
        this.maxSeats = snapshot.maxSeats;
        this.localSeatIndex = localSeatIndex;
        this.shoeCardsRemaining = snapshot.shoeCardsRemaining;
        this.seats.clear();
        for (const seat of snapshot.seats) {
            this.seats.set(seat.seatIndex, this.toSeatCards(seat));
        }
        this.dealer = snapshot.dealer.cards.map(toCardView);
        const current = new Set(this.allCardIds());
        const gone = previous.filter((id) => !current.has(id));
        return [{ kind: "removed", cardIds: gone }, { kind: "reset" }];
    }

    /** Applies one ordered event and reports what changed. Events for unknown cards are tolerated. */
    public applyEvent(event: TableEvent): ModelChange[] {
        switch (event.type) {
            case "card_dealt":
                return this.addDealtCard(event.seatIndex, event.handId, event.card);
            case "dealer_hole_revealed":
                return this.revealDealerCard(event.card);
            case "hand_split":
                return this.splitHand(event.seatIndex, event.sourceHandId, event.newHandId, event.movedCard);
            case "seat_updated":
                return this.replaceSeat(event.seat);
            case "hand_updated":
                return this.syncHand(event.seatIndex, event.hand);
            case "phase_changed":
                return this.changePhase(event.phase, event.actingSeatIndex, event.actingHandId);
            case "round_settled":
                return this.settleRound(event);
            case "shoe_reshuffled":
                this.shoeCardsRemaining = event.shoeCardsRemaining;
                return [];
            default:
                return [];
        }
    }

    /** Every card the model holds. */
    public allCardIds(): string[] {
        const ids = this.dealer.map((card) => card.id);
        for (const seat of this.seats.values()) {
            for (const hand of seat.hands) {
                ids.push(...hand.cards.map((card) => card.id));
            }
        }
        return ids;
    }

    public findCard(cardId: string): CardView | null {
        const dealerCard = this.dealer.find((card) => card.id === cardId);
        if (dealerCard !== undefined) {
            return dealerCard;
        }
        for (const seat of this.seats.values()) {
            for (const hand of seat.hands) {
                const card = hand.cards.find((candidate) => candidate.id === cardId);
                if (card !== undefined) {
                    return card;
                }
            }
        }
        return null;
    }

    /** The seat's hands that hold cards, and which of them is shown large. */
    public visibleHands(seatIndex: number): { hands: HandView[]; activeIndex: number } | null {
        const seat = this.seats.get(seatIndex);
        if (seat === undefined) {
            return null;
        }
        const hands = seat.hands.filter((hand) => hand.cards.length > 0);
        if (hands.length === 0) {
            return null;
        }
        const activeIndex = Math.max(
            0,
            hands.findIndex((hand) => hand.handId === seat.activeHandId),
        );
        return { hands, activeIndex };
    }

    /** The resting pose of every card on the table. `expandedSeatIndex` spreads a neighbour's hands. */
    public computeTargets(expandedSeatIndex: number | null): Map<string, CardTarget> {
        const targets = new Map<string, CardTarget>();
        this.placeDealer(targets);
        for (const seatIndex of this.seats.keys()) {
            const visible = this.visibleHands(seatIndex);
            if (visible === null) {
                continue;
            }
            const isLocal = seatIndex === this.localSeatIndex;
            if (!isLocal && seatIndex === expandedSeatIndex && visible.hands.length > 1) {
                this.placeExpanded(targets, seatIndex, visible.hands);
            } else {
                this.placeSeat(targets, seatIndex, visible.hands, visible.activeIndex);
            }
        }
        return targets;
    }

    private placeDealer(targets: Map<string, CardTarget>): void {
        // A lone first card sits where it will be once its partner arrives, so it does not shift.
        const effectiveCount = Math.max(this.dealer.length, 2);
        // A long dealer hand fans between the shoe and the discard tray.
        const gaps = effectiveCount - 1;
        const step = Math.min(
            Constants.CARD_SPACING,
            (2 * Constants.DECK_POSITION_X - 3 * Constants.CARD_WIDTH) / gaps,
        );
        this.dealer.forEach((card, index) => {
            targets.set(card.id, {
                x: (index - gaps / 2) * step,
                y: Constants.CARD_Y_POS + index * CARD_LAYER_STEP,
                z: Constants.DEALER_HAND_Z,
                yawRadians: 0,
                scale: 1,
                faceUp: card.faceUp,
            });
        });
    }

    private placeSeat(
        targets: Map<string, CardTarget>,
        seatIndex: number,
        hands: HandView[],
        activeIndex: number,
    ): void {
        const handCardCounts = hands.map((hand) => hand.cards.length);
        hands.forEach((hand, handIndex) => {
            hand.cards.forEach((card, cardIndex) => {
                const pose = computeSeatCardTransform({
                    visualSlot: seatIndex,
                    maxSeats: this.maxSeats,
                    handCardCounts,
                    activeHandIndex: activeIndex,
                    handIndex,
                    cardIndex,
                });
                targets.set(card.id, { ...pose, faceUp: card.faceUp });
            });
        });
    }

    private placeExpanded(targets: Map<string, CardTarget>, seatIndex: number, hands: HandView[]): void {
        const anchor = computeSeatAnchor(seatIndex, this.maxSeats);
        hands.forEach((hand, handIndex) => {
            // Keep the expanded grid in this seat's wedge, including four-way splits.
            const handX = (0.5 - (handIndex % 2)) * EXPANDED_HAND_GAP;
            const handZ = -Math.floor(handIndex / 2) * EXPANDED_HAND_GAP;
            const gaps = Math.max(1, hand.cards.length - 1);
            hand.cards.forEach((card, cardIndex) => {
                const offset = rotateXZ(handX + (0.5 - cardIndex / gaps) * EXPANDED_FAN_SPAN, handZ, anchor.yawRadians);
                targets.set(card.id, {
                    x: anchor.x + offset.x,
                    y: Constants.CARD_Y_POS + cardIndex * CARD_LAYER_STEP * EXPANDED_HAND_SCALE,
                    z: anchor.z + offset.z,
                    yawRadians: anchor.yawRadians,
                    scale: EXPANDED_HAND_SCALE,
                    faceUp: card.faceUp,
                });
            });
        });
    }

    private toSeatCards(seat: PublicSeatView): SeatCardsView {
        return { seatIndex: seat.seatIndex, hands: seat.hands.map(toHandView), activeHandId: seat.activeHandId };
    }

    private ensureSeat(seatIndex: number): SeatCardsView {
        let seat = this.seats.get(seatIndex);
        if (seat === undefined) {
            seat = { seatIndex, hands: [], activeHandId: null };
            this.seats.set(seatIndex, seat);
        }
        return seat;
    }

    private addDealtCard(seatIndex: number | null, handId: string | null, card: PublicCardDto): ModelChange[] {
        if (this.findCard(card.id) !== null) {
            return [];
        }
        const view = toCardView(card);
        if (seatIndex === null || handId === null) {
            this.dealer.push(view);
        } else {
            const seat = this.ensureSeat(seatIndex);
            let hand = seat.hands.find((candidate) => candidate.handId === handId);
            if (hand === undefined) {
                hand = { handId, cards: [] };
                seat.hands.push(hand);
            }
            hand.cards.push(view);
        }
        this.shoeCardsRemaining = Math.max(0, this.shoeCardsRemaining - 1);
        return [{ kind: "added", cardId: card.id, animate: true }];
    }

    private revealDealerCard(card: PublicCardDto): ModelChange[] {
        const existing = this.dealer.find((candidate) => candidate.id === card.id);
        if (existing === undefined || card.kind !== "faceUp" || existing.faceUp) {
            return [];
        }
        existing.suit = card.suit;
        existing.rank = card.rank;
        existing.faceUp = true;
        return [{ kind: "revealed", cardId: card.id }];
    }

    private splitHand(seatIndex: number, sourceHandId: string, newHandId: string, moved: PublicCardDto): ModelChange[] {
        const seat = this.seats.get(seatIndex);
        const sourceIndex = seat?.hands.findIndex((hand) => hand.handId === sourceHandId) ?? -1;
        if (seat === undefined || sourceIndex === -1 || seat.hands.some((hand) => hand.handId === newHandId)) {
            return [];
        }
        const source = seat.hands[sourceIndex];
        const cardIndex = source.cards.findIndex((card) => card.id === moved.id);
        const card = cardIndex === -1 ? toCardView(moved) : source.cards.splice(cardIndex, 1)[0];
        seat.hands.splice(sourceIndex + 1, 0, { handId: newHandId, cards: [card] });
        return cardIndex === -1 ? [{ kind: "added", cardId: card.id, animate: false }] : [];
    }

    private replaceSeat(view: PublicSeatView): ModelChange[] {
        const before = this.seatCardIds(view.seatIndex);
        if (view.status === "empty") {
            this.seats.delete(view.seatIndex);
            return before.length > 0 ? [{ kind: "removed", cardIds: before }] : [];
        }
        const faceUpBefore = new Set(this.faceUpIds(view.seatIndex));
        this.seats.set(view.seatIndex, this.toSeatCards(view));
        return this.diffCards(before, this.seatCardIds(view.seatIndex), faceUpBefore, this.faceUpIds(view.seatIndex));
    }

    private syncHand(seatIndex: number, handView: PublicHandView): ModelChange[] {
        const seat = this.seats.get(seatIndex);
        const hand = seat?.hands.find((candidate) => candidate.handId === handView.handId);
        if (hand === undefined) {
            return [];
        }
        const changes: ModelChange[] = [];
        for (const dto of handView.cards) {
            const existing = hand.cards.find((card) => card.id === dto.id);
            if (existing === undefined) {
                hand.cards.push(toCardView(dto));
                changes.push({ kind: "added", cardId: dto.id, animate: false });
            } else if (dto.kind === "faceUp" && !existing.faceUp) {
                existing.suit = dto.suit;
                existing.rank = dto.rank;
                existing.faceUp = true;
                changes.push({ kind: "revealed", cardId: dto.id });
            }
        }
        return changes;
    }

    private changePhase(phase: string, actingSeatIndex: number | null, actingHandId: string | null): ModelChange[] {
        for (const seat of this.seats.values()) {
            seat.activeHandId = seat.seatIndex === actingSeatIndex ? actingHandId : null;
        }
        const changes: ModelChange[] = [{ kind: "phase", phase }];
        const startsNewRound = phase === "Betting" || phase === "Empty" || phase === "Idle";
        if (startsNewRound && this.dealer.length > 0) {
            changes.push({ kind: "removed", cardIds: this.dealer.map((card) => card.id) });
            this.dealer = [];
        }
        return changes;
    }

    private settleRound(event: Extract<TableEvent, { type: "round_settled" }>): ModelChange[] {
        const dealerBefore = this.dealer.map((card) => card.id);
        const dealerFaceUpBefore = new Set(this.dealer.filter((card) => card.faceUp).map((card) => card.id));
        this.dealer = event.dealer.cards.map(toCardView);
        const dealerChanges = this.diffCards(
            dealerBefore,
            this.dealer.map((card) => card.id),
            dealerFaceUpBefore,
            this.dealer.filter((card) => card.faceUp).map((card) => card.id),
        );
        const changes: ModelChange[] = [...dealerChanges];
        for (const seat of event.seats) {
            changes.push(...this.replaceSeat(seat));
        }
        return changes;
    }

    private seatCardIds(seatIndex: number): string[] {
        return (this.seats.get(seatIndex)?.hands ?? []).flatMap((hand) => hand.cards.map((card) => card.id));
    }

    private faceUpIds(seatIndex: number): string[] {
        return (this.seats.get(seatIndex)?.hands ?? []).flatMap((hand) =>
            hand.cards.filter((card) => card.faceUp).map((card) => card.id),
        );
    }

    private diffCards(
        before: string[],
        after: string[],
        faceUpBefore: Set<string>,
        faceUpAfter: string[],
    ): ModelChange[] {
        const previous = new Set(before);
        const next = new Set(after);
        const changes: ModelChange[] = [];
        const removed = before.filter((id) => !next.has(id));
        if (removed.length > 0) {
            changes.push({ kind: "removed", cardIds: removed });
        }
        for (const id of after.filter((candidate) => !previous.has(candidate))) {
            changes.push({ kind: "added", cardId: id, animate: false });
        }
        for (const id of faceUpAfter.filter((candidate) => previous.has(candidate) && !faceUpBefore.has(candidate))) {
            changes.push({ kind: "revealed", cardId: id });
        }
        return changes;
    }
}
