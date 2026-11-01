// src/game/rules/DealerRules.ts
import { DEFAULT_RULES_CONFIG, RulesConfig } from "./RulesConfig";

/**
 * Pure dealer play rules. Contains no Babylon.js or UI dependencies.
 */
export class DealerRules {
    /**
     * Determines whether the dealer should draw another card.
     * Hits below `config.DEALER_STAND_SCORE`, stands above it, and hits on a soft
     * stand score only when `config.DEALER_HITS_SOFT_17` is enabled.
     * @param score The dealer's current score.
     * @param isSoft Whether the dealer's hand is soft (contains an Ace counted as 11).
     * @param config Optional table rules configuration (defaults to `DEFAULT_RULES_CONFIG`).
     */
    public static shouldDealerHit(
        score: number,
        isSoft: boolean,
        config: RulesConfig = DEFAULT_RULES_CONFIG
    ): boolean {
        if (score < config.DEALER_STAND_SCORE) return true;
        if (score > config.DEALER_STAND_SCORE) return false;
        return isSoft && config.DEALER_HITS_SOFT_17;
    }
}

