/** Directions run from this far left, below zero, to this far right. Zero is straight ahead. */
export const FARTHEST_TOSS_DIRECTION = 4;
/** Strengths run from 1, a gentle throw, to this. */
export const HARDEST_TOSS = 5;

/** How a player threw the dice. It decides how they fly for everyone, and never what they show. */
export interface Toss {
    readonly direction: number;
    readonly strength: number;
}

/** Where the hand that holds the dice is on the table, as the player sees it, in the table's own units. */
export interface HandPoint {
    readonly right: number;
    /** Away from the player. */
    readonly away: number;
    readonly timeMs: number;
}

/** Only what the hand did just before it let go is part of the throw. */
const FLICK_MS = 110;
/** A hand that slows down below this, in units a second, is putting the dice back. */
const SLOWEST_FLICK = 5;
/** A flick this fast is as hard as throws get. */
const FASTEST_FLICK = 32;
/** A finger that only trembles can be fast, but it does not get far. */
const SHORTEST_FLICK = 0.25;
/** The widest a throw can go to either side, in radians. Further round is not away from the player. */
const WIDEST_ANGLE = (65 * Math.PI) / 180;

/** Adds where the hand is now, and forgets what is too long ago to be part of a flick. */
export function followHand(trail: readonly HandPoint[], point: HandPoint): readonly HandPoint[] {
    return [...trail.filter(({ timeMs }) => point.timeMs - timeMs <= FLICK_MS), point];
}

/**
 * Reads the throw out of the hand's last moments, or returns null when the hand did not flick away from the player.
 * @param releasedAtMs When it let go. A hand that stopped first has thrown nothing.
 */
export function readFlick(trail: readonly HandPoint[], releasedAtMs: number): Toss | null {
    const recent = trail.filter(({ timeMs }) => releasedAtMs - timeMs <= FLICK_MS);
    if (recent.length < 2) {
        return null;
    }
    const [first, last] = [recent[0], recent[recent.length - 1]];
    const [right, away] = [last.right - first.right, last.away - first.away];
    const distance = Math.hypot(right, away);
    const seconds = (releasedAtMs - first.timeMs) / 1000;
    const angle = Math.atan2(right, away);
    if (distance < SHORTEST_FLICK || Math.abs(angle) > WIDEST_ANGLE || distance < SLOWEST_FLICK * seconds) {
        return null;
    }
    // Hands judge speed by how many times faster it is, not by how much.
    const speed = distance / Math.max(seconds, 0.001);
    const hardness = Math.log(speed / SLOWEST_FLICK) / Math.log(FASTEST_FLICK / SLOWEST_FLICK);
    return {
        // Adding zero turns the -0 that rounding can give into 0.
        direction: Math.round((angle / WIDEST_ANGLE) * FARTHEST_TOSS_DIRECTION) + 0,
        strength: Math.min(HARDEST_TOSS, 1 + Math.floor(hardness * HARDEST_TOSS)),
    };
}
