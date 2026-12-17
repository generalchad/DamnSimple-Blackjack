import { Card, Rank, Suit } from "../Card";
import { HandManager } from "../HandManager";
import { Constants } from "../../Constants";

describe("HandManager", () => {
    let errorSpy: jest.SpyInstance;

    beforeEach(() => {
        jest.spyOn(console, "debug").mockImplementation(() => {});
        jest.spyOn(console, "info").mockImplementation(() => {});
        jest.spyOn(console, "warn").mockImplementation(() => {});
        errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it("builds a deck with the requested number of decks", () => {
        expect(new HandManager().getCardsRemainingInDeck()).toBe(52);
        expect(new HandManager(6).getCardsRemainingInDeck()).toBe(312);
    });

    it("drawCard draws from the deck and reduces the count", () => {
        const handManager = new HandManager(1);

        expect(handManager.drawCard()).toBeDefined();

        expect(handManager.getCardsRemainingInDeck()).toBe(51);
    });

    it("getDeckCards returns a copy for inspection", () => {
        const handManager = new HandManager(1);

        handManager.getDeckCards().pop();

        expect(handManager.getCardsRemainingInDeck()).toBe(52);
    });

    it("setDeckToTwos replaces the shoe with twos", () => {
        const handManager = new HandManager(1);

        handManager.setDeckToTwos();

        const cards = handManager.getDeckCards();
        expect(cards).toHaveLength(52);
        expect(cards.every((card) => card.getRank() === Rank.Two)).toBe(true);
    });

    it("findAndDrawCard draws a matching card and then reports it missing", () => {
        const handManager = new HandManager(1);

        const card = handManager.findAndDrawCard(Rank.Ten, Suit.Diamonds);
        expect(card?.getRank()).toBe(Rank.Ten);
        expect(card?.getSuit()).toBe(Suit.Diamonds);
        expect(handManager.getCardsRemainingInDeck()).toBe(51);

        expect(handManager.findAndDrawCard(Rank.Ten, Suit.Diamonds)).toBeUndefined();
        expect(handManager.getCardsRemainingInDeck()).toBe(51);
    });

    it("refreshDeckIfNeeded refills a shoe below the reshuffle threshold", () => {
        const handManager = new HandManager(1);
        const threshold = Constants.MIN_CARDS_BEFORE_SHUFFLE;

        handManager.refreshDeckIfNeeded();
        expect(handManager.getCardsRemainingInDeck()).toBe(52);

        while (handManager.getCardsRemainingInDeck() >= threshold) {
            handManager.drawCard();
        }
        expect(handManager.getCardsRemainingInDeck()).toBe(threshold - 1);

        handManager.refreshDeckIfNeeded();
        expect(handManager.getCardsRemainingInDeck()).toBe(52);
    });

    it("forceDeckReshuffle refills the shoe and returns the new count", () => {
        const handManager = new HandManager(2);
        handManager.setDeckToTwos();
        handManager.drawCard();

        const remaining = handManager.forceDeckReshuffle();

        expect(remaining).toBe(104);
        expect(handManager.getDeckCards().some((card) => card.getRank() !== Rank.Two)).toBe(true);
    });

    it("notifies every registered flip listener when a managed card flips", async () => {
        const handManager = new HandManager(1);
        const first = jest.fn();
        const second = jest.fn();
        handManager.addCardFlipCallback("first", first);
        handManager.addCardFlipCallback("second", second);

        const card = new Card(Suit.Hearts, Rank.Nine);
        handManager.registerFlipCallback(card);
        await card.flip();

        expect(first).toHaveBeenCalledWith(card);
        expect(second).toHaveBeenCalledWith(card);

        await card.flip();
        expect(card.isFaceUp()).toBe(false);
    });

    it("waits for asynchronous listeners before the flip resolves", async () => {
        const handManager = new HandManager(1);
        let release!: () => void;
        const pending = new Promise<void>((resolve) => {
            release = resolve;
        });
        const callback = jest.fn(() => pending);
        handManager.addCardFlipCallback("slow", callback);

        const card = new Card(Suit.Clubs, Rank.Eight);
        handManager.registerFlipCallback(card);
        const onResolve = jest.fn();
        const flip = card.flip();
        void flip.then(onResolve);
        await new Promise<void>((resolve) => setImmediate(resolve));
        expect(callback).toHaveBeenCalledWith(card);
        expect(onResolve).not.toHaveBeenCalled();

        release();
        await flip;
        expect(onResolve).toHaveBeenCalledTimes(1);
    });

    it("removeCardFlipCallback stops notifying the removed listener", async () => {
        const handManager = new HandManager(1);
        const removed = jest.fn();
        const kept = jest.fn();
        handManager.addCardFlipCallback("removed", removed);
        handManager.addCardFlipCallback("kept", kept);
        handManager.removeCardFlipCallback("removed");

        const card = new Card(Suit.Diamonds, Rank.Four);
        handManager.registerFlipCallback(card);
        await card.flip();

        expect(removed).not.toHaveBeenCalled();
        expect(kept).toHaveBeenCalledWith(card);
    });

    it("logs a throwing listener and still notifies the others", async () => {
        const handManager = new HandManager(1);
        const throwing = jest.fn(() => {
            throw new Error("sync failure");
        });
        const kept = jest.fn();
        handManager.addCardFlipCallback("throwing", throwing);
        handManager.addCardFlipCallback("kept", kept);

        const card = new Card(Suit.Spades, Rank.Five);
        handManager.registerFlipCallback(card);

        await expect(card.flip()).resolves.toBeUndefined();

        expect(kept).toHaveBeenCalledWith(card);
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("'throwing'"), expect.any(Error));
    });

    it("logs a rejecting listener and still resolves the flip", async () => {
        const handManager = new HandManager(1);
        handManager.addCardFlipCallback("rejecting", () => Promise.reject(new Error("async failure")));

        const card = new Card(Suit.Spades, Rank.Six);
        handManager.registerFlipCallback(card);

        await expect(card.flip()).resolves.toBeUndefined();

        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("'rejecting'"), expect.any(Error));
    });
});
