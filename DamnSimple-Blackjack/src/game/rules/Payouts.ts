// src/game/rules/Payouts.ts
import { Card } from "../Card";
import { Constants } from "../../Constants";
import { HandEvaluator } from "./HandEvaluator";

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
     * @returns The total amount to return to the player (0 for a loss).
     */
    public static calculatePayout(hand: HandForPayout, dealerScore: number, dealerHasBlackjack: boolean): number {
        const playerScore = HandEvaluator.calculateScore(hand.cards).score;

        if (hand.isBlackjack) {
            return dealerHasBlackjack ? hand.bet : hand.bet * (1 + Constants.BLACKJACK_PAYOUT_RATIO);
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
                ? Constants.SPLIT_ACES_BLACKJACK_PAYOUT_RATIO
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
     */
    public static calculateInsurancePayout(insuranceBet: number, dealerHasBlackjack: boolean): number {
        return dealerHasBlackjack ? insuranceBet * (1 + Constants.INSURANCE_PAYOUT_RATIO) : 0;
    }
}
