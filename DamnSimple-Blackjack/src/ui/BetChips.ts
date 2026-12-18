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
}

/** The chips the betting panel offers, smallest first. A new chip is one row here. */
export const BET_CHIPS: readonly ChipDenomination[] = [
    { value: 5, face: "#D63A4A", trim: "#F4F1EA", label: "#FFFFFF" },
    { value: 25, face: "#1F8A4C", trim: "#F4F1EA", label: "#FFFFFF" },
    { value: 100, face: "#1A1A1E", trim: "#D6AA5C", label: "#FFFFFF" },
    { value: 500, face: "#7A4FC2", trim: "#F4F1EA", label: "#FFFFFF" },
];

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
