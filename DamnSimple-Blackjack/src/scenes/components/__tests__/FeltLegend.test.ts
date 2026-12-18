import { DEFAULT_RULES_CONFIG, RulesConfig } from "../../../game/rules/RulesConfig";
import { buildFeltLegend } from "../FeltLegend";

function withRules(overrides: Partial<RulesConfig>): RulesConfig {
    return { ...DEFAULT_RULES_CONFIG, ...overrides };
}

describe("buildFeltLegend", () => {
    it("prints the default rules", () => {
        expect(buildFeltLegend()).toEqual({
            payout: "BLACKJACK PAYS 3 TO 2",
            dealerRule: "DEALER MUST DRAW TO 16 AND STAND ON ALL 17s",
            insurance: "INSURANCE PAYS 2 TO 1",
        });
    });

    it("prints a 6 TO 5 blackjack payout", () => {
        expect(buildFeltLegend(withRules({ BLACKJACK_PAYOUT_RATIO: 1.2 })).payout).toBe("BLACKJACK PAYS 6 TO 5");
    });

    it("prints a 1 TO 1 blackjack payout", () => {
        expect(buildFeltLegend(withRules({ BLACKJACK_PAYOUT_RATIO: 1 })).payout).toBe("BLACKJACK PAYS 1 TO 1");
    });

    it("prints the hit soft 17 dealer rule", () => {
        expect(buildFeltLegend(withRules({ DEALER_HITS_SOFT_17: true })).dealerRule).toBe("DEALER MUST HIT SOFT 17");
    });

    it("prints a non-17 dealer stand score", () => {
        expect(buildFeltLegend(withRules({ DEALER_STAND_SCORE: 16, DEALER_HITS_SOFT_17: false })).dealerRule).toBe(
            "DEALER MUST DRAW TO 15 AND STAND ON ALL 16s",
        );
        expect(buildFeltLegend(withRules({ DEALER_STAND_SCORE: 18, DEALER_HITS_SOFT_17: true })).dealerRule).toBe(
            "DEALER MUST HIT SOFT 18",
        );
    });

    it("prints the insurance payout from the rules", () => {
        expect(buildFeltLegend(withRules({ INSURANCE_PAYOUT_RATIO: 3 })).insurance).toBe("INSURANCE PAYS 3 TO 1");
    });
});
