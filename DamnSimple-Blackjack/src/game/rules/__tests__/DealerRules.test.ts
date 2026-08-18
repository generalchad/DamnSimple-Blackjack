// src/game/rules/__tests__/DealerRules.test.ts
import { DealerRules } from "../DealerRules";

describe("DealerRules.shouldDealerHit", () => {
    it("hits on 16", () => {
        expect(DealerRules.shouldDealerHit(16, false)).toBe(true);
    });

    it("stands on hard 17", () => {
        expect(DealerRules.shouldDealerHit(17, false)).toBe(false);
    });

    it("stands on soft 17 when configured to", () => {
        expect(DealerRules.shouldDealerHit(17, true)).toBe(false);
    });

    it("stands on 18 and above", () => {
        expect(DealerRules.shouldDealerHit(18, false)).toBe(false);
    });
});
