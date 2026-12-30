import { headingVector, turnBetween } from "../../casino/floor/FloorGeometry";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import { Enliven, WEIGHTLESS } from "../figures/LivingBody";
import { axesOf, buildFigure, FigureHands, SHOULDER } from "../figures/Skeleton";
import { distance, moved, Point, UP } from "../figures/Space";
import { sketchStanding } from "../figures/Walk";
import type { SeatPlace } from "../seats/SeatHands";
import { TOSS_HEADING } from "./CrapsPlaces";

export interface CrapsStance {
    readonly hands: { readonly left: Point; readonly right: Point };
    readonly poses: FigureHands;
    /** From 0 for somebody who faces the table to 1 for somebody who faces the end that the dice fly to. */
    readonly turned: number;
    /** What they look at on the table, if they do. */
    readonly lookAt?: FlatVector | null;
}

/** Everybody leans over the rail to see the table. */
const LEAN = 0.17;
/**
 * From a shoulder, this far is easy to reach. For more, somebody first turns that shoulder to it, which also takes the
 * other arm out of their sight, and only then leans farther.
 */
const EASY_REACH = 0.5;
const FULL_REACH = 0.6;
/** How far the shoulders turn, in radians, and how much farther away something is for which they turn that far. */
const MOST_TURN = 0.75;
const TURN_OVER = 0.16;
const MOST_LEAN = 0.1;
/** Somebody who leans goes down by this much of how far they go ahead. */
const LOWER = 0.3;
/** Somebody who throws turns this much of the way to where the dice go. */
const TURN_SHARE = 0.72;

/** Where every part of somebody at the rail goes, and their eyes. */
export function poseAtRail(
    { place, heading }: SeatPlace,
    { hands, poses, turned, lookAt = null }: CrapsStance,
    enliven: Enliven = WEIGHTLESS,
): ReturnType<typeof buildFigure> {
    const facing = heading + turnBetween(heading, TOSS_HEADING) * TURN_SHARE * turned;
    const table = axesOf(headingVector(heading));
    const standing = sketchStanding(place, facing);
    const upright = moved(standing.chest, [table.ahead, LEAN]);
    const { ahead, right } = axesOf(headingVector(facing));
    const tooFar = distance(moved(upright, [right, SHOULDER]), hands.right) - EASY_REACH;
    const turn = MOST_TURN * Math.min(1, Math.max(0, tooFar / TURN_OVER));
    const shoulders = moved({ x: 0, y: 0, z: 0 }, [right, Math.cos(turn)], [ahead, Math.sin(turn)]);
    const lean = leanFor(moved(upright, [shoulders, SHOULDER]), hands.right, table.ahead);
    const chest = moved(upright, [table.ahead, lean], [UP, -lean * LOWER]);
    const elbow = (side: number): Point => moved(table.right, [table.right, side - 1], [UP, -0.9], [table.ahead, -0.5]);
    const body = enliven({
        place,
        heading: facing,
        sketch: {
            ...standing,
            chest,
            shoulders,
            head: moved(chest, [UP, 0.2], [ahead, 0.06]),
            leftHand: hands.left,
            rightHand: hands.right,
            leftElbow: elbow(-1),
            rightElbow: elbow(1),
            hasArmsInSight: true,
            ...(lookAt !== null && { gaze: wayOver(place, lookAt) }),
        },
        hands: poses,
        isSeated: false,
    });
    return buildFigure(body.sketch, body.heading, poses);
}

/** How far a shoulder has to go ahead until its hand gets there. */
function leanFor(shoulder: Point, hand: Point, ahead: Point): number {
    let lean = 0;
    while (lean < MOST_LEAN && distance(moved(shoulder, [ahead, lean], [UP, -lean * LOWER]), hand) > FULL_REACH) {
        lean += 0.01;
    }
    return lean;
}

function wayOver(from: FlatVector, to: FlatVector): FlatVector {
    const [x, z] = [to.x - from.x, to.z - from.z];
    const length = Math.hypot(x, z) || 1;
    return { x: x / length, z: z / length };
}
