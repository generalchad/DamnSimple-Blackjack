// src/game/rules/__tests__/SplitRules.test.ts
import { Card, Rank, Suit } from "../../Card";
import { SplitRules } from "../SplitRules";

const card = (rank: Rank) => new Card(Suit.Hearts, rank);

describe("SplitRules.canSplit", () => {
    it("allows splitting a pair of 8s", () => {
        expect(SplitRules.canSplit([card(Rank.Eight), card(Rank.Eight)], 1000, 10, 1)).toBe(true);
    });

    it("rejects splitting non-pairs", () => {
        expect(SplitRules.canSplit([card(Rank.Eight), card(Rank.Nine)], 1000, 10, 1)).toBe(false);
    });

    it("rejects splitting when max hands reached", () => {
        expect(SplitRules.canSplit([card(Rank.Eight), card(Rank.Eight)], 1000, 10, 4)).toBe(false);
    });

    it("rejects splitting with insufficient funds", () => {
        expect(SplitRules.canSplit([card(Rank.Eight), card(Rank.Eight)], 5, 10, 1)).toBe(false);
    });
});

describe("SplitRules.shouldAutoStandAfterSplit", () => {
    it("auto-stands split aces after the second card", () => {
        expect(SplitRules.shouldAutoStandAfterSplit({ cards: [card(Rank.Ace), card(Rank.Ace)], isSplitAces: true })).toBe(true);
    });

    it("does not auto-stand a non-split-aces hand", () => {
        expect(SplitRules.shouldAutoStandAfterSplit({ cards: [card(Rank.Ace), card(Rank.Ace)], isSplitAces: false })).toBe(false);
    });
});
