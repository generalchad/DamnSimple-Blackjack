import type { RandomInt } from "../core/RandomInt";

const RANGE = 2 ** 32;

/** Fair whole numbers from the browser's own source of randomness. */
export const browserRandomInt: RandomInt = (maxExclusive) => {
    // Past the last whole multiple, the remainder would favour the lower numbers.
    const limit = RANGE - (RANGE % maxExclusive);
    const drawn = new Uint32Array(1);
    do {
        crypto.getRandomValues(drawn);
    } while (drawn[0] >= limit);
    return drawn[0] % maxExclusive;
};
