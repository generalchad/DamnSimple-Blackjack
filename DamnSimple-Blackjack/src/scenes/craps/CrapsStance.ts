import { headingVector, turnBetween } from "../../casino/floor/FloorGeometry";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import { Enliven, WEIGHTLESS } from "../figures/LivingBody";
import { axesOf, buildFigure, FigureHands } from "../figures/Skeleton";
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

/** Everybody leans over the rail a little to see the table. */
const LEAN = 0.09;
/** From the shoulders, this far is easy to reach. For more, somebody leans farther. */
const EASY_REACH = 0.52;
const MOST_LEAN = 0.34;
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
    const farthest = Math.max(distance(upright, hands.left), distance(upright, hands.right));
    const lean = Math.min(MOST_LEAN, Math.max(0, farthest - EASY_REACH));
    const chest = moved(upright, [table.ahead, lean], [UP, -lean * 0.3]);
    const { ahead } = axesOf(headingVector(facing));
    const elbow = (side: number): Point => moved(table.right, [table.right, side - 1], [UP, -0.9], [table.ahead, -0.5]);
    const body = enliven({
        place,
        heading: facing,
        sketch: {
            ...standing,
            chest,
            head: moved(chest, [UP, 0.2], [ahead, 0.06]),
            leftHand: hands.left,
            rightHand: hands.right,
            leftElbow: elbow(-1),
            rightElbow: elbow(1),
            ...(lookAt !== null && { gaze: wayOver(place, lookAt) }),
        },
        hands: poses,
        isSeated: false,
    });
    return buildFigure(body.sketch, body.heading, poses);
}

function wayOver(from: FlatVector, to: FlatVector): FlatVector {
    const [x, z] = [to.x - from.x, to.z - from.z];
    const length = Math.hypot(x, z) || 1;
    return { x: x / length, z: z / length };
}
