import { Card, Rank, Suit } from "../../game/Card";
import { HandForPayout } from "../../game/rules/Payouts";
import { DEFAULT_RULES_CONFIG } from "../../game/rules/RulesConfig";
import { calculateHandPayoutCents, calculateInsuranceCents, calculateInsurancePayoutCents } from "../Chips";

function hand(bet: number, ranks: Rank[], flags: Partial<HandForPayout> = {}): HandForPayout {
    return {
        bet,
        cards: ranks.map((rank) => new Card(Suit.Spades, rank)),
        isBlackjack: false,
        isSplitAces: false,
        ...flags,
    };
}

function natural(bet: number): HandForPayout {
    return hand(bet, [Rank.Ace, Rank.King], { isBlackjack: true });
}

describe("Chips", () => {
    describe("calculateInsuranceCents", () => {
        it("costs exactly half the bet, also on odd bets", () => {
            expect(calculateInsuranceCents(15)).toBe(750);
            expect(calculateInsuranceCents(25)).toBe(1250);
            expect(calculateInsuranceCents(11)).toBe(550);
        });

        it("costs nothing on no bet", () => {
            expect(calculateInsuranceCents(10)).toBe(500);
            expect(calculateInsuranceCents(0)).toBe(0);
        });

        it("uses a custom INSURANCE_BET_RATIO override", () => {
            const customConfig = { ...DEFAULT_RULES_CONFIG, INSURANCE_BET_RATIO: 0.3 };
            expect(calculateInsuranceCents(5, customConfig)).toBe(150);
        });

        it("throws when the configured ratio produces a fraction of a cent", () => {
            const customConfig = { ...DEFAULT_RULES_CONFIG, INSURANCE_BET_RATIO: 0.001 };
            expect(() => calculateInsuranceCents(5, customConfig)).toThrow();
        });

        it("rejects negative and non-integer whole-chip bets", () => {
            expect(() => calculateInsuranceCents(-15)).toThrow();
            expect(() => calculateInsuranceCents(15.5)).toThrow();
        });
    });

    describe("calculateHandPayoutCents", () => {
        it("pays odd natural blackjacks at exactly 3:2", () => {
            expect(calculateHandPayoutCents(natural(15), 18, false)).toBe(3750);
            expect(calculateHandPayoutCents(natural(25), 18, false)).toBe(6250);
            expect(calculateHandPayoutCents(natural(11), 18, false)).toBe(2750);
        });

        it("returns the stake when a natural pushes dealer blackjack", () => {
            expect(calculateHandPayoutCents(natural(15), 21, true)).toBe(1500);
        });

        it("pays a normal win, push, and loss exactly", () => {
            expect(calculateHandPayoutCents(hand(15, [Rank.King, Rank.Queen]), 18, false)).toBe(3000);
            expect(calculateHandPayoutCents(hand(11, [Rank.King, Rank.Nine]), 19, false)).toBe(1100);
            expect(calculateHandPayoutCents(hand(25, [Rank.King, Rank.Seven]), 20, false)).toBe(0);
        });

        it("keeps a busted hand lost when the dealer also busts", () => {
            expect(calculateHandPayoutCents(hand(15, [Rank.King, Rank.Six, Rank.Nine]), 24, false)).toBe(0);
        });

        it("pays the split-aces ratio only on a split-aces 21", () => {
            const custom = { ...DEFAULT_RULES_CONFIG, SPLIT_ACES_BLACKJACK_PAYOUT_RATIO: 0.5 };
            const splitAces21 = hand(15, [Rank.Ace, Rank.King], { isSplitAces: true });
            const splitAces19 = hand(15, [Rank.Ace, Rank.Eight], { isSplitAces: true });
            expect(calculateHandPayoutCents(splitAces21, 18, false)).toBe(3000);
            expect(calculateHandPayoutCents(splitAces21, 18, false, custom)).toBe(2250);
            expect(calculateHandPayoutCents(splitAces19, 18, false, custom)).toBe(3000);
        });

        it("uses a custom BLACKJACK_PAYOUT_RATIO override", () => {
            const custom = { ...DEFAULT_RULES_CONFIG, BLACKJACK_PAYOUT_RATIO: 1.2 };
            expect(calculateHandPayoutCents(natural(25), 18, false, custom)).toBe(5500);
        });

        it("throws when the result is a fraction of a cent", () => {
            const custom = { ...DEFAULT_RULES_CONFIG, BLACKJACK_PAYOUT_RATIO: 1.2345 };
            expect(() => calculateHandPayoutCents(natural(5), 18, false, custom)).toThrow();
        });

        it("rejects negative and non-integer whole-chip bets", () => {
            expect(() => calculateHandPayoutCents(hand(-15, [Rank.King, Rank.Queen]), 18, false)).toThrow();
            expect(() => calculateHandPayoutCents(hand(15.5, [Rank.King, Rank.Queen]), 18, false)).toThrow();
        });
    });

    describe("calculateInsurancePayoutCents", () => {
        it("pays odd insurance stakes exactly on a dealer blackjack", () => {
            expect(calculateInsurancePayoutCents(750, true)).toBe(2250);
            expect(calculateInsurancePayoutCents(1250, true)).toBe(3750);
            expect(calculateInsurancePayoutCents(550, true)).toBe(1650);
        });

        it("returns zero when the dealer has no blackjack", () => {
            expect(calculateInsurancePayoutCents(750, false)).toBe(0);
        });

        it("uses a custom INSURANCE_PAYOUT_RATIO override", () => {
            const customConfig = { ...DEFAULT_RULES_CONFIG, INSURANCE_PAYOUT_RATIO: 3 };
            expect(calculateInsurancePayoutCents(750, true, customConfig)).toBe(3000);
        });

        it("throws when the payout is a fraction of a cent", () => {
            const customConfig = { ...DEFAULT_RULES_CONFIG, INSURANCE_PAYOUT_RATIO: 2.0001 };
            expect(() => calculateInsurancePayoutCents(750, true, customConfig)).toThrow();
        });

        it("rejects negative and fractional stakes", () => {
            expect(() => calculateInsurancePayoutCents(-15, true)).toThrow();
            expect(() => calculateInsurancePayoutCents(15.5, true)).toThrow();
        });
    });
});
