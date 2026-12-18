import { Card, Rank, Suit } from "../../game/Card";
import { HandForPayout } from "../../game/rules/Payouts";
import { DEFAULT_RULES_CONFIG } from "../../game/rules/RulesConfig";
import {
    HALF_CHIPS_PER_CHIP,
    calculateHandPayoutHalfChips,
    calculateInsuranceHalfChips,
    calculateInsurancePayoutHalfChips,
    chipsToHalfChips,
    formatHalfChips,
    halfChipsToChips,
    maxWholeChipBet,
} from "../Chips";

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
    it("stores two half-chips per chip", () => {
        expect(HALF_CHIPS_PER_CHIP).toBe(2);
    });

    describe("chipsToHalfChips", () => {
        it("converts whole chips to exact half-chips", () => {
            expect(chipsToHalfChips(0)).toBe(0);
            expect(chipsToHalfChips(10)).toBe(20);
            expect(chipsToHalfChips(21)).toBe(42);
        });

        it("rejects negative and non-integer whole-chip amounts", () => {
            expect(() => chipsToHalfChips(-1)).toThrow();
            expect(() => chipsToHalfChips(10.5)).toThrow();
            expect(() => chipsToHalfChips(Number.NaN)).toThrow();
            expect(() => chipsToHalfChips(Number.POSITIVE_INFINITY)).toThrow();
        });
    });

    describe("halfChipsToChips", () => {
        it("converts integer half-chips back to chips", () => {
            expect(halfChipsToChips(0)).toBe(0);
            expect(halfChipsToChips(20)).toBe(10);
            expect(halfChipsToChips(21)).toBe(10.5);
            expect(halfChipsToChips(75)).toBe(37.5);
        });
    });

    describe("maxWholeChipBet", () => {
        it("rounds down to the largest whole-chip bet", () => {
            expect(maxWholeChipBet(21)).toBe(10);
            expect(maxWholeChipBet(20)).toBe(10);
            expect(maxWholeChipBet(1)).toBe(0);
            expect(maxWholeChipBet(0)).toBe(0);
        });

        it("never returns a negative or fractional bet", () => {
            expect(maxWholeChipBet(-5)).toBe(0);
            expect(Number.isSafeInteger(maxWholeChipBet(21))).toBe(true);
        });
    });

    describe("calculateInsuranceHalfChips", () => {
        it("uses one half-chip cost per chip for odd bets at 0.5x", () => {
            expect(calculateInsuranceHalfChips(15)).toBe(15);
            expect(calculateInsuranceHalfChips(25)).toBe(25);
            expect(calculateInsuranceHalfChips(11)).toBe(11);
        });

        it("returns exact half-chips for even bets and zero", () => {
            expect(calculateInsuranceHalfChips(10)).toBe(10);
            expect(calculateInsuranceHalfChips(0)).toBe(0);
        });

        it("uses a custom INSURANCE_BET_RATIO override", () => {
            const customConfig = { ...DEFAULT_RULES_CONFIG, INSURANCE_BET_RATIO: 0.3 };
            expect(calculateInsuranceHalfChips(5, customConfig)).toBe(3);
        });

        it("throws when the configured ratio produces a fraction smaller than a half-chip", () => {
            const customConfig = { ...DEFAULT_RULES_CONFIG, INSURANCE_BET_RATIO: 0.25 };
            expect(() => calculateInsuranceHalfChips(5, customConfig)).toThrow();
        });

        it("rejects negative and non-integer whole-chip bets", () => {
            expect(() => calculateInsuranceHalfChips(-15)).toThrow();
            expect(() => calculateInsuranceHalfChips(15.5)).toThrow();
        });
    });

    describe("calculateHandPayoutHalfChips", () => {
        it("pays odd natural blackjacks at exactly 3:2 in half-chips", () => {
            expect(calculateHandPayoutHalfChips(natural(15), 18, false)).toBe(75);
            expect(calculateHandPayoutHalfChips(natural(25), 18, false)).toBe(125);
            expect(calculateHandPayoutHalfChips(natural(11), 18, false)).toBe(55);
        });

        it("returns the stake in half-chips when a natural pushes dealer blackjack", () => {
            expect(calculateHandPayoutHalfChips(natural(15), 21, true)).toBe(30);
        });

        it("pays a normal win, push, and loss in exact half-chips", () => {
            expect(calculateHandPayoutHalfChips(hand(15, [Rank.King, Rank.Queen]), 18, false)).toBe(60);
            expect(calculateHandPayoutHalfChips(hand(11, [Rank.King, Rank.Nine]), 19, false)).toBe(22);
            expect(calculateHandPayoutHalfChips(hand(25, [Rank.King, Rank.Seven]), 20, false)).toBe(0);
        });

        it("keeps a busted hand lost when the dealer also busts", () => {
            expect(calculateHandPayoutHalfChips(hand(15, [Rank.King, Rank.Six, Rank.Nine]), 24, false)).toBe(0);
        });

        it("pays the split-aces ratio only on a split-aces 21", () => {
            const custom = { ...DEFAULT_RULES_CONFIG, SPLIT_ACES_BLACKJACK_PAYOUT_RATIO: 0.5 };
            const splitAces21 = hand(15, [Rank.Ace, Rank.King], { isSplitAces: true });
            const splitAces19 = hand(15, [Rank.Ace, Rank.Eight], { isSplitAces: true });
            expect(calculateHandPayoutHalfChips(splitAces21, 18, false)).toBe(60);
            expect(calculateHandPayoutHalfChips(splitAces21, 18, false, custom)).toBe(45);
            expect(calculateHandPayoutHalfChips(splitAces19, 18, false, custom)).toBe(60);
        });

        it("uses a custom BLACKJACK_PAYOUT_RATIO override", () => {
            const custom = { ...DEFAULT_RULES_CONFIG, BLACKJACK_PAYOUT_RATIO: 1.2 };
            expect(calculateHandPayoutHalfChips(natural(25), 18, false, custom)).toBe(110);
        });

        it("throws when the result is not an exact integer half-chip", () => {
            const custom = { ...DEFAULT_RULES_CONFIG, BLACKJACK_PAYOUT_RATIO: 1.25 };
            expect(() => calculateHandPayoutHalfChips(natural(5), 18, false, custom)).toThrow();
        });

        it("rejects negative and non-integer whole-chip bets", () => {
            expect(() => calculateHandPayoutHalfChips(hand(-15, [Rank.King, Rank.Queen]), 18, false)).toThrow();
            expect(() => calculateHandPayoutHalfChips(hand(15.5, [Rank.King, Rank.Queen]), 18, false)).toThrow();
        });
    });

    describe("calculateInsurancePayoutHalfChips", () => {
        it("pays odd insurance stakes exactly on a dealer blackjack", () => {
            expect(calculateInsurancePayoutHalfChips(15, true)).toBe(45);
            expect(calculateInsurancePayoutHalfChips(25, true)).toBe(75);
            expect(calculateInsurancePayoutHalfChips(11, true)).toBe(33);
        });

        it("returns zero when the dealer has no blackjack", () => {
            expect(calculateInsurancePayoutHalfChips(15, false)).toBe(0);
        });

        it("uses a custom INSURANCE_PAYOUT_RATIO override", () => {
            const customConfig = { ...DEFAULT_RULES_CONFIG, INSURANCE_PAYOUT_RATIO: 3 };
            expect(calculateInsurancePayoutHalfChips(15, true, customConfig)).toBe(60);
        });

        it("throws when the payout is not an exact integer half-chip", () => {
            const customConfig = { ...DEFAULT_RULES_CONFIG, INSURANCE_PAYOUT_RATIO: 2.5 };
            expect(() => calculateInsurancePayoutHalfChips(15, true, customConfig)).toThrow();
        });

        it("rejects negative and non-integer half-chip stakes", () => {
            expect(() => calculateInsurancePayoutHalfChips(-15, true)).toThrow();
            expect(() => calculateInsurancePayoutHalfChips(15.5, true)).toThrow();
        });
    });

    describe("formatHalfChips", () => {
        it("omits decimals for whole-chip amounts", () => {
            expect(formatHalfChips(0, "$")).toBe("$0");
            expect(formatHalfChips(50, "$")).toBe("$25");
            expect(formatHalfChips(42, "€")).toBe("€21");
        });

        it("shows .50 for odd half-chip amounts", () => {
            expect(formatHalfChips(1, "$")).toBe("$0.50");
            expect(formatHalfChips(21, "$")).toBe("$10.50");
            expect(formatHalfChips(51, "$")).toBe("$25.50");
            expect(formatHalfChips(75, "£")).toBe("£37.50");
        });
    });
});
