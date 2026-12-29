import type { RandomInt } from "../../core/RandomInt";

/** The same numbers for the same seed, so that every run of a test plays the same games. */
export function seededRandom(seed: number): RandomInt {
    let state = seed;
    return (maxExclusive) => {
        state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
        return Math.floor((state / 2_147_483_648) * maxExclusive);
    };
}
