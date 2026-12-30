import type { Lamp, LampRow } from "./CabinetLayout";

/** What the machine is doing, which its lamps show. */
export type LampMood = "waiting" | "turning" | "winning";

/** How long a win is celebrated, in seconds. */
export const CELEBRATION = 5;
/** Lit in every third lamp, a row seems to run along. */
const CHASE = 3;
/** How many lamps a chase moves on in a second. No lamp may light up more than three times in a second. */
const CHASE_SPEED: Readonly<Record<LampMood, number>> = { waiting: 3, turning: 8, winning: 8.4 };
const DIM = 0.12;
/** While nobody plays, each lamp glints once in a while, at a moment of its own. */
const TWINKLE = { seconds: 5.2, length: 0.45 };

/** A number from 0 to 1 that looks random and is always the same for a lamp. */
function scattered(index: number): number {
    const wave = Math.sin(index * 127.1 + 11.7) * 43758.5453;
    return wave - Math.floor(wave);
}

/** How bright a lamp of a running row is: bright as it lights up, and then fading. */
function chasing(index: number, seconds: number, mood: LampMood): number {
    const at = index - seconds * CHASE_SPEED[mood];
    const behind = (((-at % CHASE) + CHASE) % CHASE) / CHASE;
    return DIM + (1 - DIM) * (1 - behind) ** 1.6;
}

function twinkling(index: number, seconds: number): number {
    const at = (((seconds / TWINKLE.seconds + scattered(index)) % 1) * TWINKLE.seconds) / TWINKLE.length;
    return 0.3 + 0.7 * (at < 1 ? Math.sin(at * Math.PI) ** 2 : 0);
}

const RUNS_WHILE_WAITING: Readonly<Record<LampRow, boolean>> = { marquee: true, left: false, right: false, lip: false };

/**
 * How bright a lamp is, from 0 to 1.
 * @param index Its place in its row.
 */
export function lampLight({ row }: Lamp, index: number, seconds: number, mood: LampMood): number {
    switch (mood) {
        case "waiting":
            return RUNS_WHILE_WAITING[row] ? chasing(index, seconds, mood) : twinkling(index, seconds);
        case "turning":
            return chasing(index, seconds, mood);
        case "winning":
            // All of them are bright, and the light runs round them. A swell on top of that would flash too often.
            return Math.max(chasing(index, seconds, mood), 0.5);
    }
}

/** With less motion, every lamp simply stays on. */
export const STEADY_LIGHT = 0.75;
