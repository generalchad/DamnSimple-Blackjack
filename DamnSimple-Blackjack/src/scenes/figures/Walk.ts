import { headingVector } from "../../casino/floor/FloorGeometry";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import { ANKLE, axesOf, FigureJoints, STANDING_HIPS, TORSO } from "./Skeleton";
import { lift, moved, Point, UP } from "./Space";

/** On their feet with their arms at their sides. A `LivingBody` makes a walk of it when they go somewhere. */
export function sketchStanding(place: FlatVector, heading: number): FigureJoints {
    const { ahead, right } = axesOf(headingVector(heading));
    const foot = (side: number): Point => moved(lift(place, ANKLE), [right, side * 0.1]);
    const hips = moved(lift(place, STANDING_HIPS - 0.012), [ahead, -0.01]);
    const hand = (side: number): Point => moved(hips, [right, side * 0.27], [UP, -0.1], [ahead, 0.08]);
    const elbow = (side: number): Point => moved(ahead, [ahead, -2], [right, side * 0.5]);
    return {
        hips,
        chest: moved(hips, [UP, TORSO], [ahead, 0.02]),
        head: moved(hips, [UP, TORSO + 0.21], [ahead, 0.05]),
        shoulders: right,
        leftFoot: foot(-1),
        rightFoot: foot(1),
        leftHand: hand(-1),
        rightHand: hand(1),
        leftElbow: elbow(-1),
        rightElbow: elbow(1),
    };
}
