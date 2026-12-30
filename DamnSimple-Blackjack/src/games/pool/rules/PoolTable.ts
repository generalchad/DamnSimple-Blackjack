import type { FlatPocket, FlatSurface, FlatVector, FlatWall } from "../../../casino/motion/FlatSurface";

/** A table's bed and its balls. All sizes are in metres. The bed's middle is at 0, and its length runs along X. */
export interface PoolTable {
    readonly length: number;
    readonly width: number;
    readonly ballRadius: number;
    readonly cueBallRadius: number;
    readonly surface: FlatSurface;
    /** Along X from the middle: the line that a break is played from behind, and the spot that balls are racked on. */
    readonly headLine: number;
    readonly footSpot: number;
}

interface TableSize {
    readonly length: number;
    readonly width: number;
    readonly ballRadius: number;
    readonly cueBallRadius: number;
    /** From the corner of the bed to where each cushion ends, and half the opening of a side pocket. */
    readonly cornerGap: number;
    readonly sideGap: number;
    readonly pocketRadius: number;
    /** From the end of the bed to the line that a break is played from behind, as a share of the length. */
    readonly headShare: number;
}

/** How fast balls slow down while they roll, and while they slide. The cloth is a little slower than in a hall. */
const ROLL_FRICTION = 0.14;
const SLIDE_GRIP = 2;
const BALL_BOUNCE = 0.95;
const CUSHION_BOUNCE = 0.74;
const GRAVITY = 9.81;
/** Slate under a thin cloth takes about half of a ball's speed when it comes down. */
const CLOTH_BOUNCE = 0.5;
/** How far the cushions and rails stand above the cloth. */
export const RAIL_HEIGHT = 0.045;
/** How long the slanted end of a cushion is. */
const JAW = 0.06;
/** The way it slants, as the share of its length that goes along the cushion and away from it. */
const CORNER_SLANT = { along: 0.788, out: 0.616 };
const SIDE_SLANT = { along: 0.242, out: 0.97 };
/** How far behind the edge of the bed the middle of a pocket lies, as a share of its radius. */
const CORNER_SET_BACK = 0.48;
const SIDE_SET_BACK = 0.72;

function layTable(size: TableSize): PoolTable {
    const { length, width, ballRadius, cueBallRadius, cornerGap, sideGap, pocketRadius, headShare } = size;
    const [endX, endZ] = [length / 2, width / 2];
    const walls: FlatWall[] = [];
    const wall = (from: FlatVector, to: FlatVector): void => void walls.push({ from, to, bounce: CUSHION_BOUNCE });
    for (const sideZ of [-1, 1]) {
        for (const sideX of [-1, 1]) {
            const z = sideZ * endZ;
            const [near, far] = [
                { x: sideX * sideGap, z },
                { x: sideX * (endX - cornerGap), z },
            ];
            wall(near, far);
            wall(near, { x: near.x - sideX * JAW * SIDE_SLANT.along, z: z + sideZ * JAW * SIDE_SLANT.out });
            wall(far, { x: far.x + sideX * JAW * CORNER_SLANT.along, z: z + sideZ * JAW * CORNER_SLANT.out });
            const x = sideX * endX;
            const corner = { x, z: sideZ * (endZ - cornerGap) };
            wall(corner, {
                x: x + sideX * JAW * CORNER_SLANT.out,
                z: corner.z + sideZ * JAW * CORNER_SLANT.along,
            });
        }
    }
    for (const sideX of [-1, 1]) {
        const x = sideX * endX;
        wall({ x, z: cornerGap - endZ }, { x, z: endZ - cornerGap });
    }
    const [cornerBack, sideBack] = [pocketRadius * CORNER_SET_BACK, pocketRadius * SIDE_SET_BACK];
    const pockets: FlatPocket[] = [-1, 1].flatMap((sideZ) =>
        [-1, 0, 1].map((sideX) => ({
            position: {
                x: sideX * (endX + cornerBack),
                z: sideZ * (endZ + (sideX === 0 ? sideBack : cornerBack)),
            },
            radius: sideX === 0 ? pocketRadius * 0.95 : pocketRadius,
        })),
    );
    return {
        length,
        width,
        ballRadius,
        cueBallRadius,
        surface: {
            friction: ROLL_FRICTION,
            grip: SLIDE_GRIP,
            pull: { x: 0, z: 0 },
            pieceBounce: BALL_BOUNCE,
            walls,
            pegs: [],
            pockets,
            air: {
                gravity: GRAVITY,
                bounce: CLOTH_BOUNCE,
                wallHeight: RAIL_HEIGHT,
                halfLength: endX,
                halfWidth: endZ,
            },
        },
        headLine: length * (headShare - 0.5),
        footSpot: length / 4,
    };
}

/** A nine-foot table, with balls of two and a quarter inches. */
export const AMERICAN_TABLE = layTable({
    length: 2.54,
    width: 1.27,
    ballRadius: 0.028575,
    cueBallRadius: 0.028575,
    cornerGap: 0.086,
    sideGap: 0.068,
    pocketRadius: 0.064,
    headShare: 1 / 4,
});

/** A seven-foot pub table, with two-inch balls and a cue ball that is a little smaller. */
export const BRITISH_TABLE = layTable({
    length: 1.83,
    width: 0.915,
    ballRadius: 0.0254,
    cueBallRadius: 0.0238,
    cornerGap: 0.067,
    sideGap: 0.053,
    pocketRadius: 0.052,
    headShare: 1 / 5,
});

/** How far a ball's middle keeps from the cushions when somebody puts it down. */
export function isOnBed({ length, width }: PoolTable, { x, z }: FlatVector, radius: number): boolean {
    return Math.abs(x) <= length / 2 - radius && Math.abs(z) <= width / 2 - radius;
}
