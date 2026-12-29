/** Where the pointer was, in screen heights from the top left corner, and when. */
export interface HandMark {
    readonly x: number;
    readonly y: number;
    readonly timeMs: number;
}

/** How a throw missed what it was aimed at, in millimetres. */
export interface ThrowError {
    readonly right: number;
    readonly up: number;
}

/** Only what the hand did just before it let go is the throw. */
const FLICK_MS = 120;
/** In screen heights a second. A slower hand puts the dart back. */
const SLOWEST_FLICK = 0.45;
const SHORTEST_FLICK = 0.02;
/** A flick between these speeds is just right. */
const RIGHT_SPEEDS = { from: 0.9, to: 2.4 };
const MM_PER_DOUBLING = 38;
const MM_PER_SLANT = 70;
const LARGEST_ERROR = 130;

export function followHand(trail: readonly HandMark[], mark: HandMark): readonly HandMark[] {
    // One mark from before the flick has to stay, because that is where the hand aimed.
    const isRecent = ({ timeMs }: HandMark): boolean => mark.timeMs - timeMs <= FLICK_MS;
    const firstRecent = trail.findIndex(isRecent);
    return [...trail.slice(firstRecent === -1 ? -1 : Math.max(0, firstRecent - 1)), mark];
}

/** Where the hand aimed before it began to flick. */
export function aimMark(trail: readonly HandMark[]): HandMark {
    return trail[0];
}

/** Reads a throw out of the hand's last moments, or null when it did not flick up. */
export function readThrow(trail: readonly HandMark[], releasedAtMs: number): ThrowError | null {
    const recent = trail.filter(({ timeMs }) => releasedAtMs - timeMs <= FLICK_MS);
    if (recent.length < 2) {
        return null;
    }
    const [first, last] = [recent[0], recent[recent.length - 1]];
    const [right, up] = [last.x - first.x, first.y - last.y];
    const speed = up / Math.max(0.001, (releasedAtMs - first.timeMs) / 1000);
    if (up < SHORTEST_FLICK || speed < SLOWEST_FLICK) {
        return null;
    }
    const keep = (error: number): number => Math.max(-LARGEST_ERROR, Math.min(LARGEST_ERROR, error));
    const offSpeed =
        speed < RIGHT_SPEEDS.from
            ? Math.log2(speed / RIGHT_SPEEDS.from)
            : speed > RIGHT_SPEEDS.to
              ? Math.log2(speed / RIGHT_SPEEDS.to)
              : 0;
    // A few degrees off straight are nobody's fault.
    const slant = right / up;
    const offLine = Math.sign(slant) * Math.max(0, Math.abs(slant) - 0.08);
    return { right: keep(offLine * MM_PER_SLANT), up: keep(offSpeed * MM_PER_DOUBLING) };
}

/** How a hand that holds a dart sways, in millimetres. It never quite repeats itself. */
export function swayAt(seconds: number, reach: number): ThrowError {
    return {
        right: reach * (0.7 * Math.sin(seconds * 1.7) + 0.3 * Math.sin(seconds * 4.1 + 1)),
        up: reach * (0.7 * Math.sin(seconds * 2.3 + 0.6) + 0.3 * Math.sin(seconds * 3.7)),
    };
}
