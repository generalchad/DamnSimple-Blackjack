import { headingVector } from "../../casino/floor/FloorGeometry";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import { axesOf, FigureJoints, TORSO } from "./Skeleton";
import { distance, lift, moved, Point, UP } from "./Space";

/** The top of the stools that players sit on, in metres. */
export const STOOL_HEIGHT = 0.69;
/** How high the hips of somebody are above what they sit on. */
const HIPS = STOOL_HEIGHT + 0.09;
/** From the shoulders, this far is easy to reach. For more, somebody leans forward. */
const EASY_REACH = 0.5;
const MOST_LEAN = 0.3;

/**
 * Somebody on a stool, with their hands where they want them. They lean forward for what is far away.
 * @param leansBack How far back they lean while they reach for nothing, in metres.
 */
export function sketchSitting(
    place: FlatVector,
    heading: number,
    hands: { readonly left: Point; readonly right: Point },
    leansBack = 0,
): FigureJoints {
    const { ahead, right } = axesOf(headingVector(heading));
    const hips = lift(place, HIPS);
    const upright = moved(hips, [UP, TORSO], [ahead, 0.06 - leansBack]);
    const farthest = Math.max(distance(upright, hands.left), distance(upright, hands.right));
    const lean = Math.min(MOST_LEAN + leansBack, Math.max(0, farthest - EASY_REACH));
    const chest = moved(upright, [ahead, lean]);
    // Low enough to pass under the edge of a table.
    const foot = (side: number): Point => moved(lift(place, 0.12), [ahead, 0.2], [right, side * 0.11]);
    const elbow = (side: number): Point => moved(right, [right, side - 1], [UP, -0.8], [ahead, -0.6]);
    return {
        hips,
        chest,
        head: moved(chest, [UP, 0.2], [ahead, 0.05]),
        shoulders: right,
        leftFoot: foot(-1),
        rightFoot: foot(1),
        leftHand: hands.left,
        rightHand: hands.right,
        leftElbow: elbow(-1),
        rightElbow: elbow(1),
    };
}
