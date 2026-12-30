import type { SlotSymbol } from "../../games/slots/rules/SlotMachines";

/** One reel's trip from the stop it shows to the next. A stop is the strip position on the top row. */
export interface ReelTrip {
    readonly strip: readonly SlotSymbol[];
    readonly from: number;
    readonly to: number;
}

/**
 * How the wheels of a mechanical machine turn. The handle kicks them to their full speed, they lose a little of it on
 * the way, and then a lever catches one after the other. A wheel is heavy, so it swings to and fro before it rests.
 * The strength of the pull runs from 0 to 1 and decides only how fast and how long they turn.
 */

/** When the first and the last wheel are caught, in seconds. The others are caught evenly in between. */
const FIRST_CATCH = { weak: 0.9, strong: 1.35 };
const LAST_CATCH = { weak: 1.8, strong: 2.7 };
const SYMBOLS_PER_SECOND = { weak: 15, strong: 26 };
/** How long a wheel takes to get up to speed. */
const RUN_UP = 0.16;
/** The share of its speed that a wheel has lost when it is caught. */
const DRAG = 0.3;
/** How the wheel swings in its catch: how often in a second, and how quickly that dies away. */
const SWING = { perSecond: 7.5, fade: 13 };
const SETTLE = 0.42;

type Range = { readonly weak: number; readonly strong: number };

function between({ weak, strong }: Range, strength: number): number {
    return weak + (strong - weak) * Math.min(1, Math.max(0, strength));
}

function catchTime(reel: number, reelCount: number, strength: number): number {
    const share = reelCount > 1 ? reel / (reelCount - 1) : 1;
    const [first, last] = [between(FIRST_CATCH, strength), between(LAST_CATCH, strength)];
    return first + (last - first) * share;
}

/** How long a whole spin moves, in seconds. */
export function spinDuration(strength: number): number {
    return between(LAST_CATCH, strength) + SETTLE;
}

/** When each wheel is caught, in seconds. That is when it clunks. */
export function catchTimes(reelCount: number, strength: number): number[] {
    return Array.from({ length: reelCount }, (_, reel) => catchTime(reel, reelCount, strength));
}

/** How far a wheel would have gone at a full speed of 1, some time after the kick. */
function gone(seconds: number, caught: number): number {
    if (seconds < RUN_UP) {
        return seconds ** 2 / (2 * RUN_UP);
    }
    const turning = seconds - RUN_UP;
    return RUN_UP / 2 + turning - (DRAG * turning ** 2) / (2 * (caught - RUN_UP));
}

/** How many symbols a wheel passes in a spin. */
function tripLength(caught: number, strength: number): number {
    return Math.round(between(SYMBOLS_PER_SECOND, strength) * gone(caught, caught));
}

/** How many symbols a wheel still has to pass, some time into the spin. It goes to and fro round zero at the end. */
export function symbolsLeft(reel: number, reelCount: number, seconds: number, strength: number): number {
    const caught = catchTime(reel, reelCount, strength);
    const length = tripLength(caught, strength);
    const fullSpeed = length / gone(caught, caught);
    if (seconds < caught) {
        return length - fullSpeed * gone(seconds, caught);
    }
    const swinging = seconds - caught;
    // The two times are sums of fractions, so they can differ by a hair.
    if (swinging >= SETTLE - 1e-6) {
        return 0;
    }
    const speed = 2 * Math.PI * SWING.perSecond;
    const size = ((fullSpeed * (1 - DRAG)) / speed) * Math.exp(-SWING.fade * swinging) * (1 - swinging / SETTLE);
    return -size * Math.sin(speed * swinging);
}

/**
 * The symbol some places below the top row of where a wheel will land. A strip can be any distance between two
 * stops, so the wheel runs from the old stop straight into the symbols above the new one, and lands on time.
 */
export function symbolOnTrip(
    { strip, from, to }: ReelTrip,
    reel: number,
    reelCount: number,
    place: number,
    strength: number,
): SlotSymbol {
    const length = tripLength(catchTime(reel, reelCount, strength), strength);
    const position = place >= length ? from + place - length : to + place;
    return strip[((position % strip.length) + strip.length) % strip.length];
}
