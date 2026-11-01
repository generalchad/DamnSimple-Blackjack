// src/game/rules/__tests__/DealerRules.test.ts
import { DealerRules } from "../DealerRules";
import { DEFAULT_RULES_CONFIG, RulesConfig } from "../RulesConfig";

describe("DealerRules.shouldDealerHit", () => {
    const h17Config: RulesConfig = {
        ...DEFAULT_RULES_CONFIG,
        DEALER_HITS_SOFT_17: true,
    };

    it("hits on scores below DEALER_STAND_SCORE whether hard or soft", () => {
        expect(DealerRules.shouldDealerHit(16, false)).toBe(true);
        expect(DealerRules.shouldDealerHit(16, true)).toBe(true);
    });

    it("stands on hard 17 regardless of DEALER_HITS_SOFT_17", () => {
        expect(DealerRules.shouldDealerHit(17, false)).toBe(false);
        expect(DealerRules.shouldDealerHit(17, false, h17Config)).toBe(false);
    });

    it("stands on soft 17 by default when DEALER_HITS_SOFT_17 is false", () => {
        expect(DealerRules.shouldDealerHit(17, true)).toBe(false);
    });

    it("hits on soft 17 when DEALER_HITS_SOFT_17 is true", () => {
        expect(DealerRules.shouldDealerHit(17, true, h17Config)).toBe(true);
    });

    it("stands on scores above DEALER_STAND_SCORE whether hard or soft", () => {
        expect(DealerRules.shouldDealerHit(18, false)).toBe(false);
        expect(DealerRules.shouldDealerHit(18, true)).toBe(false);
        expect(DealerRules.shouldDealerHit(18, true, h17Config)).toBe(false);
    });
});

