import type { SeatPlace } from "./SeatHands";

/** The shape of a table with rounded ends, in metres. */
export interface RoundEndedShape {
    readonly length: number;
    readonly depth: number;
}

/** How far the hips of a player are outside the edge, in metres. */
const SEAT_GAP = 0.17;
/** Where the seats are along the players' side, from one end (-1) to the other (1). */
const SEATS = [-1, -0.5, 0, 0.5, 1];
export const MIDDLE_SEAT = 2;

/** Every place on the players' side, each looking straight at the edge before it. +Z is toward the players. */
export function seatsAlong({ length, depth }: RoundEndedShape, felt: number): SeatPlace[] {
    const straight = (length - depth) / 2;
    const out = depth / 2 + SEAT_GAP;
    return SEATS.map((share) => {
        // Past the straight part, the seats follow the round end for a fifth of a turn.
        const turn = Math.max(0, Math.abs(share) - 0.5) * 2 * (Math.PI / 5) * Math.sign(share);
        const along = Math.sign(share) * Math.min(1, Math.abs(share) * 2) * straight;
        return {
            place: { x: along + Math.sin(turn) * out, z: Math.cos(turn) * out },
            heading: turn + Math.PI,
            felt,
        };
    });
}
