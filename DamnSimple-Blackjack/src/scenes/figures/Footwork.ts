import type { FlatVector } from "../../casino/motion/FlatSurface";
import { headingVector, turnBetween } from "../../casino/floor/FloorGeometry";
import { axesOf } from "./Skeleton";
import { between, distance, moved, Point, UP } from "./Space";

/** A foot as it is drawn. */
export interface PlacedFoot {
    readonly ankle: Point;
    readonly yaw: number;
    /** How far its toes point down, in radians. */
    readonly pitch: number;
}

interface Swing {
    readonly from: PlacedFoot;
    /** In seconds from the floor to the floor. A walk that speeds up makes it shorter. */
    lasting: number;
    rise: number;
    /** From 0 to 1. */
    share: number;
}

interface Foot {
    /** -1 for the left foot and 1 for the right one. */
    readonly side: 1 | -1;
    now: PlacedFoot;
    /** Null while it stands on the floor, where nothing moves it. */
    swing: Swing | null;
}

/** Where both feet would be if they were not on their way anywhere. */
export interface Stand {
    readonly left: Point;
    readonly right: Point;
    readonly heading: number;
}

/** Faster than the first, in metres a second, somebody walks; slower than the second, they only shift their feet. */
const GOING = { start: 0.35, stop: 0.2 };
const RUN = { from: 1.6, to: 3.2 };
/** A foot stays this much of its time on the floor ahead of the hips. */
const AHEAD = 0.46;
/** Somebody who stands takes a step when a foot is this far from where it should be, in metres. */
const OUT_OF_PLACE = { soon: 0.1, later: 0.035 };
const PATIENCE = 0.35;
/** A foot that points this far off, in radians, is as uncomfortable as one that is a metre out of place. */
const METRES_PER_TURN = 0.16;
const TOES_OUT = 0.1;
/** Somebody who is slowing down sets their foot this far ahead, as seconds of their speed, to catch themselves. */
const CATCH = 0.16;
/** The legs do not cross. */
const NARROWEST = 0.06;
/** The foot turns over the ball of the foot, which is this far ahead of the ankle and this far below it. */
const BALL = { ahead: 0.125, below: 0.05 };
const MOST_PITCH = 1.05;
const HEEL_FIRST = -0.28;
/** From here on in its step, a foot has come down. */
const LANDED = 0.999;

/** Steps to the side are this much shorter, and come sooner. */
const SHORTER_ASIDE = 0.35;

/** How somebody whose hips face a heading moves their feet. */
function gaitAt(speed: number, velocity: FlatVector, heading: number) {
    const { right } = axesOf(headingVector(heading));
    const aside = speed > 0 ? Math.abs(velocity.x * right.x + velocity.z * right.z) / speed : 0;
    const run = Math.min(1, Math.max(0, (speed - RUN.from) / (RUN.to - RUN.from)));
    const step = (0.28 + 0.23 * speed) * (1 - SHORTER_ASIDE * aside);
    /** From one footfall to the next, in seconds. */
    const period = Math.min(0.5, Math.max(0.29 - 0.05 * aside, step / speed));
    /** The share of its time that a foot is in the air. In a run, both are for a moment. */
    const inAir = 0.4 + 0.2 * run;
    return { run, period, inAir, onFloor: 2 * period * (1 - inAir), rise: 0.055 + 0.1 * run };
}

function smooth(share: number): number {
    return share ** 3 * (10 - 15 * share + 6 * share ** 2);
}

/**
 * The feet of somebody. A foot on the floor stays where it is while the body goes on over it, and takes a step when
 * the body needs it somewhere else: in turn while they walk, and one at a time when they turn round or shift.
 */
export class Footwork {
    private readonly feet: readonly [Foot, Foot];
    private isGoing = false;
    /** From 0 to 1 for a step with each foot, the left one first. */
    private phase = 0;
    private sinceStep = 0;
    private run = 0;

    constructor(stand: Stand) {
        const foot = (side: 1 | -1): Foot => ({ side, now: this.placeOf(side, stand), swing: null });
        this.feet = [foot(-1), foot(1)];
    }

    private placeOf(side: 1 | -1, { left, right, heading }: Stand): PlacedFoot {
        return { ankle: side < 0 ? left : right, yaw: heading + side * TOES_OUT, pitch: 0 };
    }

    public get isStill(): boolean {
        return !this.isGoing && this.feet.every(({ swing }) => swing === null) && this.sinceStep > 1;
    }

    /** The side of the foot that bears the weight while the other is in the air: -1, 1, or 0 for both. */
    public get bearing(): number {
        const [left, right] = this.feet;
        return (left.swing !== null ? 1 : 0) - (right.swing !== null ? 1 : 0);
    }

    /** How high a run throws the body, from -1 to 1. */
    public get bounce(): number {
        return this.isGoing ? this.run * Math.cos(4 * Math.PI * (this.phase - 0.05)) : 0;
    }

    public get running(): number {
        return this.run;
    }

    /** @param velocity How fast the body goes, in metres a second. */
    public step(seconds: number, stand: Stand, velocity: FlatVector): void {
        const speed = Math.hypot(velocity.x, velocity.z);
        const wasGoing = this.isGoing;
        this.isGoing = speed > (wasGoing ? GOING.stop : GOING.start);
        this.sinceStep += seconds;
        if (this.isGoing) {
            this.walk(seconds, stand, velocity, speed, !wasGoing);
        } else {
            this.run = 0;
            this.shift(stand, velocity);
        }
        for (const foot of this.feet) {
            this.carry(foot, seconds, stand, velocity, speed);
        }
    }

    private walk(seconds: number, stand: Stand, velocity: FlatVector, speed: number, isStart: boolean): void {
        const { period, inAir, rise, run } = gaitAt(speed, velocity, stand.heading);
        this.run = run;
        if (isStart) {
            this.phase = this.firstFoot(stand, velocity) < 0 ? 0 : 0.5;
        }
        this.phase = (this.phase + seconds / (2 * period)) % 1;
        this.feet.forEach((foot, index) => {
            const turn = (this.phase + index / 2) % 1;
            if (foot.swing !== null) {
                foot.swing.lasting = Math.min(foot.swing.lasting, inAir * 2 * period);
                foot.swing.rise = rise;
            } else if (turn < inAir / 2) {
                this.lift(foot, (inAir - turn) * 2 * period, rise);
            }
        });
    }

    /** Whichever foot is farther behind goes first, or the one on the side that they go to. */
    private firstFoot({ heading }: Stand, velocity: FlatVector): number {
        const { right } = axesOf(headingVector(heading));
        const [left, other] = this.feet.map(({ now }) => now.ankle.x * velocity.x + now.ankle.z * velocity.z);
        const lead = left - other + (velocity.x * right.x + velocity.z * right.z) * 0.4;
        return lead > 0 ? 1 : -1;
    }

    private shift(stand: Stand, velocity: FlatVector): void {
        if (this.feet.some(({ swing }) => swing !== null)) {
            return;
        }
        const needs = this.feet.map((foot) => {
            const wanted = this.landing(foot, stand, velocity, CATCH);
            const turn = Math.abs(turnBetween(foot.now.yaw, wanted.yaw));
            return Math.hypot(distance(foot.now.ankle, wanted.ankle), turn * METRES_PER_TURN);
        });
        const need = Math.max(...needs);
        if (need > (this.sinceStep > PATIENCE ? OUT_OF_PLACE.later : OUT_OF_PLACE.soon)) {
            this.lift(this.feet[needs.indexOf(need)], 0.24 + 0.22 * Math.min(0.5, need), 0.025 + 0.1 * need);
        }
    }

    private lift(foot: Foot, lasting: number, rise: number): void {
        foot.swing = { from: foot.now, lasting, rise, share: 0 };
        this.sinceStep = 0;
    }

    /** Where a foot should come down, with the body that many seconds ahead of where it is. */
    private landing({ side }: Foot, stand: Stand, velocity: FlatVector, ahead: number): PlacedFoot {
        const home = this.placeOf(side, stand);
        const { right } = axesOf(headingVector(stand.heading));
        const out = moved(home.ankle, [stand.left, -0.5], [stand.right, -0.5]);
        const width = (out.x * right.x + out.z * right.z) * side;
        const aside = (velocity.x * right.x + velocity.z * right.z) * ahead * side;
        const uncrossed = width > NARROWEST ? Math.max(0, NARROWEST - width - aside) : 0;
        const { x, z } = velocity;
        return { ...home, ankle: moved(home.ankle, [{ x, y: 0, z }, ahead], [right, uncrossed * side]) };
    }

    private carry(foot: Foot, seconds: number, stand: Stand, velocity: FlatVector, speed: number): void {
        const { swing } = foot;
        if (swing === null) {
            return;
        }
        swing.share = Math.min(1, swing.share + seconds / swing.lasting);
        const { share } = swing;
        const left = swing.lasting * (1 - share);
        const ahead = this.isGoing ? left + gaitAt(speed, velocity, stand.heading).onFloor * AHEAD : CATCH;
        const goal = this.landing(foot, stand, velocity, ahead);
        if (share > LANDED) {
            foot.now = goal;
            foot.swing = null;
            this.sinceStep = 0;
            return;
        }
        const { from, rise } = swing;
        const along = smooth(share);
        const heel = this.isGoing ? HEEL_FIRST : 0;
        foot.now = {
            ankle: moved(
                from.ankle,
                [from.ankle, -along],
                [goal.ankle, along],
                [UP, rise * 4 * share * (1 - share) * (1.3 - 0.6 * share)],
            ),
            yaw: from.yaw + turnBetween(from.yaw, goal.yaw) * along,
            // The toes come up before the heel lands, and the sole lies flat at the end.
            pitch: from.pitch * (1 - along) + heel * Math.sin(Math.PI * share ** 2),
        };
    }

    /**
     * Where the feet are drawn. A foot that the body has left behind comes up on its toes.
     * @param hips Where each leg begins, the left one first.
     * @param leg How long a leg is.
     */
    public draw(hips: readonly [Point, Point], leg: number): readonly [PlacedFoot, PlacedFoot] {
        const [left, right] = this.feet.map((foot, index) => {
            const hip = hips[index];
            if (foot.swing === null) {
                foot.now = onToes(foot.now, hip, leg);
            }
            const { ankle } = foot.now;
            const far = distance(hip, ankle);
            return far <= leg ? foot.now : { ...foot.now, ankle: between(hip, ankle, leg / far) };
        });
        return [left, right];
    }

    /** How high the hips can be over the feet, with the legs no longer than they are. */
    public highest(hips: readonly [Point, Point], leg: number, velocity: FlatVector): number {
        const heights = this.feet.map(({ now, swing }, index) => {
            const [x, z] = [now.ankle.x - hips[index].x, now.ankle.z - hips[index].z];
            const isBehind = swing === null && x * velocity.x + z * velocity.z < 0;
            const far = Math.min(leg * 0.7, Math.max(0, Math.hypot(x, z) - (isBehind ? BALL.ahead : 0)));
            return now.ankle.y + Math.sqrt(leg ** 2 - far ** 2);
        });
        return Math.min(...heights);
    }
}

/** A foot on the floor, with its heel up as far as its leg pulls it. */
function onToes({ ankle, yaw, pitch }: PlacedFoot, hip: Point, leg: number): PlacedFoot {
    const { ahead } = axesOf(headingVector(yaw));
    // The ball of the foot is what stays where it is.
    const down = (turn: number): Point =>
        moved(
            { x: 0, y: 0, z: 0 },
            [ahead, BALL.ahead * Math.cos(turn) - BALL.below * Math.sin(turn)],
            [UP, -BALL.ahead * Math.sin(turn) - BALL.below * Math.cos(turn)],
        );
    const ball = moved(ankle, [down(pitch), 1]);
    const at = (turn: number): Point => moved(ball, [down(turn), -1]);
    let [low, high] = [0, MOST_PITCH];
    const isInFront = (at(0).x - hip.x) * ahead.x + (at(0).z - hip.z) * ahead.z > 0;
    if (isInFront || distance(at(0), hip) <= leg) {
        high = 0;
    }
    for (let round = 0; round < 7 && high > low; round++) {
        const middle = (low + high) / 2;
        [low, high] = distance(at(middle), hip) > leg ? [middle, high] : [low, middle];
    }
    return { ankle: at(high), yaw, pitch: high };
}
