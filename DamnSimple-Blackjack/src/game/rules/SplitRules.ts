// src/game/rules/SplitRules.ts
import { Card, Rank } from "../Card";
import { DEFAULT_RULES_CONFIG, RulesConfig } from "./RulesConfig";

/** Minimal hand shape needed for split rule decisions. */
export interface SplitHandLike {
    cards: Card[];
    isSplitAces: boolean;
}

/**
 * Pure functions governing when a hand may be split and how split hands behave.
 * Contains no Babylon.js or UI dependencies.
 */
export class SplitRules {
    /**
     * Determines whether a hand may be split.
     * @param handOrCards The hand or cards in the hand to split (must have exactly two cards).
     * @param funds The player's available funds.
     * @param bet The bet amount for the hand.
     * @param currentHandCount The current number of player hands.
     * @param config The rules configuration to evaluate against.
     */
    public static canSplit(
        handOrCards: Card[] | SplitHandLike,
        funds: number,
        bet: number,
        currentHandCount: number,
        config: RulesConfig = DEFAULT_RULES_CONFIG,
    ): boolean {
        const cards = Array.isArray(handOrCards) ? handOrCards : handOrCards.cards;
        const isSplitAces = Array.isArray(handOrCards) ? false : handOrCards.isSplitAces;

        if (cards.length !== 2) return false;
        if (currentHandCount >= config.MAX_SPLIT_HANDS) return false;
        if (cards[0].getRank() !== cards[1].getRank()) return false;
        if (isSplitAces && cards[0].getRank() === Rank.Ace && !config.ALLOW_RESPLIT_ACES) return false;
        if (funds < bet) return false;
        return true;
    }

    /**
     * Determines whether a hand may be doubled down.
     * @param cards The cards in the hand (must have exactly two cards).
     * @param isSplitHand Whether this hand was created by splitting a pair.
     * @param playerFunds The player's available funds.
     * @param currentBet The current bet on the hand.
     * @param config The rules configuration to evaluate against.
     */
    public static canDoubleDown(
        cards: Card[],
        isSplitHand: boolean,
        playerFunds: number,
        currentBet: number,
        config: RulesConfig = DEFAULT_RULES_CONFIG,
    ): boolean {
        if (cards.length !== 2) return false;
        if (playerFunds < currentBet) return false;
        if (isSplitHand && !config.ALLOW_DOUBLE_AFTER_SPLIT) return false;
        return true;
    }

    /**
     * Returns true if a hand should auto-stand (split Aces once they receive their second card).
     * @param hand The hand to check.
     * @param canSplitAgain Whether the hand may be split again, which leaves the player a choice.
     */
    public static shouldAutoStandAfterSplit(hand: SplitHandLike, canSplitAgain: boolean = false): boolean {
        return hand.isSplitAces && hand.cards.length >= 2 && !canSplitAgain;
    }
}
