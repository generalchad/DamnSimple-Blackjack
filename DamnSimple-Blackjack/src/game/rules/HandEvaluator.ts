// src/game/rules/HandEvaluator.ts
import { Card, Rank } from "../Card";

/** The computed value of a Blackjack hand. */
export interface HandScore {
    score: number;
    isSoft: boolean;
}

/**
 * Pure functions for evaluating the value and properties of a Blackjack hand.
 * Contains no Babylon.js or UI dependencies.
 */
export class HandEvaluator {
    /**
     * Calculates the optimal value of a hand, valuing Aces as 11 or 1 as needed.
     * @param cards The cards in the hand.
     * @returns The hand's score and whether it is soft.
     */
    public static calculateScore(cards: Card[]): HandScore {
        let value = 0;
        let aceCount = 0;

        for (const card of cards) {
            if (card.getRank() === Rank.Ace) {
                aceCount++;
                value += 11;
            } else {
                value += card.getValue();
            }
        }

        while (value > 21 && aceCount > 0) {
            value -= 10;
            aceCount--;
        }

        return { score: value, isSoft: aceCount > 0 };
    }

    /**
     * Determines whether a hand is a natural Blackjack (Ace + 10-value card as the first two cards).
     * @param cards The cards in the hand.
     */
    public static isBlackjack(cards: Card[]): boolean {
        return cards.length === 2 && HandEvaluator.calculateScore(cards).score === 21;
    }

    /**
     * Determines whether a hand has busted (total value over 21).
     * @param cards The cards in the hand.
     */
    public static isBust(cards: Card[]): boolean {
        return HandEvaluator.calculateScore(cards).score > 21;
    }
}
