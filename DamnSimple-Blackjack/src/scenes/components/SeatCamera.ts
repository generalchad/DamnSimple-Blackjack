import { RAIL_OUTER_RADIUS, TABLE_ARC_CENTRE_Z } from "../../Constants";
import { seatSlotAngleRadians } from "./SeatArcLayout";

const EYE_RADIUS = RAIL_OUTER_RADIUS + 1.5;
const EYE_HEIGHT = 6.5;
const AIM_RADIUS = 3;
const MIN_VERTICAL_SLOPE = 0.49;
const MIN_HORIZONTAL_SLOPE = 0.92;

/** Look radially in from behind the rail, keeping the player's cards square to the camera. */
export function seatCamera(seatIndex: number, aspect: number) {
    const angle = seatSlotAngleRadians(seatIndex);
    const point = (radius: number, y: number) => ({
        x: radius * Math.sin(angle),
        y,
        z: TABLE_ARC_CENTRE_Z + radius * Math.cos(angle),
    });
    return {
        eye: point(EYE_RADIUS, EYE_HEIGHT),
        target: point(AIM_RADIUS, 0),
        fov: 2 * Math.atan(Math.max(MIN_VERTICAL_SLOPE, MIN_HORIZONTAL_SLOPE / aspect)),
        // Shift the lens to reserve the right action column. At the ends, frame
        // more of the far side without turning the viewer away from their hand.
        // The opposite end of the table climbs toward the top readouts.
        offsetY: -0.1 * Math.abs(Math.sin(angle)),
        offsetX: -0.21 - 0.28 * Math.sin(angle),
    };
}
