import { Card, Rank, Suit } from "../Card";
import { Deck } from "../Deck";

/** Compare shoes as multisets: the order changes on every shuffle. */
function sortedCids(cards: Card[]): string[] {
    return cards.map((card) => card.getCid()).sort();
}

describe("Deck", () => {
    beforeEach(() => {
        jest.spyOn(console, "debug").mockImplementation(() => {});
        jest.spyOn(console, "info").mockImplementation(() => {});
        jest.spyOn(console, "warn").mockImplementation(() => {});
        jest.spyOn(console, "error").mockImplementation(() => {});
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it("builds 52 cards for one deck and 312 for six", () => {
        expect(new Deck().getCardsRemaining()).toBe(52);
        expect(new Deck(1).getCardsRemaining()).toBe(52);
        expect(new Deck(6).getCardsRemaining()).toBe(312);
    });

    it("builds every suit and rank once per deck", () => {
        const cards = new Deck(1).getCards();

        expect(cards).toHaveLength(52);
        expect(new Set(cards.map((card) => card.getUniqueId())).size).toBe(52);
        for (const suit of Object.values(Suit)) {
            for (const rank of Object.values(Rank)) {
                expect(cards.some((card) => card.getSuit() === suit && card.getRank() === rank)).toBe(true);
            }
        }
    });

    it("keeps the same cards after a shuffle", () => {
        const deck = new Deck(1);
        const before = deck.getCards();

        deck.shuffle();
        const after = deck.getCards();

        expect(sortedCids(after)).toEqual(sortedCids(before));
        expect(after.map((card) => card.getUniqueId()).sort()).toEqual(before.map((card) => card.getUniqueId()).sort());
    });

    it("returns a copy from getCards so callers cannot mutate the shoe", () => {
        const deck = new Deck(1);

        deck.getCards().pop();

        expect(deck.getCardsRemaining()).toBe(52);
    });

    it("reshuffles only when the shoe drops below its threshold", () => {
        const threshold = 15;
        const deck = new Deck(1, threshold);

        while (deck.getCardsRemaining() > threshold) {
            deck.drawCard();
        }
        expect(deck.getCardsRemaining()).toBe(threshold);
        expect(deck.needsShuffle()).toBe(false);

        // Reaching one below the threshold is allowed; the next draw reshuffles.
        expect(deck.drawCard()).toBeDefined();
        expect(deck.getCardsRemaining()).toBe(threshold - 1);
        expect(deck.needsShuffle()).toBe(true);

        expect(deck.drawCard()).toBeDefined();
        expect(deck.getCardsRemaining()).toBe(51);
    });

    it("deals every card before reshuffling when no threshold is given", () => {
        const deck = new Deck(1);
        const dealt = new Set(Array.from({ length: 52 }, () => deck.drawCard()?.toString()));

        expect(dealt.size).toBe(52);
        expect(deck.getCardsRemaining()).toBe(0);
        expect(deck.drawCard()).toBeDefined();
        expect(deck.getCardsRemaining()).toBe(51);
    });

    it("drawCard returns undefined when the shoe has no cards", () => {
        const deck = new Deck(0);

        expect(deck.drawCard()).toBeUndefined();
        expect(deck.getCardsRemaining()).toBe(0);
    });

    it("reset restores a full shoe with the same number of decks", () => {
        const deck = new Deck(2);
        deck.setDeckToTwos();

        deck.reset();

        expect(deck.getCardsRemaining()).toBe(104);
        expect(deck.getCards().some((card) => card.getRank() !== Rank.Two)).toBe(true);
    });

    it("setDeckToTwos fills the shoe with twos and keeps its size", () => {
        const deck = new Deck(1);
        deck.setDeckToTwos();
        const cards = deck.getCards();

        expect(cards).toHaveLength(52);
        expect(cards.every((card) => card.getRank() === Rank.Two)).toBe(true);
        expect(new Set(cards.map((card) => card.getSuit())).size).toBe(4);

        const sixDecks = new Deck(6);
        sixDecks.setDeckToTwos();
        expect(sixDecks.getCardsRemaining()).toBe(312);
        expect(sixDecks.getCards().every((card) => card.getRank() === Rank.Two)).toBe(true);
    });

    it("findAndDrawCard draws a matching rank and leaves the rest of the shoe intact", () => {
        const deck = new Deck(1);
        const before = deck.getCards();

        const card = deck.findAndDrawCard(Rank.Ace);

        expect(card).toBeDefined();
        expect(card?.getRank()).toBe(Rank.Ace);
        expect(deck.getCardsRemaining()).toBe(51);
        expect(sortedCids(deck.getCards())).toEqual(sortedCids(before.filter((other) => other !== card)));
    });

    it("findAndDrawCard matches both rank and suit", () => {
        const deck = new Deck(1);

        const card = deck.findAndDrawCard(Rank.Ten, Suit.Diamonds);

        expect(card).toBeDefined();
        expect(card?.getRank()).toBe(Rank.Ten);
        expect(card?.getSuit()).toBe(Suit.Diamonds);
        expect(deck.getCardsRemaining()).toBe(51);
    });

    it("findAndDrawCard treats an omitted rank or suit as a wildcard", () => {
        const deck = new Deck(1);

        const spade = deck.findAndDrawCard(undefined, Suit.Spades);
        expect(spade).toBeDefined();
        expect(spade?.getSuit()).toBe(Suit.Spades);

        expect(deck.findAndDrawCard()).toBeDefined();
        expect(deck.getCardsRemaining()).toBe(50);
    });

    it("findAndDrawCard returns undefined when no card matches", () => {
        const deck = new Deck(1);

        expect(deck.findAndDrawCard(Rank.Ace, Suit.Hearts)).toBeDefined();
        expect(deck.findAndDrawCard(Rank.Ace, Suit.Hearts)).toBeUndefined();
        expect(deck.getCardsRemaining()).toBe(51);
    });
});
