// src/game/rules/InsuranceRules.ts
import { Card, Rank } from "../Card";
import { HandEvaluator } from "./HandEvaluator";
import { DEFAULT_RULES_CONFIG, RulesConfig } from "./RulesConfig";

/** Table state needed to decide whether an insurance offer is eligible. */
export interface InsuranceEligibilityParams {
    playerHandCount: number;
    activeHandIndex: number;
    activeHandCards: readonly Card[];
    dealerHand: readonly Card[];
    offerAlreadyResolved: boolean;
}

/**
 * Determines whether the initial insurance offer is eligible.
 * The player must have one unresolved two-card hand that is not a natural, and the dealer must show an Ace.
 */
export function isInsuranceEligible(params: InsuranceEligibilityParams): boolean {
    const { playerHandCount, activeHandIndex, activeHandCards, dealerHand, offerAlreadyResolved } = params;

    if (offerAlreadyResolved) return false;
    if (playerHandCount !== 1) return false;
    if (activeHandIndex !== 0) return false;
    if (activeHandCards.length !== 2) return false;
    if (HandEvaluator.isBlackjack([...activeHandCards])) return false;
    if (dealerHand.length !== 2) return false;

    const dealerUpCard = dealerHand.find((card) => card.isFaceUp());
    return dealerUpCard?.getRank() === Rank.Ace;
}

/**
 * Calculates the insurance stake from the first hand's bet.
 */
export function calculateInsuranceCost(handBet: number, config: RulesConfig = DEFAULT_RULES_CONFIG): number {
    return handBet * config.INSURANCE_BET_RATIO;
}
