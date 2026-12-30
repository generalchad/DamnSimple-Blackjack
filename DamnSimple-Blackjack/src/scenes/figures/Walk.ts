import { headingVector } from "../../casino/floor/FloorGeometry";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import { ANKLE, axesOf, FigureJoints, STANDING_HIPS, TORSO } from "./Skeleton";
import { lift, moved, Point, UP } from "./Space";

/** Where the legs of somebody are in their stride. */
export interface StrideState {
    /** In radians. One leg is half a turn ahead of the other. */
    readonly phase: number;
    /** From 0 standing still to 1 walking. */
    readonly share: number;
    /** From 0 walking to 1 running. */
    readonly run: number;
    /** The unit direction they go in, which need not be the way they face. */
    readonly way: FlatVector;
}

/** How quickly the legs follow a change of speed, as a share of the difference each second. */
const RESPONSE = 9;
/** In metres a second. Slower than a walk, the steps get shorter, and faster than that they become a run. */
const WALK = 1.3;
const RUN = 3.2;
/** How far a foot goes to each side of the hips. A foot on the floor then moves as fast as the floor goes by. */
const REACH = { walk: 0.21, run: 0.37 };
const FOOT_LIFT = { walk: 0.07, run: 0.15 };
const BOB = { walk: 0.022, run: 0.05 };
const ARM_SWING = { walk: 0.13, run: 0.24 };
/** How far a runner leans forward. */
const LEAN = 0.09;

function paced({ share, run }: StrideState, { walk, run: most }: { walk: number; run: number }): number {
    return (walk + (most - walk) * run) * share;
}

/** Moves a pair of legs on, so that they step as far as their owner goes. */
export class Stride {
    private phase = 0;
    private share = 0;
    private run = 0;
    private way: FlatVector = { x: 0, z: 1 };

    /** @param isStill True for somebody who asked for less motion. Their feet stay together. */
    constructor(private readonly isStill: () => boolean = () => false) {}

    /** @param offset How far they went, in metres. */
    public step(offset: FlatVector, seconds: number): StrideState {
        const distance = Math.hypot(offset.x, offset.z);
        const speed = seconds > 0 && !this.isStill() ? distance / seconds : 0;
        const response = 1 - Math.exp(-RESPONSE * seconds);
        const run = Math.min(1, Math.max(0, (speed - WALK) / (RUN - WALK)));
        this.share += (Math.min(1, speed / WALK) - this.share) * response;
        this.run += (run - this.run) * response;
        this.phase = (this.phase + distance / (REACH.walk + (REACH.run - REACH.walk) * this.run)) % (2 * Math.PI);
        if (distance > 1e-5) {
            this.way = { x: offset.x / distance, z: offset.z / distance };
        }
        return this.state;
    }

    public get state(): StrideState {
        const { phase, share, run, way } = this;
        return { phase, share, run, way };
    }
}

/** On their feet with their arms at their sides, standing, walking or running. */
export function sketchStanding(place: FlatVector, heading: number, stride: StrideState): FigureJoints {
    const { ahead, right } = axesOf(headingVector(heading));
    const { ahead: walking } = axesOf(stride.way);
    const { phase } = stride;
    const foot = (side: number, at: number): Point =>
        moved(
            lift(place, ANKLE + Math.max(0, Math.cos(at)) * paced(stride, FOOT_LIFT)),
            [right, side * 0.1],
            [walking, Math.sin(at) * paced(stride, REACH)],
        );
    const bob = Math.abs(Math.sin(phase)) * paced(stride, BOB);
    const lean = LEAN * stride.run * stride.share;
    const hips = moved(lift(place, STANDING_HIPS - 0.012 - bob), [ahead, -0.01]);
    const swing = Math.sin(phase) * paced(stride, ARM_SWING);
    // The arms of a runner bend at the elbows.
    const raised = -0.1 + 0.16 * stride.run * stride.share;
    const hand = (side: number, forward: number): Point =>
        moved(hips, [right, side * 0.27], [UP, raised], [ahead, 0.08 + lean + forward]);
    const elbow = (side: number): Point => moved(ahead, [ahead, -2], [right, side * 0.5]);
    return {
        hips,
        chest: moved(hips, [UP, TORSO], [ahead, 0.02 + lean]),
        head: moved(hips, [UP, TORSO + 0.21], [ahead, 0.05 + lean * 1.5]),
        shoulders: right,
        leftFoot: foot(-1, phase),
        rightFoot: foot(1, phase + Math.PI),
        // Each arm swings against the leg on its side.
        leftHand: hand(-1, -swing),
        rightHand: hand(1, swing),
        leftElbow: elbow(-1),
        rightElbow: elbow(1),
    };
}
