// src/game/rules/__tests__/SplitRules.test.ts
import { Card, Rank, Suit } from "../../Card";
import { Constants } from "../../../Constants";
import { DEFAULT_RULES_CONFIG } from "../RulesConfig";
import { SplitRules } from "../SplitRules";

const card = (rank: Rank) => new Card(Suit.Hearts, rank);

describe("SplitRules.canSplit", () => {
    it("allows splitting a pair of 8s", () => {
        expect(SplitRules.canSplit([card(Rank.Eight), card(Rank.Eight)], 1000, 10, 1)).toBe(true);
    });

    it("rejects splitting non-pairs including different 10-value ranks", () => {
        expect(SplitRules.canSplit([card(Rank.Eight), card(Rank.Nine)], 1000, 10, 1)).toBe(false);
        expect(SplitRules.canSplit([card(Rank.Ten), card(Rank.King)], 1000, 10, 1)).toBe(false);
    });

    it("rejects splitting hands that do not have exactly 2 cards", () => {
        expect(SplitRules.canSplit([card(Rank.Eight)], 1000, 10, 1)).toBe(false);
        expect(SplitRules.canSplit([card(Rank.Eight), card(Rank.Eight), card(Rank.Eight)], 1000, 10, 1)).toBe(false);
    });

    it("allows splitting just below max hands and rejects when max hands reached", () => {
        expect(SplitRules.canSplit([card(Rank.Eight), card(Rank.Eight)], 1000, 10, Constants.MAX_SPLIT_HANDS - 1)).toBe(true);
        expect(SplitRules.canSplit([card(Rank.Eight), card(Rank.Eight)], 1000, 10, Constants.MAX_SPLIT_HANDS)).toBe(false);
    });

    it("allows splitting with exact funds and rejects with insufficient funds", () => {
        expect(SplitRules.canSplit([card(Rank.Eight), card(Rank.Eight)], 10, 10, 1)).toBe(true);
        expect(SplitRules.canSplit([card(Rank.Eight), card(Rank.Eight)], 5, 10, 1)).toBe(false);
    });

    it("rejects re-splitting Aces when ALLOW_RESPLIT_ACES is false", () => {
        const splitAcesHand = { cards: [card(Rank.Ace), card(Rank.Ace)], isSplitAces: true };
        expect(SplitRules.canSplit(splitAcesHand, 1000, 10, 2)).toBe(false);
    });

    it("allows re-splitting Aces when ALLOW_RESPLIT_ACES is true", () => {
        const splitAcesHand = { cards: [card(Rank.Ace), card(Rank.Ace)], isSplitAces: true };
        const config = { ...DEFAULT_RULES_CONFIG, ALLOW_RESPLIT_ACES: true };
        expect(SplitRules.canSplit(splitAcesHand, 1000, 10, 2, config)).toBe(true);
    });
});

describe("SplitRules.shouldAutoStandAfterSplit", () => {
    it("auto-stands split aces after the second card", () => {
        expect(SplitRules.shouldAutoStandAfterSplit({ cards: [card(Rank.Ace), card(Rank.Ace)], isSplitAces: true })).toBe(true);
    });

    it("does not auto-stand a non-split-aces hand or a split-aces hand with 1 card", () => {
        expect(SplitRules.shouldAutoStandAfterSplit({ cards: [card(Rank.Ace), card(Rank.Ace)], isSplitAces: false })).toBe(false);
        expect(SplitRules.shouldAutoStandAfterSplit({ cards: [card(Rank.Ace)], isSplitAces: true })).toBe(false);
    });
});
