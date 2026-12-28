import { EYE_HEIGHT, FeltFrame } from "../components/FeltFraming";
import { LANE } from "./CrapsLayout";

/** The camera over the felt, by how far it is from straight above the middle and looking straight down. */
export interface LeaningView {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    /** How far it looks up from straight down, away from the player, in radians. */
    readonly tilt: number;
}

const LEAN_HEIGHT = 0.84;
const LEAN_TILT = 0.24;
const SIDEWAYS_SHARE = 0.62;
/** The part of the lane that a leaning player looks at. */
const LOOK_AT_Z = LANE.z;

/**
 * Leans in to see how the dice fall.
 * @param share 0 for the player's usual view, 1 for as close as they get.
 */
export function leanOverDice({ z, fieldOfView }: FeltFrame, coveredShare: number, share: number): LeaningView {
    const eased = share * share * (3 - 2 * share);
    const y = EYE_HEIGHT * LEAN_HEIGHT;
    // The buttons cover the bottom of the screen, so the middle of what is left is above where the camera points.
    const aboveMiddle = Math.atan(coveredShare * Math.tan(fieldOfView / 2));
    const leanZ = LOOK_AT_Z + y * Math.tan(LEAN_TILT + aboveMiddle);
    return {
        x: LANE.x * SIDEWAYS_SHARE * eased,
        y: EYE_HEIGHT + (y - EYE_HEIGHT) * eased,
        z: z + (leanZ - z) * eased,
        tilt: LEAN_TILT * eased,
    };
}
