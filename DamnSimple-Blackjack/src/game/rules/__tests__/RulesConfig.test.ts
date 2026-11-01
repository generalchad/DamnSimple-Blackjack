// src/game/rules/__tests__/RulesConfig.test.ts
import { Constants } from "../../../Constants";
import { DEFAULT_RULES_CONFIG } from "../RulesConfig";

describe("RulesConfig", () => {
    it("matches every corresponding rule constant in Constants", () => {
        expect(DEFAULT_RULES_CONFIG.DEALER_STAND_SCORE).toBe(Constants.DEALER_STAND_SCORE);
        expect(DEFAULT_RULES_CONFIG.DEALER_HITS_SOFT_17).toBe(Constants.DEALER_HITS_SOFT_17);
        expect(DEFAULT_RULES_CONFIG.BLACKJACK_PAYOUT_RATIO).toBe(Constants.BLACKJACK_PAYOUT_RATIO);
        expect(DEFAULT_RULES_CONFIG.SPLIT_ACES_BLACKJACK_PAYOUT_RATIO).toBe(
            Constants.SPLIT_ACES_BLACKJACK_PAYOUT_RATIO,
        );
        expect(DEFAULT_RULES_CONFIG.ALLOW_DOUBLE_AFTER_SPLIT).toBe(Constants.ALLOW_DOUBLE_AFTER_SPLIT);
        expect(DEFAULT_RULES_CONFIG.ALLOW_RESPLIT_ACES).toBe(Constants.ALLOW_RESPLIT_ACES);
        expect(DEFAULT_RULES_CONFIG.MAX_SPLIT_HANDS).toBe(Constants.MAX_SPLIT_HANDS);
        expect(DEFAULT_RULES_CONFIG.INSURANCE_BET_RATIO).toBe(Constants.INSURANCE_BET_RATIO);
        expect(DEFAULT_RULES_CONFIG.INSURANCE_PAYOUT_RATIO).toBe(Constants.INSURANCE_PAYOUT_RATIO);
    });

    it("is frozen and throws on mutation attempts", () => {
        expect(Object.isFrozen(DEFAULT_RULES_CONFIG)).toBe(true);
        expect(() => {
            (DEFAULT_RULES_CONFIG as { DEALER_STAND_SCORE: number }).DEALER_STAND_SCORE = 18;
        }).toThrow();
    });
});
