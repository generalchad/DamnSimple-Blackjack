import { moved, Point, UP } from "../Space";

/** One puff of smoke, in metres. */
export interface Puff {
    readonly at: Point;
    readonly size: number;
    /** From 0, clear, to 1. */
    readonly thickness: number;
}

interface Drifting {
    readonly from: Point;
    readonly turn: number;
    age: number;
}

/** In seconds. */
const LIFE = 2.6;
const BETWEEN = 0.05;
/** In metres a second. */
const RISE = 0.17;
const SIZE = { first: 0.011, last: 0.085 };
const SWIRL = 0.032;
const THICKEST = 0.24;
/** After a longer pause than this, such as in a hidden tab, nothing of the old smoke is left. */
const LONGEST_PAUSE = 0.5;

/** The smoke that rises from one glowing end. Each puff stays where it was let go, whatever the cigar does then. */
export class Smoke {
    private puffs: Drifting[] = [];
    private wait = 0;
    private count = 0;

    public step(seconds: number, from: Point): readonly Puff[] {
        if (seconds > LONGEST_PAUSE) {
            this.puffs = [];
        }
        this.puffs.forEach((puff) => (puff.age += seconds));
        this.puffs = this.puffs.filter(({ age }) => age < LIFE);
        this.wait -= seconds;
        if (this.wait <= 0) {
            this.wait = BETWEEN;
            this.count += 1;
            this.puffs.push({ from, turn: this.count * 0.17, age: 0 });
        }
        return this.puffs.map(({ from: start, turn, age }) => {
            const share = age / LIFE;
            // It goes straight up at first, and curls when it slows down.
            const swirl = SWIRL * share ** 1.5;
            return {
                at: moved(
                    start,
                    [UP, RISE * age],
                    [{ x: 1, y: 0, z: 0 }, Math.sin(turn + share * 5) * swirl],
                    [{ x: 0, y: 0, z: 1 }, Math.cos(turn * 0.7 + share * 4) * swirl],
                ),
                size: SIZE.first + (SIZE.last - SIZE.first) * share,
                thickness: THICKEST * Math.min(1, share * 8) * (1 - share) ** 1.4,
            };
        });
    }
}
