// src/game/rules/__tests__/Payouts.test.ts
import { Card, Rank, Suit } from "../../Card";
import { HandForPayout, Payouts } from "../Payouts";
import { DEFAULT_RULES_CONFIG } from "../RulesConfig";

const card = (rank: Rank) => new Card(Suit.Hearts, rank);

function hand(bet: number, cards: Card[], overrides: Partial<HandForPayout> = {}): HandForPayout {
    return { bet, cards, isBlackjack: false, isSplitAces: false, ...overrides };
}

describe("Payouts.calculatePayout", () => {
    it("returns bet * 2 on a win", () => {
        const h = hand(10, [card(Rank.King), card(Rank.Nine)]);
        expect(Payouts.calculatePayout(h, 18, false)).toBe(20);
    });

    it("returns 0 on a loss", () => {
        const h = hand(10, [card(Rank.King), card(Rank.Nine)]);
        expect(Payouts.calculatePayout(h, 20, false)).toBe(0);
    });

    it("returns bet * 1 on a push", () => {
        const h = hand(10, [card(Rank.King), card(Rank.Nine)]);
        expect(Payouts.calculatePayout(h, 19, false)).toBe(10);
    });

    it("returns bet * 2.5 on a natural blackjack", () => {
        const h = hand(10, [card(Rank.Ace), card(Rank.King)], { isBlackjack: true });
        expect(Payouts.calculatePayout(h, 20, false)).toBe(25);
    });

    it("uses a custom BLACKJACK_PAYOUT_RATIO from config on a natural blackjack", () => {
        const h = hand(10, [card(Rank.Ace), card(Rank.King)], { isBlackjack: true });
        const customConfig = { ...DEFAULT_RULES_CONFIG, BLACKJACK_PAYOUT_RATIO: 1.2 };
        expect(Payouts.calculatePayout(h, 20, false, customConfig)).toBe(22);
    });

    it("returns bet * 2 for split-aces 21 (not 2.5)", () => {
        const h = hand(10, [card(Rank.Ace), card(Rank.King)], { isSplitAces: true });
        expect(Payouts.calculatePayout(h, 20, false)).toBe(20);
    });

    it("does not pay natural blackjack ratio for split-aces 21 or 3-card 21 even when isBlackjack is true", () => {
        const splitAces = hand(10, [card(Rank.Ace), card(Rank.Ten)], { isSplitAces: true, isBlackjack: true });
        const threeCard21 = hand(10, [card(Rank.Seven), card(Rank.Seven), card(Rank.Seven)], {
            isSplitAces: false,
            isBlackjack: true,
        });
        expect(Payouts.calculatePayout(splitAces, 20, false)).toBe(20);
        expect(Payouts.calculatePayout(threeCard21, 20, false)).toBe(20);
    });

    it("applies SPLIT_ACES_BLACKJACK_PAYOUT_RATIO only to split-aces 21 and not to normal multi-card 21", () => {
        const customConfig = { ...DEFAULT_RULES_CONFIG, SPLIT_ACES_BLACKJACK_PAYOUT_RATIO: 0.5 };
        const splitAces21 = hand(100, [card(Rank.Ace), card(Rank.Ten)], { isSplitAces: true });
        const multiCard21 = hand(100, [card(Rank.Seven), card(Rank.Seven), card(Rank.Seven)], { isSplitAces: false });
        expect(Payouts.calculatePayout(splitAces21, 20, false, customConfig)).toBe(150);
        expect(Payouts.calculatePayout(multiCard21, 20, false, customConfig)).toBe(200);
    });

    it("returns bet * 2 when the dealer busts", () => {
        const h = hand(10, [card(Rank.King), card(Rank.Nine)]);
        expect(Payouts.calculatePayout(h, 25, false)).toBe(20);
    });

    it("returns 0 when the dealer has blackjack and the player does not (even with 21)", () => {
        const nineteen = hand(10, [card(Rank.King), card(Rank.Nine)]);
        const threeCardTwentyOne = hand(10, [card(Rank.Seven), card(Rank.Seven), card(Rank.Seven)]);
        expect(Payouts.calculatePayout(nineteen, 21, true)).toBe(0);
        expect(Payouts.calculatePayout(threeCardTwentyOne, 21, true)).toBe(0);
    });

    it("returns 0 when the player busts even if the dealer also busts", () => {
        const busted = hand(10, [card(Rank.King), card(Rank.Queen), card(Rank.Five)]);
        expect(Payouts.calculatePayout(busted, 25, false)).toBe(0);
    });

    it("returns a push when both have blackjack", () => {
        const h = hand(10, [card(Rank.Ace), card(Rank.King)], { isBlackjack: true });
        expect(Payouts.calculatePayout(h, 21, true)).toBe(10);
    });
});

describe("Payouts.calculateInsurancePayout", () => {
    it("returns insuranceBet * 3 on an insurance win", () => {
        expect(Payouts.calculateInsurancePayout(5, true)).toBe(15);
    });

    it("uses a custom INSURANCE_PAYOUT_RATIO from config on an insurance win", () => {
        const customConfig = { ...DEFAULT_RULES_CONFIG, INSURANCE_PAYOUT_RATIO: 3.0 };
        expect(Payouts.calculateInsurancePayout(5, true, customConfig)).toBe(20);
    });

    it("returns 0 on an insurance loss", () => {
        expect(Payouts.calculateInsurancePayout(5, false)).toBe(0);
    });
});
