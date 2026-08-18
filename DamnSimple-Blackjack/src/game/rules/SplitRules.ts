// src/game/rules/SplitRules.ts
import { Card } from "../Card";
import { Constants } from "../../Constants";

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
     * @param cards The cards in the hand to split (must be exactly two).
     * @param funds The player's available funds.
     * @param bet The bet amount for the hand.
     * @param currentHandCount The current number of player hands.
     */
    public static canSplit(cards: Card[], funds: number, bet: number, currentHandCount: number): boolean {
        if (cards.length !== 2) return false;
        if (currentHandCount >= Constants.MAX_SPLIT_HANDS) return false;
        if (cards[0].getRank() !== cards[1].getRank()) return false;
        if (funds < bet) return false;
        return true;
    }

    /**
     * Returns true if the hand resulted from splitting Aces.
     * @param hand The hand to check.
     */
    public static isSplitAcesHand(hand: SplitHandLike): boolean {
        return hand.isSplitAces;
    }

    /**
     * Returns true if a hand should auto-stand (split Aces once they receive their second card).
     * @param hand The hand to check.
     */
    public static shouldAutoStandAfterSplit(hand: SplitHandLike): boolean {
        return hand.isSplitAces && hand.cards.length >= 2;
    }
}
