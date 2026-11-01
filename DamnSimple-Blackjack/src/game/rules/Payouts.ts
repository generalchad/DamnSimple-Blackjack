// src/game/rules/Payouts.ts
import { Card } from "../Card";
import { HandEvaluator } from "./HandEvaluator";
import { DEFAULT_RULES_CONFIG, RulesConfig } from "./RulesConfig";

/** Minimal hand shape needed to compute a payout. PlayerHandInfo satisfies this structurally. */
export interface HandForPayout {
    bet: number;
    isBlackjack: boolean;
    isSplitAces: boolean;
    cards: Card[];
}

/**
 * Pure payout calculation logic. Contains no Babylon.js or UI dependencies.
 */
export class Payouts {
    /**
     * Calculates the total payout (stake + winnings) to return for a settled hand.
     * @param hand The player's hand.
     * @param dealerScore The dealer's final score.
     * @param dealerHasBlackjack Whether the dealer has a natural Blackjack.
     * @param config Optional rules configuration overrides.
     * @returns The total amount to return to the player (0 for a loss).
     */
    public static calculatePayout(
        hand: HandForPayout,
        dealerScore: number,
        dealerHasBlackjack: boolean,
        config: RulesConfig = DEFAULT_RULES_CONFIG,
    ): number {
        const playerScore = HandEvaluator.calculateScore(hand.cards).score;
        const isNaturalBlackjack = hand.isBlackjack && !hand.isSplitAces && HandEvaluator.isBlackjack(hand.cards);

        if (isNaturalBlackjack) {
            return dealerHasBlackjack ? hand.bet : hand.bet * (1 + config.BLACKJACK_PAYOUT_RATIO);
        }

        if (playerScore > 21) {
            return 0;
        }

        if (dealerHasBlackjack) {
            return 0;
        }

        if (dealerScore > 21) {
            return hand.bet * 2;
        }

        if (playerScore > dealerScore) {
            const winningsRatio = hand.isSplitAces && playerScore === 21
                ? config.SPLIT_ACES_BLACKJACK_PAYOUT_RATIO
                : 1.0;
            return hand.bet * (1 + winningsRatio);
        }

        if (playerScore < dealerScore) {
            return 0;
        }

        return hand.bet;
    }

    /**
     * Calculates the total payout (stake + winnings) for an insurance bet.
     * @param insuranceBet The amount staked on insurance.
     * @param dealerHasBlackjack Whether the dealer has a natural Blackjack.
     * @param config Optional rules configuration overrides.
     */
    public static calculateInsurancePayout(
        insuranceBet: number,
        dealerHasBlackjack: boolean,
        config: RulesConfig = DEFAULT_RULES_CONFIG,
    ): number {
        return dealerHasBlackjack ? insuranceBet * (1 + config.INSURANCE_PAYOUT_RATIO) : 0;
    }
}
