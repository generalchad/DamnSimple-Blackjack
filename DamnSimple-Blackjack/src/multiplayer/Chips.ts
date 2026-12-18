// src/multiplayer/Chips.ts
import { evaluateHandOutcome } from "../game/rules/HandOutcome";
import { HandForPayout, Payouts } from "../game/rules/Payouts";
import { DEFAULT_RULES_CONFIG, RulesConfig } from "../game/rules/RulesConfig";

export const HALF_CHIPS_PER_CHIP = 2;

const HALF_CHIP_DECIMAL_SUFFIX = ".50";
// Absorbs binary floating-point drift from custom ratios while still rejecting genuine fractions.
const HALF_CHIP_ROUNDING_TOLERANCE = 1e-9;

function assertWholeChipAmount(wholeChips: number): void {
    if (!Number.isSafeInteger(wholeChips) || wholeChips < 0) {
        throw new RangeError(`Expected a non-negative safe integer of whole chips, received ${wholeChips}.`);
    }
}

function assertHalfChipAmount(halfChips: number): void {
    if (!Number.isSafeInteger(halfChips) || halfChips < 0) {
        throw new RangeError(`Expected a non-negative safe integer of half-chips, received ${halfChips}.`);
    }
}

/** Converts whole chips to exact integer half-chips, rejecting fractional or negative amounts. */
export function chipsToHalfChips(wholeChips: number): number {
    assertWholeChipAmount(wholeChips);
    return wholeChips * HALF_CHIPS_PER_CHIP;
}

/** Converts integer half-chips to a chip amount that may end in `.5`. */
export function halfChipsToChips(halfChips: number): number {
    return halfChips / HALF_CHIPS_PER_CHIP;
}

/** Largest whole-chip bet the player can afford without spending a fractional half-chip. */
export function maxWholeChipBet(balanceHalfChips: number): number {
    return Math.max(0, Math.floor(balanceHalfChips / HALF_CHIPS_PER_CHIP));
}

function requireExactHalfChips(rawHalfChips: number, label: string): number {
    const rounded = Math.round(rawHalfChips);
    if (
        !Number.isSafeInteger(rounded) ||
        Math.abs(rawHalfChips - rounded) > HALF_CHIP_ROUNDING_TOLERANCE * Math.max(1, Math.abs(rawHalfChips))
    ) {
        throw new RangeError(`${label} is not an exact integer number of half-chips: ${rawHalfChips}.`);
    }
    return rounded;
}

/** Calculates the insurance stake in exact half-chips for a whole-chip bet. */
export function calculateInsuranceHalfChips(betChips: number, config: RulesConfig = DEFAULT_RULES_CONFIG): number {
    const betHalfChips = chipsToHalfChips(betChips);
    return requireExactHalfChips(betHalfChips * config.INSURANCE_BET_RATIO, "Insurance stake");
}

/**
 * Calculates a settled hand's total credit (stake plus winnings) in exact half-chips.
 * The hand's `bet` is in whole chips; the result and credit come from `evaluateHandOutcome`,
 * so online tables pay exactly what solo play pays.
 * Throws when the configured rules produce a fraction smaller than one half-chip.
 */
export function calculateHandPayoutHalfChips(
    hand: HandForPayout,
    dealerScore: number,
    dealerHasBlackjack: boolean,
    config: RulesConfig = DEFAULT_RULES_CONFIG,
): number {
    assertWholeChipAmount(hand.bet);
    const { payout } = evaluateHandOutcome(hand, dealerScore, dealerHasBlackjack, config);
    return requireExactHalfChips(payout * HALF_CHIPS_PER_CHIP, "Hand payout");
}

/** Calculates the total insurance payout in exact half-chips, including the returned stake. */
export function calculateInsurancePayoutHalfChips(
    insuranceHalfChips: number,
    dealerHasBlackjack: boolean,
    config: RulesConfig = DEFAULT_RULES_CONFIG,
): number {
    assertHalfChipAmount(insuranceHalfChips);
    const payoutChips = Payouts.calculateInsurancePayout(
        halfChipsToChips(insuranceHalfChips),
        dealerHasBlackjack,
        config,
    );
    return requireExactHalfChips(payoutChips * HALF_CHIPS_PER_CHIP, "Insurance payout");
}

/** Formats an exact half-chip amount for display, omitting `.00` on whole-chip amounts. */
export function formatHalfChips(halfChips: number, currencySign: string): string {
    assertHalfChipAmount(halfChips);
    const wholeChips = Math.floor(halfChips / HALF_CHIPS_PER_CHIP);
    const hasHalfChip = halfChips % HALF_CHIPS_PER_CHIP !== 0;
    return `${currencySign}${wholeChips}${hasHalfChip ? HALF_CHIP_DECIMAL_SUFFIX : ""}`;
}
