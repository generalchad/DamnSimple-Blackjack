/** A spot on the board, in millimetres from its middle, as the player sees it. */
export interface BoardSpot {
    readonly right: number;
    readonly up: number;
}

/** What a dart scores where it sticks. */
export interface DartScore {
    readonly points: number;
    /** How many times the number counts. The bull is a double 25. A miss is 0. */
    readonly times: 0 | 1 | 2 | 3;
    /** 1 to 20, or 25 for the bull. 0 for a miss. */
    readonly number: number;
}

/** Clockwise from the top. */
export const NUMBERS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5] as const;

/** The sizes that the World Darts Federation approves, in millimetres from the middle. */
export const RINGS = {
    bull: 6.35,
    outerBull: 15.9,
    trebleInside: 99.4,
    trebleOutside: 107.4,
    doubleInside: 162,
    doubleOutside: 170,
    board: 225.5,
} as const;

/** How high the bull hangs, and how far from the board players stand, in metres. */
export const BULL_HEIGHT = 1.73;
export const THROW_DISTANCE = 2.37;

const SECTOR = (2 * Math.PI) / NUMBERS.length;
const MISS: DartScore = { points: 0, times: 0, number: 0 };

export function scoreAt({ right, up }: BoardSpot): DartScore {
    const distance = Math.sqrt(right * right + up * up);
    if (distance > RINGS.doubleOutside) {
        return MISS;
    }
    if (distance <= RINGS.outerBull) {
        const times = distance <= RINGS.bull ? 2 : 1;
        return { points: 25 * times, times, number: 25 };
    }
    const turn = Math.atan2(right, up) / SECTOR;
    const number = NUMBERS[(Math.round(turn) + NUMBERS.length) % NUMBERS.length];
    const isIn = (inside: number, outside: number): boolean => distance >= inside && distance <= outside;
    const times = isIn(RINGS.doubleInside, RINGS.doubleOutside)
        ? 2
        : isIn(RINGS.trebleInside, RINGS.trebleOutside)
          ? 3
          : 1;
    return { points: number * times, times, number };
}

/** The middle of a field, to aim at. A single is aimed at in its wider outer part. */
export function middleOf(number: number, times: 1 | 2 | 3): BoardSpot {
    if (number === 25) {
        return times === 2 ? { right: 0, up: 0 } : { right: 0, up: (RINGS.bull + RINGS.outerBull) / 2 };
    }
    const [inside, outside] = {
        1: [RINGS.trebleOutside, RINGS.doubleInside],
        2: [RINGS.doubleInside, RINGS.doubleOutside],
        3: [RINGS.trebleInside, RINGS.trebleOutside],
    }[times];
    const angle = NUMBERS.findIndex((one) => one === number) * SECTOR;
    const distance = (inside + outside) / 2;
    return { right: Math.sin(angle) * distance, up: Math.cos(angle) * distance };
}

export function nameOfScore({ points, times, number }: DartScore): string {
    if (times === 0) {
        return "Miss";
    }
    if (number === 25) {
        return times === 2 ? "Bull" : "25";
    }
    return times === 1 ? String(points) : `${times === 2 ? "Double" : "Treble"} ${number}`;
}
