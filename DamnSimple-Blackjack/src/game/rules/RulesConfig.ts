// src/game/rules/RulesConfig.ts
import { Constants } from "../../Constants";

/**
 * Configurable Blackjack table rules. Contains no Babylon.js or UI dependencies.
 */
export interface RulesConfig {
    readonly DEALER_STAND_SCORE: number;
    readonly DEALER_HITS_SOFT_17: boolean;
    readonly BLACKJACK_PAYOUT_RATIO: number;
    readonly SPLIT_ACES_BLACKJACK_PAYOUT_RATIO: number;
    readonly ALLOW_DOUBLE_AFTER_SPLIT: boolean;
    readonly ALLOW_RESPLIT_ACES: boolean;
    readonly MAX_SPLIT_HANDS: number;
    readonly INSURANCE_BET_RATIO: number;
    readonly INSURANCE_PAYOUT_RATIO: number;
}

/**
 * Default Blackjack table rules populated from application Constants.
 */
export const DEFAULT_RULES_CONFIG: Readonly<RulesConfig> = Object.freeze({
    DEALER_STAND_SCORE: Constants.DEALER_STAND_SCORE,
    DEALER_HITS_SOFT_17: Constants.DEALER_HITS_SOFT_17,
    BLACKJACK_PAYOUT_RATIO: Constants.BLACKJACK_PAYOUT_RATIO,
    SPLIT_ACES_BLACKJACK_PAYOUT_RATIO: Constants.SPLIT_ACES_BLACKJACK_PAYOUT_RATIO,
    ALLOW_DOUBLE_AFTER_SPLIT: Constants.ALLOW_DOUBLE_AFTER_SPLIT,
    ALLOW_RESPLIT_ACES: Constants.ALLOW_RESPLIT_ACES,
    MAX_SPLIT_HANDS: Constants.MAX_SPLIT_HANDS,
    INSURANCE_BET_RATIO: Constants.INSURANCE_BET_RATIO,
    INSURANCE_PAYOUT_RATIO: Constants.INSURANCE_PAYOUT_RATIO,
});
