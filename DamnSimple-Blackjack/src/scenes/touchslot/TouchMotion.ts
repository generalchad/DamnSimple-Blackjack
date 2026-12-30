import type { SlotMachine, SlotSymbol } from "../../games/slots/rules/SlotMachines";
import type { SpinResult } from "../../games/slots/rules/SlotSpin";

/**
 * How the reels of a touch screen turn. They are only pictures, so they do what a machine with wheels cannot: they
 * draw back before they set off, and the last ones keep a player waiting who may be about to win free spins.
 */
export interface SpinPlan {
    /** When each reel lands, in seconds. */
    readonly lands: readonly number[];
    /** The reels that take longer, because one more symbol on them may win free spins. */
    readonly isTense: readonly boolean[];
    /** When everything is at rest. */
    readonly seconds: number;
}

const FIRST_LANDING = 0.75;
const BETWEEN_LANDINGS = 0.2;
const TENSE_WAIT = 1.1;
const SETTLE = 0.3;
const SYMBOLS_PER_SECOND = 24;
/** Before they set off, the reels draw back this far for this long. */
const DRAW_BACK = { symbols: 0.28, seconds: 0.16 };
/** A landing reel goes this far too low, and comes back. */
const OVERSHOOT = 0.2;

export function planSpin({ scatter, freeSpins }: SlotMachine, { window }: Pick<SpinResult, "window">): SpinPlan {
    const least = freeSpins === null ? Infinity : Math.min(...Object.keys(freeSpins.awards).map(Number));
    let seen = 0;
    let at = FIRST_LANDING - BETWEEN_LANDINGS;
    const reels = window.map((symbols) => {
        const isTense = seen >= least - 1;
        at += BETWEEN_LANDINGS + (isTense ? TENSE_WAIT : 0);
        seen += symbols.filter((symbol) => symbol === scatter?.symbol).length;
        return { at, isTense };
    });
    return {
        lands: reels.map((reel) => reel.at),
        isTense: reels.map((reel) => reel.isTense),
        seconds: at + SETTLE,
    };
}

function tripLength(lands: number): number {
    return Math.round(SYMBOLS_PER_SECOND * (lands - DRAW_BACK.seconds));
}

/** How many symbols a reel still has to pass, some time into the spin. It goes below zero while it lands. */
export function touchSymbolsLeft(lands: number, seconds: number): number {
    const length = tripLength(lands);
    if (seconds <= DRAW_BACK.seconds) {
        return length + DRAW_BACK.symbols * Math.sin((Math.max(0, seconds) / DRAW_BACK.seconds) * Math.PI);
    }
    if (seconds < lands) {
        return length * (1 - (seconds - DRAW_BACK.seconds) / (lands - DRAW_BACK.seconds));
    }
    const share = (seconds - lands) / SETTLE;
    return share >= 1 - 1e-6 ? 0 : -OVERSHOOT * Math.sin(share * Math.PI) * (1 - share);
}

/** The symbol some places below the top row of where a reel will land. */
export function touchSymbolAt(
    strip: readonly SlotSymbol[],
    from: number,
    to: number,
    lands: number,
    place: number,
): SlotSymbol {
    const length = tripLength(lands);
    const position = place >= length ? from + place - length : to + place;
    return strip[((position % strip.length) + strip.length) % strip.length];
}
