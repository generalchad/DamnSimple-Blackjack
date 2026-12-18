// src/ui/BetChips.ts
import { Constants } from "../Constants";

/** One chip on the betting panel: what it is worth and how it is painted. */
export interface ChipDenomination {
    value: number;
    /** The chip's body. */
    face: string;
    /** The edge inserts and the ring around the value. */
    trim: string;
    /** The value printed in the middle. */
    label: string;
    /** What the chip says, when that is not its value. */
    text?: string;
}

/** The chips the betting panel offers, smallest first. A new chip is one row here. */
export const BET_CHIPS: readonly ChipDenomination[] = [
    { value: 5, face: "#D63A4A", trim: "#F4F1EA", label: "#FFFFFF" },
    { value: 25, face: "#1F8A4C", trim: "#F4F1EA", label: "#FFFFFF" },
    { value: 100, face: "#1A1A1E", trim: "#D6AA5C", label: "#FFFFFF" },
    { value: 500, face: "#7A4FC2", trim: "#F4F1EA", label: "#FFFFFF" },
];

/**
 * The chips a stake is made of on the table, smallest first. Below the panel's chips sit a
 * dollar and a half, so an all-in bet or a 3:2 payout still shows exactly.
 */
export const TABLE_CHIPS: readonly ChipDenomination[] = [
    { value: 0.5, face: "#E58FB4", trim: "#F4F1EA", label: "#FFFFFF", text: "½" },
    { value: 1, face: "#F4F1EA", trim: "#2F6DB5", label: "#1A1A1E" },
    ...BET_CHIPS,
];

/** How tall a stack of one chip grows before the next chip of that value starts a new stack. */
export const MAX_CHIPS_PER_STACK = 10;

/** A stack of chips of one value. */
export interface ChipStack {
    denomination: ChipDenomination;
    count: number;
}

/** What a chip says: its own text, or its value. */
export function chipText(denomination: ChipDenomination): string {
    return denomination.text ?? String(denomination.value);
}

/**
 * Breaks an amount into stacks of chips, largest value first, using as few chips as it can.
 * A value with more chips than one stack holds fills several stacks. Anything smaller than
 * the smallest chip is left out.
 */
export function chipStacks(
    amount: number,
    chips: readonly ChipDenomination[] = TABLE_CHIPS,
    maxPerStack: number = MAX_CHIPS_PER_STACK,
): ChipStack[] {
    // Whole cents, so 0.1 + 0.2 style float error cannot drop a chip.
    let remainingCents = Math.round(Math.max(0, amount) * 100);
    const stacks: ChipStack[] = [];
    const largestFirst = [...chips].sort((a, b) => b.value - a.value);
    for (const denomination of largestFirst) {
        const valueCents = Math.round(denomination.value * 100);
        let count = Math.floor(remainingCents / valueCents);
        remainingCents -= count * valueCents;
        while (count > 0) {
            const height = Math.min(count, maxPerStack);
            stacks.push({ denomination, count: height });
            count -= height;
        }
    }
    return stacks;
}

/** Adds a chip to the bet. The bet never passes the player's funds, so the last chip goes all in. */
export function addChip(bet: number, value: number, funds: number): number {
    return Math.max(0, Math.min(bet + value, funds));
}

/**
 * Adds a whole chip to an online bet, stopping at the whole-chip part of the balance
 * so a fractional half-chip remainder is never put into a bet.
 */
export function addWholeChip(bet: number, value: number, funds: number): number {
    return Math.max(0, Math.min(bet + value, Math.floor(funds)));
}

/** Takes a chip off the bet, stopping at an empty bet. */
export function removeChip(bet: number, value: number): number {
    return Math.max(0, bet - value);
}

/** Whether another chip would raise the bet. */
export function canAddChip(bet: number, funds: number): boolean {
    return bet < funds;
}

/** Whether the bet is one the round can start with. */
export function canConfirmBet(bet: number, funds: number): boolean {
    return bet >= Constants.MIN_BET && bet <= funds;
}
