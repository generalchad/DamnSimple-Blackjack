// src/game/rules/__tests__/Payouts.test.ts
import { Card, Rank, Suit } from "../../Card";
import { HandForPayout, Payouts } from "../Payouts";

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

    it("returns bet * 2 for split-aces 21 (not 2.5)", () => {
        const h = hand(10, [card(Rank.Ace), card(Rank.King)], { isSplitAces: true });
        expect(Payouts.calculatePayout(h, 20, false)).toBe(20);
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

    it("returns 0 on an insurance loss", () => {
        expect(Payouts.calculateInsurancePayout(5, false)).toBe(0);
    });
});
