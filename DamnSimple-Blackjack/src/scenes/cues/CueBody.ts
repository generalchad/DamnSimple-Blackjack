import type { FlatVector } from "../../casino/motion/FlatSurface";

export const POSTURES = [
    /** On their feet, with the cue in one hand. */
    "carry",
    /** Beside the table with the cue laid across it, pointing at the ball. */
    "ready",
    /** Down over the cue, about to shoot. */
    "down",
] as const;
export type Posture = (typeof POSTURES)[number];

/** How the tip meets the ball. */
export interface CueTip {
    /** Where it strikes, in steps from the middle of the ball. */
    readonly right: number;
    readonly up: number;
    /** How steeply the cue points down, in steps from level. */
    readonly raise: number;
}

/** The cue of somebody who has not chosen anything yet. */
export const PLAIN_CUE: { readonly pull: number; readonly tip: CueTip } = {
    pull: 0,
    tip: { right: 0, up: 0, raise: 0 },
};

/** Everything about a player that the others at the table can see. All places are in metres on the table's plan. */
export interface CueBody {
    readonly posture: Posture;
    readonly place: FlatVector;
    /** The way they look, or the way the cue points while they are down, in radians. */
    readonly heading: number;
    /** How far the cue is pulled back, from 0 to 1. */
    readonly pull: number;
    readonly tip: CueTip;
    /** Where they have put the cue ball, if they may put it somewhere. */
    readonly ball: FlatVector | null;
}

const STEPS_PER_METRE = 1000;
const STEPS_PER_RADIAN = 10_000;
const STEPS_PER_PULL = 100;
/** Farther from the table than anybody walks. */
const FARTHEST_METRES = 10;
const MOST_TIP_STEPS = 3;
const MOST_RAISE_STEPS = 5;
const LENGTH = { withoutBall: 8, withBall: 10 };

/** The difference between two headings, the short way round. */
export function turnTo(from: number, to: number): number {
    const turn = (to - from) % (2 * Math.PI);
    return turn > Math.PI ? turn - 2 * Math.PI : turn < -Math.PI ? turn + 2 * Math.PI : turn;
}

/** A body as whole numbers, to send to the others. */
export function writeBody({ posture, place, heading, pull, tip, ball }: CueBody): readonly number[] {
    const metres = (value: number): number => Math.round(value * STEPS_PER_METRE) + 0;
    return [
        POSTURES.indexOf(posture),
        metres(place.x),
        metres(place.z),
        Math.round(turnTo(0, heading) * STEPS_PER_RADIAN) + 0,
        Math.round(pull * STEPS_PER_PULL),
        tip.right,
        tip.up,
        tip.raise,
        ...(ball === null ? [] : [metres(ball.x), metres(ball.z)]),
    ];
}

/** Reads what somebody else sent, or returns null for what cannot be a body. */
export function readBody(numbers: readonly number[]): CueBody | null {
    if (numbers.length !== LENGTH.withoutBall && numbers.length !== LENGTH.withBall) {
        return null;
    }
    const [posture, x, z, heading, pull, right, up, raise, ballX, ballZ] = numbers;
    const spot = (atX: number, atZ: number): FlatVector => ({ x: atX / STEPS_PER_METRE, z: atZ / STEPS_PER_METRE });
    const ball = ballX === undefined ? null : spot(ballX, ballZ);
    const place = spot(x, z);
    const isFar = [place, ball].some((point) => point && Math.hypot(point.x, point.z) > FARTHEST_METRES);
    const isWrong =
        POSTURES[posture] === undefined ||
        isFar ||
        pull < 0 ||
        pull > STEPS_PER_PULL ||
        Math.max(Math.abs(right), Math.abs(up)) > MOST_TIP_STEPS ||
        raise < 0 ||
        raise > MOST_RAISE_STEPS;
    if (isWrong) {
        return null;
    }
    return {
        posture: POSTURES[posture],
        place,
        heading: heading / STEPS_PER_RADIAN,
        pull: pull / STEPS_PER_PULL,
        tip: { right, up, raise },
        ball,
    };
}

function between(from: number, to: number, share: number): number {
    return from + (to - from) * share;
}

/** A body on its way from one to another. */
export function blendBodies(from: CueBody, to: CueBody, share: number): CueBody {
    const isLate = share >= 0.5;
    return {
        ...(isLate ? to : from),
        place: { x: between(from.place.x, to.place.x, share), z: between(from.place.z, to.place.z, share) },
        heading: from.heading + turnTo(from.heading, to.heading) * share,
        pull: between(from.pull, to.pull, share),
    };
}

/** Shown a little late, so that there is mostly a later pose to move towards. */
const DELAY_MS = 320;

/** What somebody else at the table was last seen to do, which comes a few times a second and is shown smoothly. */
export class BodyTrail {
    private seen: { readonly body: CueBody; readonly timeMs: number }[] = [];

    public add(body: CueBody, timeMs: number): void {
        const last = this.seen.at(-1);
        // Someone who stood still sends nothing for a while, and must not seem to creep all that time.
        if (last !== undefined && timeMs - last.timeMs > DELAY_MS) {
            this.seen.push({ body: last.body, timeMs: timeMs - DELAY_MS });
        }
        this.seen.push({ body, timeMs });
    }

    /** What to show now, or null for somebody who has not been seen yet. */
    public at(timeMs: number): CueBody | null {
        const shownMs = timeMs - DELAY_MS;
        while (this.seen.length > 1 && this.seen[1].timeMs <= shownMs) {
            this.seen.shift();
        }
        const [from, to] = this.seen;
        if (from === undefined || to === undefined || shownMs <= from.timeMs) {
            return from?.body ?? null;
        }
        return blendBodies(from.body, to.body, (shownMs - from.timeMs) / (to.timeMs - from.timeMs));
    }
}
