/**
 * Money is an integer number of cents everywhere it is stored, sent or paid, so no amount is
 * ever rounded by accident. Chips are what players bet and see.
 */
export const CENTS_PER_CHIP = 100;

/** A payout ratio kept as whole numbers: 3:2 is `{ pays: 3, per: 2 }`. */
export interface Odds {
    readonly pays: number;
    readonly per: number;
}

/** Absorbs binary drift, such as `1.1 * 100`, while still rejecting a genuine fraction of a cent. */
const CENT_ROUNDING_TOLERANCE = 1e-9;

function assertAmount(value: number, unit: string): void {
    if (!Number.isSafeInteger(value) || value < 0) {
        throw new RangeError(`Expected a non-negative safe integer of ${unit}, received ${value}.`);
    }
}

export function assertWholeChips(chips: number): void {
    assertAmount(chips, "whole chips");
}

export function assertCents(cents: number): void {
    assertAmount(cents, "cents");
}

/** Converts whole chips to cents, rejecting fractional or negative amounts. */
export function chipsToCents(wholeChips: number): number {
    assertWholeChips(wholeChips);
    return wholeChips * CENTS_PER_CHIP;
}

/** Converts cents to a chip amount that may have two decimals. */
export function centsToChips(cents: number): number {
    return cents / CENTS_PER_CHIP;
}

/** Turns a computed number of cents into an integer, throwing when it is not a whole cent. */
export function requireWholeCents(cents: number, label: string): number {
    const rounded = Math.round(cents);
    if (
        !Number.isSafeInteger(rounded) ||
        Math.abs(cents - rounded) > CENT_ROUNDING_TOLERANCE * Math.max(1, Math.abs(cents))
    ) {
        throw new RangeError(`${label} is not a whole number of cents: ${cents}.`);
    }
    return rounded;
}

/** Largest whole-chip bet a balance covers. */
export function maxWholeChipBet(balanceCents: number): number {
    return Math.max(0, Math.floor(balanceCents / CENTS_PER_CHIP));
}

/**
 * Winnings on a stake at the given odds, without the returned stake. Throws when they do not
 * come to a whole cent, so a game must decide about rounding instead of losing it silently.
 */
export function winningsAtOdds(stakeCents: number, { pays, per }: Odds): number {
    assertCents(stakeCents);
    if (!Number.isSafeInteger(pays) || !Number.isSafeInteger(per) || pays < 0 || per <= 0) {
        throw new RangeError(`Expected whole-number odds, received ${pays}:${per}.`);
    }
    const product = stakeCents * pays;
    if (!Number.isSafeInteger(product) || product % per !== 0) {
        throw new RangeError(`${stakeCents} cents at ${pays}:${per} is not a whole number of cents.`);
    }
    return product / per;
}

/** Winnings at odds that need not come to a whole cent. The house keeps the rest, as casinos do. */
export function winningsRoundedDown(stakeCents: number, odds: Odds): number {
    const rest = (stakeCents * odds.pays) % odds.per;
    return (stakeCents * odds.pays - rest) / odds.per;
}

/** Splits an amount into equal shares, giving the cents left over one each to the first shares. */
export function splitCents(amountCents: number, shares: number): number[] {
    assertCents(amountCents);
    if (!Number.isSafeInteger(shares) || shares <= 0) {
        throw new RangeError(`Expected at least one share, received ${shares}.`);
    }
    const share = Math.floor(amountCents / shares);
    const leftOver = amountCents % shares;
    return Array.from({ length: shares }, (_, index) => (index < leftOver ? share + 1 : share));
}

/** Formats a chip amount for display, rounded to the nearest cent. */
export function formatChips(chips: number, currencySign: string): string {
    // A damaged save can hold more than can be counted exactly, and must not stop the screen from being drawn.
    return formatCents(Math.min(Math.round(chips * CENTS_PER_CHIP), Number.MAX_SAFE_INTEGER), currencySign);
}

/** Formats cents for display, omitting the decimals on whole chips. */
export function formatCents(cents: number, currencySign: string): string {
    assertCents(cents);
    const chips = Math.floor(cents / CENTS_PER_CHIP);
    const remainder = cents % CENTS_PER_CHIP;
    return `${currencySign}${chips}${remainder === 0 ? "" : `.${String(remainder).padStart(2, "0")}`}`;
}
