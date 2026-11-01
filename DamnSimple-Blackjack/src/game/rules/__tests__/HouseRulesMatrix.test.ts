// src/game/rules/__tests__/HouseRulesMatrix.test.ts
import { Card, Rank, Suit } from "../../Card";
import { DealerRules } from "../DealerRules";
import { Payouts, HandForPayout } from "../Payouts";
import { DEFAULT_RULES_CONFIG } from "../RulesConfig";
import { SplitRules } from "../SplitRules";

const card = (rank: Rank, suit: Suit = Suit.Spades): Card => new Card(suit, rank);

describe("House rules matrix", () => {
    it("toggles dealer hit behavior on soft 17 via DEALER_HITS_SOFT_17", () => {
        const hitSoft17 = { ...DEFAULT_RULES_CONFIG, DEALER_HITS_SOFT_17: true };
        const standSoft17 = { ...DEFAULT_RULES_CONFIG, DEALER_HITS_SOFT_17: false };

        expect(DealerRules.shouldDealerHit(17, true, hitSoft17)).toBe(true);
        expect(DealerRules.shouldDealerHit(17, true, standSoft17)).toBe(false);
    });

    it("toggles double down on split hands via ALLOW_DOUBLE_AFTER_SPLIT", () => {
        const twoCards = [card(Rank.Five), card(Rank.Six)];
        const allowDas = { ...DEFAULT_RULES_CONFIG, ALLOW_DOUBLE_AFTER_SPLIT: true };
        const forbidDas = { ...DEFAULT_RULES_CONFIG, ALLOW_DOUBLE_AFTER_SPLIT: false };

        expect(SplitRules.canDoubleDown(twoCards, true, 100, 10, allowDas)).toBe(true);
        expect(SplitRules.canDoubleDown(twoCards, true, 100, 10, forbidDas)).toBe(false);
    });

    it("toggles re-splitting Aces via ALLOW_RESPLIT_ACES", () => {
        const splitAcesHand = {
            cards: [card(Rank.Ace, Suit.Spades), card(Rank.Ace, Suit.Hearts)],
            isSplitAces: true,
        };
        const allowResplitAces = { ...DEFAULT_RULES_CONFIG, ALLOW_RESPLIT_ACES: true };
        const forbidResplitAces = { ...DEFAULT_RULES_CONFIG, ALLOW_RESPLIT_ACES: false };

        expect(SplitRules.canSplit(splitAcesHand, 100, 10, 2, allowResplitAces)).toBe(true);
        expect(SplitRules.canSplit(splitAcesHand, 100, 10, 2, forbidResplitAces)).toBe(false);
    });

    it("adjusts natural Blackjack payout via BLACKJACK_PAYOUT_RATIO", () => {
        const naturalHand: HandForPayout = {
            bet: 10,
            isBlackjack: true,
            isSplitAces: false,
            cards: [card(Rank.Ace), card(Rank.King)],
        };
        const threeToTwo = { ...DEFAULT_RULES_CONFIG, BLACKJACK_PAYOUT_RATIO: 1.5 };
        const sixToFive = { ...DEFAULT_RULES_CONFIG, BLACKJACK_PAYOUT_RATIO: 1.2 };

        expect(Payouts.calculatePayout(naturalHand, 18, false, threeToTwo)).toBe(25);
        expect(Payouts.calculatePayout(naturalHand, 18, false, sixToFive)).toBe(22);
    });

    it("adjusts split-Aces 21 payout via SPLIT_ACES_BLACKJACK_PAYOUT_RATIO", () => {
        const splitAces21Hand: HandForPayout = {
            bet: 10,
            isBlackjack: false,
            isSplitAces: true,
            cards: [card(Rank.Ace), card(Rank.Ten)],
        };
        const evenMoney = { ...DEFAULT_RULES_CONFIG, SPLIT_ACES_BLACKJACK_PAYOUT_RATIO: 1.0 };
        const threeToTwo = { ...DEFAULT_RULES_CONFIG, SPLIT_ACES_BLACKJACK_PAYOUT_RATIO: 1.5 };

        expect(Payouts.calculatePayout(splitAces21Hand, 18, false, evenMoney)).toBe(20);
        expect(Payouts.calculatePayout(splitAces21Hand, 18, false, threeToTwo)).toBe(25);
    });
});
