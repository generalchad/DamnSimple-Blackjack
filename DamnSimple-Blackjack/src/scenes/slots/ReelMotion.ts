import type { SlotSymbol } from "../../games/slots/rules/SlotMachines";

/** One reel's trip from the stop it shows to the next. A stop is the strip position on the top row. */
export interface ReelTrip {
    readonly strip: readonly SlotSymbol[];
    readonly from: number;
    readonly to: number;
}

/** How long after the start the first and the last reel land, in seconds. The others land evenly in between. */
const FIRST_LANDING = 0.85;
const LAST_LANDING = 1.75;
const SYMBOLS_PER_SECOND = 22;
/** How long a reel takes to get up to speed. */
const RUN_UP = 0.2;
/** A reel lands a little too far down, and springs back. In symbols and seconds. */
const OVERSHOOT = 0.22;
const SPRING_BACK = 0.2;

function landingTime(reel: number, reelCount: number): number {
    const share = reelCount > 1 ? reel / (reelCount - 1) : 1;
    return FIRST_LANDING + (LAST_LANDING - FIRST_LANDING) * share;
}

/** How long a whole spin moves, in seconds. */
export const SPIN_DURATION = LAST_LANDING + SPRING_BACK;

/** How many symbols a reel passes in a spin. */
function tripLength(landing: number): number {
    return Math.round(SYMBOLS_PER_SECOND * (landing - RUN_UP / 2));
}

/** How many symbols a reel still has to pass, some time into the spin. It dips below zero as the reel springs back. */
export function symbolsLeft(reel: number, reelCount: number, seconds: number): number {
    const landing = landingTime(reel, reelCount);
    const length = tripLength(landing);
    if (seconds < landing) {
        const topSpeed = length / (landing - RUN_UP / 2);
        const passed = seconds < RUN_UP ? (topSpeed * seconds ** 2) / (2 * RUN_UP) : topSpeed * (seconds - RUN_UP / 2);
        return length - passed;
    }
    if (seconds >= landing + SPRING_BACK) {
        return 0;
    }
    const spring = (seconds - landing) / SPRING_BACK;
    return -OVERSHOOT * Math.sin(Math.PI * spring) * (1 - spring);
}

/**
 * The symbol some places below the top row of where a reel will land. A strip can be any distance between two
 * stops, so the reel runs from the old stop straight into the symbols above the new one, and lands on time.
 */
export function symbolOnTrip(
    { strip, from, to }: ReelTrip,
    reel: number,
    reelCount: number,
    place: number,
): SlotSymbol {
    const length = tripLength(landingTime(reel, reelCount));
    const position = place >= length ? from + place - length : to + place;
    return strip[((position % strip.length) + strip.length) % strip.length];
}
