import type { FlatVector } from "../../casino/motion/FlatSurface";
import { BoardSpot, BULL_HEIGHT, THROW_DISTANCE } from "../../games/darts/rules/DartBoard";
import type { Point } from "../figures/Space";

/**
 * The floor in front of a dartboard, in metres from the middle of its station. +Z is away from the board, and a
 * player who looks at the board has -X on their right.
 */

/** The cabinet stands with its back at the far side of its place, so that darts have the way clear. */
export const CABINET = { width: 0.78, depth: 0.14, bottom: 0.12, top: 2.24, z: -0.32 };
/** Where the face of the board is. */
export const BOARD_Z = CABINET.z + CABINET.depth / 2 + 0.035;
/** The slate under the board, with its frame. */
export const SLATE = { width: 0.56, bottom: 0.86, top: 1.26, frame: 0.02, front: CABINET.z + CABINET.depth / 2 + 0.01 };
/** The line that nobody may step over. */
export const LINE_Z = BOARD_Z + THROW_DISTANCE;
/** Where the hips of a player are whose front foot is at the line. */
export const THROWING_Z = LINE_Z + 0.28;
/** How far to either side along the line a player may throw from. */
export const LINE_REACH = 0.45;
/** Everybody stays behind the line, in the space that belongs to the board. */
const AREA = { halfWidth: 1.45, back: LINE_Z + 1.7 };
/** Those who watch stand on both sides, far enough back to see the thrower and the board at once. */
const WATCHING = { aside: 1.1, behindLine: 0.75, apart: 0.7 };
/** To the board from there, the look falls between the board and the thrower. */
const WATCHED: FlatVector = { x: 0, z: LINE_Z - 0.75 };

/** The place nearest to a spot where somebody may stand. */
export function keepBehindLine({ x, z }: FlatVector): FlatVector {
    return {
        x: Math.min(AREA.halfWidth, Math.max(-AREA.halfWidth, x)),
        z: Math.min(AREA.back, Math.max(THROWING_Z, z)),
    };
}

/** Where a player watches from, by the number of their seat. */
export function watchingPlace(seatIndex: number): FlatVector {
    const { aside, behindLine, apart } = WATCHING;
    const row = Math.floor(seatIndex / 2);
    return keepBehindLine({ x: seatIndex % 2 === 0 ? aside : -aside, z: LINE_Z + behindLine + row * apart });
}

export function headingTo(from: FlatVector, to: FlatVector): number {
    return Math.atan2(to.x - from.x, to.z - from.z);
}

/** The way that somebody looks who watches from a place. */
export function watchingHeading(place: FlatVector): number {
    return headingTo(place, WATCHED);
}

/** Where a spot on the board is in the room. */
export function pointOnBoard({ right, up }: BoardSpot): Point {
    return { x: -right / 1000, y: BULL_HEIGHT + up / 1000, z: BOARD_Z };
}
