// src/game/rules/__tests__/HandEvaluator.test.ts
import { Card, Rank, Suit } from "../../Card";
import { HandEvaluator } from "../HandEvaluator";

const card = (rank: Rank) => new Card(Suit.Hearts, rank);

describe("HandEvaluator.calculateScore", () => {
    it("scores a hard hand without aces", () => {
        const result = HandEvaluator.calculateScore([card(Rank.King), card(Rank.Seven)]);
        expect(result.score).toBe(17);
        expect(result.isSoft).toBe(false);
    });

    it("scores a soft ace as 11", () => {
        const result = HandEvaluator.calculateScore([card(Rank.Ace), card(Rank.Six)]);
        expect(result.score).toBe(17);
        expect(result.isSoft).toBe(true);
    });

    it("converts a soft hand to hard when exceeding 21", () => {
        const result = HandEvaluator.calculateScore([card(Rank.Ace), card(Rank.Six), card(Rank.Five)]);
        expect(result.score).toBe(12);
        expect(result.isSoft).toBe(false);
    });

    it("handles multiple aces", () => {
        const result = HandEvaluator.calculateScore([card(Rank.Ace), card(Rank.Ace)]);
        expect(result.score).toBe(12);
        expect(result.isSoft).toBe(true);
    });

    it("transitions multiple aces from soft to hard when all aces must be valued at 1", () => {
        const result = HandEvaluator.calculateScore([card(Rank.Ace), card(Rank.Ace), card(Rank.Ten)]);
        expect(result.score).toBe(12);
        expect(result.isSoft).toBe(false);
    });

    it("scores an empty hand as 0 and hard", () => {
        const result = HandEvaluator.calculateScore([]);
        expect(result.score).toBe(0);
        expect(result.isSoft).toBe(false);
    });
});

describe("HandEvaluator.isBlackjack", () => {
    it("detects Ace + King as blackjack", () => {
        expect(HandEvaluator.isBlackjack([card(Rank.Ace), card(Rank.King)])).toBe(true);
    });

    it("returns true regardless of whether Ace or ten-value card is first and regardless of isFaceUp() state", () => {
        const aceDown = card(Rank.Ace);
        aceDown.setFaceUp(false);
        const tenUp = card(Rank.Ten);
        tenUp.setFaceUp(true);
        expect(HandEvaluator.isBlackjack([aceDown, tenUp])).toBe(true);

        const kingDown = card(Rank.King);
        kingDown.setFaceUp(false);
        const aceUp = card(Rank.Ace);
        aceUp.setFaceUp(true);
        expect(HandEvaluator.isBlackjack([kingDown, aceUp])).toBe(true);
    });

    it("does not treat a three-card 21 as blackjack", () => {
        expect(HandEvaluator.isBlackjack([card(Rank.Seven), card(Rank.Seven), card(Rank.Seven)])).toBe(false);
    });
});

describe("HandEvaluator.isBust", () => {
    it("detects a bust", () => {
        expect(HandEvaluator.isBust([card(Rank.King), card(Rank.Queen), card(Rank.Five)])).toBe(true);
    });

    it("does not detect a bust for a valid hand", () => {
        expect(HandEvaluator.isBust([card(Rank.King), card(Rank.Queen)])).toBe(false);
    });
});
