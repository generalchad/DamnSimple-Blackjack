import { Card, Rank, Suit } from "../Card";

const cidCases: [Rank, string][] = [
    [Rank.Two, "2h"],
    [Rank.Ten, "Th"],
    [Rank.Jack, "Jh"],
    [Rank.Queen, "Qh"],
    [Rank.King, "Kh"],
    [Rank.Ace, "Ah"],
];

const textureRankCases: [Rank, number][] = [
    [Rank.Two, 2],
    [Rank.Three, 3],
    [Rank.Four, 4],
    [Rank.Five, 5],
    [Rank.Six, 6],
    [Rank.Seven, 7],
    [Rank.Eight, 8],
    [Rank.Nine, 9],
    [Rank.Ten, 10],
    [Rank.Jack, 11],
    [Rank.Queen, 12],
    [Rank.King, 13],
    [Rank.Ace, 1],
];

describe("Card", () => {
    it("starts face down with the given suit and rank", () => {
        const card = new Card(Suit.Hearts, Rank.Ace);

        expect(card.getSuit()).toBe(Suit.Hearts);
        expect(card.getRank()).toBe(Rank.Ace);
        expect(card.isFaceUp()).toBe(false);
        expect(card.toString()).toBe("A of Hearts");
    });

    it("gives each instance a unique id", () => {
        const first = new Card(Suit.Hearts, Rank.Ace);
        const second = new Card(Suit.Hearts, Rank.Ace);

        expect(first.getUniqueId()).not.toBe(second.getUniqueId());
    });

    it.each(cidCases)("builds the CardMeister cid for %s", (rank, cid) => {
        expect(new Card(Suit.Hearts, rank).getCid()).toBe(cid);
    });

    it.each(textureRankCases)("maps %s to texture rank %i", (rank, value) => {
        expect(new Card(Suit.Clubs, rank).getRankValueForTexture()).toBe(value);
    });

    it("setFaceUp changes the flag without notifying", () => {
        const card = new Card(Suit.Clubs, Rank.Five);
        const onFlip = jest.fn();
        card.setFlipCallback(onFlip);

        card.setFaceUp(true);

        expect(card.isFaceUp()).toBe(true);
        expect(onFlip).not.toHaveBeenCalled();
    });

    it("flip toggles the card and awaits its callback", async () => {
        const card = new Card(Suit.Diamonds, Rank.Seven);
        let release!: () => void;
        const pending = new Promise<void>((resolve) => {
            release = resolve;
        });
        const callback = jest.fn(() => pending);
        card.setFlipCallback(callback);

        const onResolve = jest.fn();
        const flip = card.flip();
        void flip.then(onResolve);
        expect(card.isFaceUp()).toBe(true);
        await new Promise<void>((resolve) => setImmediate(resolve));
        expect(callback).toHaveBeenCalledWith(card);
        expect(onResolve).not.toHaveBeenCalled();

        release();
        await flip;
        expect(onResolve).toHaveBeenCalledTimes(1);

        await card.flip();
        expect(card.isFaceUp()).toBe(false);
    });

    it("flip resolves when no callback is registered", async () => {
        const card = new Card(Suit.Spades, Rank.King);

        await expect(card.flip()).resolves.toBeUndefined();

        expect(card.isFaceUp()).toBe(true);
    });

    it("replaces the previous flip callback", async () => {
        const card = new Card(Suit.Hearts, Rank.Three);
        const first = jest.fn();
        const second = jest.fn();
        card.setFlipCallback(first);
        card.setFlipCallback(second);

        await card.flip();

        expect(first).not.toHaveBeenCalled();
        expect(second).toHaveBeenCalledWith(card);
    });
});
