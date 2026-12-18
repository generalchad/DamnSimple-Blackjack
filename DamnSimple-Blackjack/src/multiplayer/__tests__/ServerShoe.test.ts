import { Rank, Suit } from "../../game/Card";
import { Constants } from "../../Constants";
import { SerializedCard, ServerShoe } from "../ServerShoe";

const card = (suit: Suit, rank: Rank): SerializedCard => ({ suit, rank });

const suits = Object.values(Suit);
const ranks = Object.values(Rank);

function makeCards(count: number): SerializedCard[] {
    const cards: SerializedCard[] = [];
    for (let i = 0; i < count; i++) {
        cards.push(card(suits[i % suits.length], ranks[i % ranks.length]));
    }
    return cards;
}

function countCard(cards: SerializedCard[], target: SerializedCard): number {
    return cards.filter((current) => current.suit === target.suit && current.rank === target.rank).length;
}

function drawAll(shoe: ServerShoe, cardsInPlay: readonly SerializedCard[] = []): SerializedCard[] {
    const drawn: SerializedCard[] = [];
    while (shoe.getRemainingCount() > 0) {
        drawn.push(shoe.draw(cardsInPlay));
    }
    return drawn;
}

describe("ServerShoe", () => {
    it("builds a fresh shuffled shoe with the configured number of decks", () => {
        const shoe = new ServerShoe({ randomInt: () => 0 });

        expect(shoe.getRemainingCount()).toBe(Constants.DEFAULT_NUM_DECKS * 52);
        expect(shoe.getReshuffleCount()).toBe(0);

        const singleDeck = new ServerShoe({ numDecks: 1, randomInt: () => 0 });
        expect(singleDeck.getRemainingCount()).toBe(52);
    });

    it("uses the injected RNG for Fisher-Yates with maxExclusive from 52 down to 2", () => {
        const randomInt = jest.fn((maxExclusive: number) => maxExclusive - 1);
        const shoe = new ServerShoe({ numDecks: 1, randomInt });

        expect(randomInt.mock.calls.map(([maxExclusive]) => maxExclusive)).toEqual(
            Array.from({ length: 51 }, (_, index) => 52 - index),
        );
        // Choosing the last index every time leaves the built order untouched, so pops start from the top.
        expect(shoe.draw([])).toEqual(card(Suit.Spades, Rank.Ace));
        expect(shoe.draw([])).toEqual(card(Suit.Spades, Rank.King));
    });

    it("changes the deal order when the injected RNG returns different indices", () => {
        const shoe = new ServerShoe({ numDecks: 1, randomInt: () => 0 });

        expect(shoe.draw([])).toEqual(card(Suit.Hearts, Rank.Two));
    });

    it("fromFixedDraws deals the supplied cards in order", () => {
        const draws = [card(Suit.Hearts, Rank.Ace), card(Suit.Spades, Rank.King), card(Suit.Diamonds, Rank.Two)];
        const randomInt = jest.fn(() => 0);
        const shoe = ServerShoe.fromFixedDraws(draws, randomInt);

        expect(shoe.getRemainingCount()).toBe(3);
        expect(randomInt).not.toHaveBeenCalled();
        expect(draws.map(() => shoe.draw([]))).toEqual(draws);
        expect(shoe.getRemainingCount()).toBe(0);
        expect(shoe.getReshuffleCount()).toBe(0);
    });

    it("fromFixedDraws uses the normal emergency refill once the fixed draws run out", () => {
        const draws = [card(Suit.Hearts, Rank.Ace)];
        const shoe = ServerShoe.fromFixedDraws(draws, () => 0, 1);

        expect(shoe.draw([])).toEqual(draws[0]);
        expect(shoe.draw([])).toBeDefined();
        expect(shoe.getReshuffleCount()).toBe(1);
        expect(shoe.getRemainingCount()).toBe(51);
    });

    describe("ensureCapacityForRound", () => {
        it("reshuffles for one bettor only below 78 remaining", () => {
            const below = new ServerShoe({ numDecks: 1, randomInt: () => 0, initialCards: makeCards(77) });
            expect(below.ensureCapacityForRound(1)).toBe(true);
            expect(below.getReshuffleCount()).toBe(1);
            expect(below.getRemainingCount()).toBe(52);

            const at = new ServerShoe({ numDecks: 1, randomInt: () => 0, initialCards: makeCards(78) });
            expect(at.ensureCapacityForRound(1)).toBe(false);
            expect(at.getReshuffleCount()).toBe(0);
            expect(at.getRemainingCount()).toBe(78);
        });

        it("reshuffles for seven bettors only below 78 remaining", () => {
            const below = new ServerShoe({ numDecks: 1, randomInt: () => 0, initialCards: makeCards(77) });
            expect(below.ensureCapacityForRound(7)).toBe(true);
            expect(below.getReshuffleCount()).toBe(1);

            const at = new ServerShoe({ numDecks: 1, randomInt: () => 0, initialCards: makeCards(78) });
            expect(at.ensureCapacityForRound(7)).toBe(false);
            expect(at.getRemainingCount()).toBe(78);
        });

        it("uses bettor count times ten when it exceeds the 78-card minimum", () => {
            const below = new ServerShoe({ numDecks: 1, randomInt: () => 0, initialCards: makeCards(79) });
            expect(below.ensureCapacityForRound(8)).toBe(true);
            expect(below.getReshuffleCount()).toBe(1);

            const at = new ServerShoe({ numDecks: 1, randomInt: () => 0, initialCards: makeCards(80) });
            expect(at.ensureCapacityForRound(8)).toBe(false);
            expect(at.getRemainingCount()).toBe(80);
        });

        it("shuffles the replacement shoe with the injected RNG", () => {
            const randomInt = jest.fn(() => 0);
            const shoe = new ServerShoe({ numDecks: 1, randomInt, initialCards: makeCards(10) });

            shoe.ensureCapacityForRound(1);

            expect(randomInt.mock.calls.length).toBe(51);
            expect(shoe.draw([])).toEqual(card(Suit.Hearts, Rank.Two));
        });
    });

    it("never reshuffles during a deal while cards remain", () => {
        const shoe = new ServerShoe({ numDecks: 1, randomInt: () => 0, initialCards: makeCards(100) });

        for (let i = 0; i < 100; i++) {
            shoe.draw([]);
            expect(shoe.getReshuffleCount()).toBe(0);
        }
        expect(shoe.getRemainingCount()).toBe(0);
        expect(shoe.getReshuffleCount()).toBe(0);
    });

    it("emergency refill subtracts cards in play as a multiset", () => {
        const aceHearts = card(Suit.Hearts, Rank.Ace);
        const kingSpades = card(Suit.Spades, Rank.King);
        const shoe = ServerShoe.fromFixedDraws([], () => 0, 1);
        const cardsInPlay = [aceHearts, aceHearts, kingSpades];

        const drawn = shoe.draw(cardsInPlay);
        const remaining = drawAll(shoe, cardsInPlay);
        const refilledCards = [drawn, ...remaining];

        expect(shoe.getReshuffleCount()).toBe(1);
        expect(refilledCards).toHaveLength(50);
        expect(countCard(refilledCards, aceHearts)).toBe(0);
        expect(countCard(refilledCards, kingSpades)).toBe(0);
    });

    it("emergency refill keeps each remaining card within the deck count", () => {
        const aceHearts = card(Suit.Hearts, Rank.Ace);
        const cardsInPlay = [aceHearts, aceHearts];
        const shoe = ServerShoe.fromFixedDraws([], () => 0, 2);

        const drawn = shoe.draw(cardsInPlay);
        const remaining = drawAll(shoe, cardsInPlay);
        const refilledCards = [drawn, ...remaining];

        expect(refilledCards).toHaveLength(104 - 2);
        expect(countCard([...refilledCards, ...cardsInPlay], aceHearts)).toBe(2);
    });

    it("serialize then deserialize draws the exact same sequence and preserves counts", () => {
        const first = new ServerShoe({
            numDecks: 2,
            randomInt: () => 0,
            initialCards: makeCards(10),
        });
        first.ensureCapacityForRound(1);
        expect(first.getReshuffleCount()).toBe(1);
        const serialized = first.serialize();
        const restored = ServerShoe.deserialize(serialized, () => 0);

        expect(restored.getRemainingCount()).toBe(first.getRemainingCount());
        expect(restored.getReshuffleCount()).toBe(first.getReshuffleCount());
        expect(restored.serialize()).toEqual(serialized);
        for (let i = 0; i < 20; i++) {
            expect(restored.draw([])).toEqual(first.draw([]));
        }
    });

    it("serialize exposes cards in draw order and returns defensive copies", () => {
        const draws = [card(Suit.Clubs, Rank.Five), card(Suit.Diamonds, Rank.Seven)];
        const shoe = ServerShoe.fromFixedDraws(draws);

        const serialized = shoe.serialize();
        expect(serialized.cards).toEqual(draws);
        serialized.cards[0].rank = Rank.Ace;

        expect(shoe.draw([])).toEqual(draws[0]);
    });
});
