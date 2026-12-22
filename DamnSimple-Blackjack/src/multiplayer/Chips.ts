// src/multiplayer/Chips.ts
import {
    assertCents,
    assertWholeChips,
    centsToChips,
    CENTS_PER_CHIP,
    chipsToCents,
    requireWholeCents,
} from "../core/Money";
import { evaluateHandOutcome } from "../game/rules/HandOutcome";
import { HandForPayout, Payouts } from "../game/rules/Payouts";
import { DEFAULT_RULES_CONFIG, RulesConfig } from "../game/rules/RulesConfig";

/** Calculates the insurance stake in cents for a whole-chip bet. */
export function calculateInsuranceCents(betChips: number, config: RulesConfig = DEFAULT_RULES_CONFIG): number {
    return requireWholeCents(chipsToCents(betChips) * config.INSURANCE_BET_RATIO, "Insurance stake");
}

/**
 * Calculates a settled hand's total credit (stake plus winnings) in cents.
 * The hand's `bet` is in whole chips; the result and credit come from `evaluateHandOutcome`,
 * so online tables pay exactly what solo play pays.
 * Throws when the configured rules produce a fraction of a cent.
 */
export function calculateHandPayoutCents(
    hand: HandForPayout,
    dealerScore: number,
    dealerHasBlackjack: boolean,
    config: RulesConfig = DEFAULT_RULES_CONFIG,
): number {
    assertWholeChips(hand.bet);
    const { payout } = evaluateHandOutcome(hand, dealerScore, dealerHasBlackjack, config);
    return requireWholeCents(payout * CENTS_PER_CHIP, "Hand payout");
}

/** Calculates the total insurance payout in cents, including the returned stake. */
export function calculateInsurancePayoutCents(
    insuranceCents: number,
    dealerHasBlackjack: boolean,
    config: RulesConfig = DEFAULT_RULES_CONFIG,
): number {
    assertCents(insuranceCents);
    const payoutChips = Payouts.calculateInsurancePayout(centsToChips(insuranceCents), dealerHasBlackjack, config);
    return requireWholeCents(payoutChips * CENTS_PER_CHIP, "Insurance payout");
}
