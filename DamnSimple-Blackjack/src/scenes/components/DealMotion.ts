import { Constants } from "../../Constants";

/** Where a dealt card is at one instant, relative to a straight slide from the deck to its place in the hand. */
export interface DealMotionSample {
    /** Fraction of the straight line covered: 0 on the deck, 1 in the hand. */
    travel: number;
    /** Height above the straight line, in world units. */
    lift: number;
    /** How far the card has turned over: 0 face down, 1 face up. A card that lands face down ignores it. */
    flip: number;
    /** Sideways swing in radians. Zero at both ends, so the card leaves and lands square. */
    yaw: number;
}

// The card turns over only while it is high in the arc, where it has room to stand on end.
const FLIP_STARTS_AT_TRAVEL = 0.15;
const FLIP_ENDS_AT_TRAVEL = 0.85;
// Above 1 the card leaves the deck fast and settles slowly, like a card flicked off a deck.
const SETTLE_POWER = 2.5;

/**
 * The shape of a deal: a quick start, an arc over the table, a turn at the top, and a soft landing.
 * @param time 0 when the card leaves the deck, 1 when it lands. Values outside that range are clamped.
 */
export function sampleDealMotion(time: number): DealMotionSample {
    const clamped = Math.min(1, Math.max(0, time));
    const travel = 1 - (1 - clamped) ** SETTLE_POWER;
    const arc = Math.sin(Math.PI * travel);
    return {
        travel,
        lift: Constants.DEAL_ARC_HEIGHT * arc,
        flip: smoothstep((travel - FLIP_STARTS_AT_TRAVEL) / (FLIP_ENDS_AT_TRAVEL - FLIP_STARTS_AT_TRAVEL)),
        yaw: Constants.DEAL_SWING_RADIANS * arc,
    };
}

function smoothstep(value: number): number {
    const x = Math.min(1, Math.max(0, value));
    return x * x * (3 - 2 * x);
}
