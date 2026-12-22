/** Whether a value can be a balance, a stake or a payout: a finite number that is not negative. */
export function isValidAmount(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value >= 0;
}
