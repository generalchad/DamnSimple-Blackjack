import type { FlatSurface, FlatVector } from "../../../casino/motion/FlatSurface";

/** All sizes are in metres, and the middle of the board is at 0. */
export const DISC_RADIUS = 0.0159;
export const PEG_RADIUS = 0.0055;
export const HOLE_RADIUS = 0.0175;
/** From the middle to each line, the 15 first. Discs are shot from the outer line. */
export const LINES = { fifteen: 0.1016, ten: 0.2032, outer: 0.3048 } as const;
/** Where the wood ends and the ditch begins. */
export const EDGE_RADIUS = 0.3302;

/** Half the square root of two. A player's quarter of the board reaches this far to each side. */
const QUARTER = 0.7071067811865476;
/** The pegs stand between the lines that divide the quarters. */
const [PEG_NEAR, PEG_FAR] = [0.3826834323650898, 0.9238795325112867];

const pegWays: readonly FlatVector[] = [-1, 1].flatMap((x) =>
    [-1, 1].flatMap((z) => [
        { x: x * PEG_NEAR, z: z * PEG_FAR },
        { x: x * PEG_FAR, z: z * PEG_NEAR },
    ]),
);

export const PEG_PLACES: readonly FlatVector[] = pegWays.map(({ x, z }) => ({
    x: x * LINES.fifteen,
    z: z * LINES.fifteen,
}));

export const CROKINOLE_SURFACE: FlatSurface = {
    friction: 0.55,
    pull: { x: 0, z: 0 },
    pieceBounce: 0.86,
    walls: [],
    pegs: PEG_PLACES.map((position) => ({ position, radius: PEG_RADIUS, bounce: 0.62 })),
    // A disc has to lie flat in the hole, so its middle gets close to the hole's, and slowly.
    pockets: [{ position: { x: 0, z: 0 }, radius: 0.012, fastest: 0.5 }],
};

export function distanceFromMiddle({ x, z }: FlatVector): number {
    return Math.sqrt(x * x + z * z);
}

/** Which way a player sits: the first on the side of +Z, and the second across from them. */
export function sideOf(player: number): 1 | -1 {
    return player === 0 ? 1 : -1;
}

/**
 * The spot on the outer line in a player's quarter that is nearest to another spot.
 * @param spot Anywhere on the table.
 */
export function startNear({ x, z }: FlatVector, player: number): FlatVector {
    const side = sideOf(player);
    const size = distanceFromMiddle({ x, z });
    const [outX, outZ] = size === 0 ? [0, 1] : [x / size, (z / size) * side];
    const across = outZ < QUARTER ? (outX < 0 ? -QUARTER : QUARTER) : outX;
    const along = Math.sqrt(1 - across * across);
    return { x: across * LINES.outer, z: along * side * LINES.outer };
}

/** Whether a disc may be shot from here: on the outer line, in the player's quarter. */
export function isStart(spot: FlatVector, player: number): boolean {
    const near = startNear(spot, player);
    return distanceFromMiddle({ x: spot.x - near.x, z: spot.z - near.z }) < 0.001;
}

/** What a disc scores where it lies. One that touches a line has the lower of the two values. */
export function valueAt(place: FlatVector): 5 | 10 | 15 {
    const reach = distanceFromMiddle(place) + DISC_RADIUS;
    return reach < LINES.fifteen ? 15 : reach < LINES.ten ? 10 : 5;
}
