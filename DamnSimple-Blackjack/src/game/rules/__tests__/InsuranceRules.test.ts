// src/game/rules/__tests__/InsuranceRules.test.ts
import { Card, Rank, Suit } from "../../Card";
import { InsuranceEligibilityParams, calculateInsuranceCost, isInsuranceEligible } from "../InsuranceRules";
import { DEFAULT_RULES_CONFIG } from "../RulesConfig";

const card = (rank: Rank, faceUp: boolean = true): Card => {
    const c = new Card(Suit.Hearts, rank);
    c.setFaceUp(faceUp);
    return c;
};

function eligibleParams(overrides: Partial<InsuranceEligibilityParams> = {}): InsuranceEligibilityParams {
    return {
        playerHandCount: 1,
        activeHandIndex: 0,
        activeHandCards: [card(Rank.Ten), card(Rank.Seven)],
        dealerHand: [card(Rank.Nine, false), card(Rank.Ace)],
        offerAlreadyResolved: false,
        ...overrides,
    };
}

describe("isInsuranceEligible", () => {
    it("allows insurance when the dealer shows an Ace upcard and the player has a non-natural two-card hand", () => {
        expect(isInsuranceEligible(eligibleParams())).toBe(true);
    });

    it("rejects insurance when the dealer upcard is not an Ace", () => {
        expect(isInsuranceEligible(eligibleParams({ dealerHand: [card(Rank.Nine, false), card(Rank.King)] }))).toBe(
            false,
        );
    });

    it("rejects insurance when the dealer's Ace is face down as the hole card", () => {
        expect(isInsuranceEligible(eligibleParams({ dealerHand: [card(Rank.Ace, false), card(Rank.King)] }))).toBe(
            false,
        );
    });

    it("rejects insurance when the player has a natural Blackjack", () => {
        expect(isInsuranceEligible(eligibleParams({ activeHandCards: [card(Rank.Ace), card(Rank.King)] }))).toBe(false);
    });

    it("rejects insurance when the player has more than one hand after splitting", () => {
        expect(isInsuranceEligible(eligibleParams({ playerHandCount: 2 }))).toBe(false);
    });

    it("rejects insurance when the player's hand has more than two cards", () => {
        expect(
            isInsuranceEligible(
                eligibleParams({ activeHandCards: [card(Rank.Two), card(Rank.Three), card(Rank.Four)] }),
            ),
        ).toBe(false);
    });

    it("rejects insurance when the offer has already been resolved", () => {
        expect(isInsuranceEligible(eligibleParams({ offerAlreadyResolved: true }))).toBe(false);
    });
});

describe("calculateInsuranceCost", () => {
    it("returns half the hand bet by default", () => {
        expect(calculateInsuranceCost(20)).toBe(10);
    });

    it("uses a custom INSURANCE_BET_RATIO from config", () => {
        const customConfig = { ...DEFAULT_RULES_CONFIG, INSURANCE_BET_RATIO: 0.25 };
        expect(calculateInsuranceCost(20, customConfig)).toBe(5);
    });
});
