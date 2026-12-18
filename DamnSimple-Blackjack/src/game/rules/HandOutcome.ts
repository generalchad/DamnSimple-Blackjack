// src/game/rules/HandOutcome.ts
import { GameResult } from "../GameState";
import { HandEvaluator } from "./HandEvaluator";
import { HandForPayout, Payouts } from "./Payouts";
import { DEFAULT_RULES_CONFIG, RulesConfig } from "./RulesConfig";

/** The settled result and total credit for a single player hand. */
export interface SettledHandOutcome {
    result: GameResult;
    payout: number;
}

const BLACKJACK_SCORE = 21;

function isNaturalBlackjack(hand: HandForPayout): boolean {
    return hand.isBlackjack && !hand.isSplitAces && HandEvaluator.isBlackjack(hand.cards);
}

function determineHandResult(
    hand: HandForPayout,
    playerScore: number,
    dealerScore: number,
    dealerHasBlackjack: boolean,
): GameResult {
    if (isNaturalBlackjack(hand)) {
        return dealerHasBlackjack ? GameResult.Push : GameResult.PlayerBlackjack;
    }
    // Checked before the dealer's score: a busted hand stays lost even when the dealer also busts.
    if (playerScore > BLACKJACK_SCORE) {
        return GameResult.DealerWins;
    }
    if (dealerHasBlackjack) {
        return GameResult.DealerWins;
    }
    if (dealerScore > BLACKJACK_SCORE) {
        return GameResult.PlayerWins;
    }
    if (playerScore > dealerScore) {
        return GameResult.PlayerWins;
    }
    if (playerScore < dealerScore) {
        return GameResult.DealerWins;
    }
    return GameResult.Push;
}

/**
 * Settles one player hand against the dealer: computes both the hand result and
 * the total payout (stake plus winnings) through `Payouts`.
 * @param hand The player's hand.
 * @param dealerScore The dealer's final score.
 * @param dealerHasBlackjack Whether the dealer has a natural Blackjack.
 * @param config Optional rules configuration overrides.
 */
export function evaluateHandOutcome(
    hand: HandForPayout,
    dealerScore: number,
    dealerHasBlackjack: boolean,
    config: RulesConfig = DEFAULT_RULES_CONFIG,
): SettledHandOutcome {
    const playerScore = HandEvaluator.calculateScore(hand.cards).score;
    const result = determineHandResult(hand, playerScore, dealerScore, dealerHasBlackjack);
    const payout = Payouts.calculatePayout(hand, dealerScore, dealerHasBlackjack, config);
    return { result, payout };
}

/**
 * Summarizes settled hand results into the round result. Any win makes the round
 * a win, otherwise any push makes it a push, otherwise the dealer wins.
 */
export function summarizeRoundResult(results: readonly GameResult[]): GameResult {
    if (results.some((result) => result === GameResult.PlayerWins || result === GameResult.PlayerBlackjack)) {
        return GameResult.PlayerWins;
    }
    if (results.some((result) => result === GameResult.Push)) {
        return GameResult.Push;
    }
    return GameResult.DealerWins;
}
