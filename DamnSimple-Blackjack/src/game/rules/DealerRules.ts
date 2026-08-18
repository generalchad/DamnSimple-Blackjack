// src/game/rules/DealerRules.ts
import { Constants } from "../../Constants";

/**
 * Pure dealer play rules. Contains no Babylon.js or UI dependencies.
 */
export class DealerRules {
    /**
     * Determines whether the dealer should draw another card.
     * @param score The dealer's current score.
     * @param isSoft Whether the dealer's hand is soft (contains an Ace counted as 11).
     */
    public static shouldDealerHit(score: number, isSoft: boolean): boolean {
        if (score < Constants.DEALER_STAND_SCORE) return true;
        if (score > Constants.DEALER_STAND_SCORE) return false;
        return isSoft && Constants.DEALER_HITS_SOFT_17;
    }
}
