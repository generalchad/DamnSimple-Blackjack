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
     * Gets the Blackjack point value of a single card.
     * Ace is valued at 11 (soft adjustment is handled across a hand by calculateScore),
     * face cards are valued at 10, and numeric ranks are valued at their face number.
     * @param card The card to evaluate.
     * @returns The numeric Blackjack value of the card.
     */
    public static getCardValue(card: Card): number {
        const rank = card.getRank();
        switch (rank) {
            case Rank.Ace:
                return 11;
            case Rank.Jack:
            case Rank.Queen:
            case Rank.King:
                return 10;
            default: {
                const numericRank = parseInt(rank, 10);
                return isNaN(numericRank) ? 0 : numericRank;
            }
        }
    }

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
            }
            value += HandEvaluator.getCardValue(card);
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
