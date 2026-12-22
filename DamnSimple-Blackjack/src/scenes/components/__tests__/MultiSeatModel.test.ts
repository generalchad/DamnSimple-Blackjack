import { Constants } from "../../../Constants";
import { Rank, Suit } from "../../../game/Card";
import { GameResult } from "../../../game/GameState";
import { DEFAULT_RULES_CONFIG } from "../../../game/rules/RulesConfig";
import {
    PublicCardDto,
    PublicDealerView,
    PublicHandView,
    PublicSeatView,
    PublicTableSnapshot,
    SeatStatus,
    TableEvent,
} from "../../../multiplayer/Protocol";
import { CardTarget, MultiSeatModel } from "../MultiSeatModel";
import { SEAT_CARD_SCALE, SPLIT_INDICATOR_SCALE, computeSeatAnchor, computeSeatCardTransform } from "../SeatArcLayout";

let nextSeq = 0;

function eventBase(): { seq: number; tableId: string; serverNowMs: number } {
    nextSeq += 1;
    return { seq: nextSeq, tableId: "table-1", serverNowMs: 1000 + nextSeq };
}

function faceUpCard(id: string, suit: Suit = Suit.Hearts, rank: Rank = Rank.Two): PublicCardDto {
    return { kind: "faceUp", id, suit, rank };
}

function hiddenCard(id: string): PublicCardDto {
    return { kind: "hidden", id };
}

function makeHand(handId: string, cards: PublicCardDto[], overrides: Partial<PublicHandView> = {}): PublicHandView {
    return {
        handId,
        cards,
        betChips: 10,
        score: 0,
        isSoft: false,
        result: GameResult.InProgress,
        isResolved: false,
        isBlackjack: false,
        isSplitAces: false,
        isSplitHand: false,
        payoutHalfChips: null,
        ...overrides,
    };
}

function makeSeat(
    seatIndex: number,
    hands: PublicHandView[],
    activeHandId: string | null = hands[0]?.handId ?? null,
    status: SeatStatus = "occupied",
): PublicSeatView {
    return {
        seatIndex,
        seatId: `seat-${seatIndex}`,
        label: `Seat ${seatIndex}`,
        status,
        isSittingOut: false,
        hasBetThisRound: hands.length > 0,
        passedThisRound: false,
        betChips: hands.length > 0 ? 10 : 0,
        insuranceHalfChips: 0,
        insuranceDecision: "ineligible",
        insurancePayoutHalfChips: null,
        hands,
        activeHandId,
    };
}

function makeDealer(cards: PublicCardDto[]): PublicDealerView {
    return {
        cards,
        visibleScore: 0,
        visibleIsSoft: false,
        holeCardRevealed: cards.every((card) => card.kind === "faceUp"),
    };
}

function makeSnapshot(
    maxSeats: number,
    seats: PublicSeatView[],
    dealerCards: PublicCardDto[] = [],
    shoeCardsRemaining = 100,
): PublicTableSnapshot {
    return {
        protocolVersion: 1,
        tableId: "table-1",
        maxSeats,
        seq: 1,
        phase: "Dealing",
        roundId: "round-1",
        roundNumber: 1,
        shoeCardsRemaining,
        rules: DEFAULT_RULES_CONFIG,
        dealer: makeDealer(dealerCards),
        seats,
        actingSeatIndex: null,
        actingHandId: null,
        phaseDeadlineMs: null,
        serverNowMs: 1000,
    };
}

function dealt(seatIndex: number | null, handId: string | null, card: PublicCardDto): TableEvent {
    return { ...eventBase(), type: "card_dealt", seatIndex, handId, card };
}

function targetFor(targets: Map<string, CardTarget>, cardId: string): CardTarget {
    const target = targets.get(cardId);
    if (target === undefined) {
        throw new Error(`Missing target for ${cardId}`);
    }
    return target;
}

describe("MultiSeatModel", () => {
    describe("applySnapshot", () => {
        it.each([6, 7])("keeps the same physical hands from every viewpoint at %i seats", (maxSeats) => {
            const localSeatIndex = 1;
            const localCards = [faceUpCard("local-1", Suit.Hearts, Rank.Ten), faceUpCard("local-2")];
            const neighborCards = [faceUpCard("neighbor-1", Suit.Clubs, Rank.Seven), faceUpCard("neighbor-2")];
            const seats = Array.from({ length: maxSeats }, (_, seatIndex) => {
                if (seatIndex === localSeatIndex) {
                    return makeSeat(seatIndex, [makeHand("local-hand", localCards)]);
                }
                if (seatIndex === (localSeatIndex + 1) % maxSeats) {
                    return makeSeat(seatIndex, [makeHand("neighbor-hand", neighborCards)]);
                }
                return makeSeat(seatIndex, []);
            });
            const dealerCards = [hiddenCard("hole"), faceUpCard("up", Suit.Diamonds, Rank.Ace)];
            const model = new MultiSeatModel();

            const changes = model.applySnapshot(makeSnapshot(maxSeats, seats, dealerCards, 260), localSeatIndex);

            expect(changes.some((change) => change.kind === "reset")).toBe(true);
            expect(model.maxSeats).toBe(maxSeats);
            expect(model.localSeatIndex).toBe(localSeatIndex);
            expect(model.shoeCardsRemaining).toBe(260);
            expect(model.dealer).toEqual([
                { id: "hole", suit: null, rank: null, faceUp: false },
                { id: "up", suit: Suit.Diamonds, rank: Rank.Ace, faceUp: true },
            ]);

            const anchor = computeSeatAnchor(localSeatIndex, maxSeats);
            const targets = model.computeTargets(null);
            const localTargets = localCards.map((card) => targetFor(targets, card.id));
            expect((localTargets[0].x + localTargets[1].x) / 2).toBeCloseTo(anchor.x, 10);
            expect((localTargets[0].z + localTargets[1].z) / 2).toBeCloseTo(anchor.z, 10);
            expect(localTargets[0].yawRadians).toBe(anchor.yawRadians);
            expect(localTargets[0].scale).toBe(SEAT_CARD_SCALE);
            for (let viewer = 0; viewer < maxSeats; viewer++) {
                model.applySnapshot(makeSnapshot(maxSeats, seats, dealerCards), viewer);
                expect(model.computeTargets(null)).toEqual(targets);
            }
            const neighborSlot = localSeatIndex + 1;
            neighborCards.forEach((card, cardIndex) => {
                const expected = computeSeatCardTransform({
                    visualSlot: neighborSlot,
                    maxSeats,
                    handCardCounts: [neighborCards.length],
                    activeHandIndex: 0,
                    handIndex: 0,
                    cardIndex,
                });
                const target = targetFor(targets, card.id);
                expect(target).toEqual({ ...expected, faceUp: true });
                expect(target.scale).toBeCloseTo(SEAT_CARD_SCALE, 10);
            });
        });

        it("keeps long dealer draws between the shoe and discard tray", () => {
            const model = new MultiSeatModel();
            const cards = Array.from({ length: 12 }, (_, i) => faceUpCard(String(i)));
            model.applySnapshot(makeSnapshot(7, [], cards), 0);
            const targets = model.computeTargets(null);
            for (const target of targets.values()) {
                expect(Math.abs(target.x) + Constants.CARD_WIDTH / 2).toBeLessThan(
                    Constants.DECK_POSITION_X - Constants.CARD_WIDTH / 2,
                );
            }
        });

        it("removes cards that are gone from the new snapshot", () => {
            const model = new MultiSeatModel();
            const oldSeat = makeSeat(0, [makeHand("hand-0", [faceUpCard("old-card")])]);
            model.applySnapshot(makeSnapshot(7, [oldSeat]), 0);

            const changes = model.applySnapshot(makeSnapshot(7, [makeSeat(0, [])]), 0);

            expect(model.allCardIds()).toEqual([]);
            expect(changes[0]).toEqual({ kind: "removed", cardIds: ["old-card"] });
        });
    });

    describe("applyEvent", () => {
        it("applies dealing, reveal, split, hand update, seat removal, new round, and settlement", () => {
            const model = new MultiSeatModel();
            model.applySnapshot(makeSnapshot(7, [makeSeat(0, []), makeSeat(1, [])], [], 20), 0);

            model.applyEvent(dealt(null, null, hiddenCard("hole")));
            model.applyEvent(dealt(0, "hand-0", faceUpCard("p0-1", Suit.Hearts, Rank.Eight)));
            model.applyEvent(dealt(1, "hand-1", faceUpCard("p1-1", Suit.Clubs, Rank.Nine)));
            model.applyEvent(dealt(null, null, faceUpCard("up", Suit.Spades, Rank.Seven)));
            model.applyEvent(dealt(0, "hand-0", faceUpCard("p0-2", Suit.Hearts, Rank.Eight)));
            model.applyEvent(dealt(1, "hand-1", hiddenCard("p1-hidden")));

            expect(model.shoeCardsRemaining).toBe(14);
            expect(model.dealer[0]).toEqual({ id: "hole", suit: null, rank: null, faceUp: false });
            expect(model.dealer[1]).toEqual({
                id: "up",
                suit: Suit.Spades,
                rank: Rank.Seven,
                faceUp: true,
            });

            const revealChanges = model.applyEvent({
                ...eventBase(),
                type: "dealer_hole_revealed",
                card: faceUpCard("hole", Suit.Diamonds, Rank.Ace),
            });
            expect(model.dealer[0]).toEqual({
                id: "hole",
                suit: Suit.Diamonds,
                rank: Rank.Ace,
                faceUp: true,
            });
            expect(revealChanges).toEqual([{ kind: "revealed", cardId: "hole" }]);

            model.applyEvent({
                ...eventBase(),
                type: "hand_split",
                seatIndex: 0,
                seatId: "seat-0",
                sourceHandId: "hand-0",
                newHandId: "hand-0-split",
                movedCard: faceUpCard("p0-2", Suit.Hearts, Rank.Eight),
            });

            const seatZero = model.seats.get(0)!;
            expect(seatZero.hands.map((hand) => hand.handId)).toEqual(["hand-0", "hand-0-split"]);
            expect(seatZero.hands[0].cards.map((card) => card.id)).toEqual(["p0-1"]);
            expect(seatZero.hands[1].cards.map((card) => card.id)).toEqual(["p0-2"]);

            const handUpdateChanges = model.applyEvent({
                ...eventBase(),
                type: "hand_updated",
                seatIndex: 1,
                seatId: "seat-1",
                hand: makeHand("hand-1", [
                    faceUpCard("p1-1", Suit.Clubs, Rank.Nine),
                    faceUpCard("p1-hidden", Suit.Clubs, Rank.Three),
                    faceUpCard("p1-2", Suit.Diamonds, Rank.Four),
                ]),
            });
            expect(model.seats.get(1)!.hands[0].cards).toEqual([
                { id: "p1-1", suit: Suit.Clubs, rank: Rank.Nine, faceUp: true },
                { id: "p1-hidden", suit: Suit.Clubs, rank: Rank.Three, faceUp: true },
                { id: "p1-2", suit: Suit.Diamonds, rank: Rank.Four, faceUp: true },
            ]);
            expect(handUpdateChanges).toEqual([
                { kind: "revealed", cardId: "p1-hidden" },
                { kind: "added", cardId: "p1-2", animate: false },
            ]);

            const removeChanges = model.applyEvent({
                ...eventBase(),
                type: "seat_updated",
                seat: makeSeat(1, [], null, "empty"),
            });
            expect(model.seats.has(1)).toBe(false);
            expect(removeChanges).toEqual([
                {
                    kind: "removed",
                    cardIds: ["p1-1", "p1-hidden", "p1-2"],
                },
            ]);
            expect(model.computeTargets(null).has("p1-1")).toBe(false);

            const phaseChanges = model.applyEvent({
                ...eventBase(),
                type: "phase_changed",
                phase: "Betting",
                roundId: "round-2",
                roundNumber: 2,
                phaseDeadlineMs: null,
                actingSeatIndex: null,
                actingHandId: null,
            });
            expect(model.dealer).toEqual([]);
            expect(phaseChanges).toContainEqual({ kind: "removed", cardIds: ["hole", "up"] });
            expect(phaseChanges).toContainEqual({ kind: "phase", phase: "Betting" });

            const settleChanges = model.applyEvent({
                ...eventBase(),
                type: "round_settled",
                roundId: "round-2",
                roundNumber: 2,
                dealer: makeDealer([faceUpCard("d1", Suit.Hearts, Rank.Ten), faceUpCard("d2")]),
                seats: [
                    makeSeat(0, [
                        makeHand("hand-0", [faceUpCard("p0-1", Suit.Hearts, Rank.Eight)]),
                        makeHand("hand-0-split", [faceUpCard("p0-2", Suit.Hearts, Rank.Eight)]),
                    ]),
                ],
            });

            expect(model.dealer.map((card) => card.id)).toEqual(["d1", "d2"]);
            expect(model.dealer.every((card) => card.faceUp)).toBe(true);
            expect(model.seats.get(0)!.hands.map((hand) => hand.handId)).toEqual(["hand-0", "hand-0-split"]);
            expect(settleChanges).toContainEqual({ kind: "added", cardId: "d1", animate: false });
            expect(settleChanges).toContainEqual({ kind: "added", cardId: "d2", animate: false });
        });

        it("ignores duplicate dealt cards and unknown events safely", () => {
            const model = new MultiSeatModel();
            model.applySnapshot(makeSnapshot(7, [makeSeat(0, [])], [], 10), 0);

            model.applyEvent(dealt(0, "hand-0", faceUpCard("same-card")));
            const duplicateChanges = model.applyEvent(dealt(0, "hand-0", faceUpCard("same-card")));
            const ignoredChanges = model.applyEvent({
                ...eventBase(),
                type: "bet_placed",
                seatIndex: 0,
                seatId: "seat-0",
                betChips: 20,
            });

            expect(duplicateChanges).toEqual([]);
            expect(ignoredChanges).toEqual([]);
            expect(model.shoeCardsRemaining).toBe(9);
            expect(model.seats.get(0)!.hands[0].cards).toHaveLength(1);
        });
    });

    describe("computeTargets", () => {
        const localSeatIndex = 0;
        const splitSeatIndex = 1;
        const maxSeats = 7;

        function splitModel(): MultiSeatModel {
            const model = new MultiSeatModel();
            model.applySnapshot(
                makeSnapshot(maxSeats, [
                    makeSeat(localSeatIndex, [makeHand("local-hand", [faceUpCard("local-1")])]),
                    makeSeat(splitSeatIndex, [
                        makeHand("split-a", [faceUpCard("a1"), faceUpCard("a2")]),
                        makeHand("split-b", [faceUpCard("b1"), faceUpCard("b2")]),
                    ]),
                ]),
                localSeatIndex,
            );
            return model;
        }

        it("puts a neighbour's waiting split hand in the split indicator pile when not expanded", () => {
            const model = splitModel();
            const targets = model.computeTargets(null);
            const visualSlot = splitSeatIndex;

            const expectedActive = computeSeatCardTransform({
                visualSlot,
                maxSeats,
                handCardCounts: [2, 2],
                activeHandIndex: 0,
                handIndex: 0,
                cardIndex: 0,
            });
            const expectedWaiting = computeSeatCardTransform({
                visualSlot,
                maxSeats,
                handCardCounts: [2, 2],
                activeHandIndex: 0,
                handIndex: 1,
                cardIndex: 0,
            });

            expect(targetFor(targets, "a1")).toEqual({ ...expectedActive, faceUp: true });
            expect(targetFor(targets, "b1")).toEqual({ ...expectedWaiting, faceUp: true });
            expect(targetFor(targets, "b1").scale).toBeCloseTo(SPLIT_INDICATOR_SCALE, 10);
            expect(targetFor(targets, "a1").scale).toBeCloseTo(SEAT_CARD_SCALE, 10);
        });

        it("spreads an expanded neighbour's hands apart without losing any card", () => {
            const model = splitModel();
            const normal = model.computeTargets(null);
            const expanded = model.computeTargets(splitSeatIndex);

            const ids = ["a1", "a2", "b1", "b2"];
            for (const id of ids) {
                expect(expanded.has(id)).toBe(true);
            }
            const positions = ids.map((id) => targetFor(expanded, id));
            const unique = new Set(positions.map((target) => `${target.x.toFixed(6)},${target.z.toFixed(6)}`));
            expect(unique.size).toBe(ids.length);
            expect(targetFor(expanded, "a1").scale).toBeGreaterThan(0);
            expect(targetFor(expanded, "b1").scale).toBe(targetFor(expanded, "a1").scale);

            const distance = (a: CardTarget, b: CardTarget): number => Math.hypot(a.x - b.x, a.z - b.z);
            expect(distance(targetFor(expanded, "a1"), targetFor(expanded, "a2"))).toBeGreaterThan(0.05);
            expect(distance(targetFor(expanded, "a1"), targetFor(expanded, "b1"))).toBeGreaterThan(
                distance(targetFor(normal, "a1"), targetFor(normal, "b1")) * 0.25,
            );
            expect(distance(targetFor(expanded, "a1"), targetFor(expanded, "b1"))).toBeGreaterThan(0.5);
        });

        it("supports a centre split before and after the viewer learns their own seat", () => {
            const model = new MultiSeatModel();
            const centre = makeSeat(3, [makeHand("a", [faceUpCard("left")]), makeHand("b", [faceUpCard("right")])]);
            model.applySnapshot(makeSnapshot(7, [centre]), null);
            const original = model.computeTargets(null);
            model.localSeatIndex = 3;
            expect(model.computeTargets(null)).toEqual(original);
            model.localSeatIndex = 5;
            expect(model.computeTargets(3)).not.toEqual(original);
        });

        it("does not expand the local seat", () => {
            const model = splitModel();
            expect(model.computeTargets(localSeatIndex)).toEqual(model.computeTargets(null));
        });
    });
});
