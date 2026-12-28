import { createSeededRandom } from "../../../../scenes/components/SeededRandom";
import { FlatMotion } from "../../FlatMotion";
import { FlatPiece, FlatSurface, FlatVector, LEVEL } from "../../FlatSurface";

export interface Shot {
    readonly surface: FlatSurface;
    readonly pieces: readonly FlatPiece[];
}

export const BALL_RADIUS = 0.028575;
export const POOL_LENGTH = 2.54;
export const POOL_WIDTH = 1.27;

/** Four walls round a table, from its middle. */
export function boxWalls(length: number, width: number, bounce: number): FlatSurface["walls"] {
    const [x, z] = [length / 2, width / 2];
    const corners: FlatVector[] = [
        { x: -x, z: -z },
        { x, z: -z },
        { x, z },
        { x: -x, z },
    ];
    return corners.map((from, i) => ({ from, to: corners[(i + 1) % 4], bounce }));
}

/** A cue ball at full speed into fifteen balls that touch each other. */
export function poolBreak(speed = 10, aside = 0.003): Shot {
    const ball = { radius: BALL_RADIUS, mass: 1 };
    const still = { x: 0, z: 0 };
    const rowGap = Math.sqrt(3) * BALL_RADIUS;
    const rack = [0, 1, 2, 3, 4].flatMap((row) =>
        Array.from({ length: row + 1 }, (_, i) => ({
            ...ball,
            position: { x: 0.635 + row * rowGap, z: (2 * i - row) * BALL_RADIUS },
            velocity: still,
        })),
    );
    const corners = [-1, 1].flatMap((x) => [-1, 1].map((z) => ({ x: (x * POOL_LENGTH) / 2, z: (z * POOL_WIDTH) / 2 })));
    const middles = [-1, 1].map((z) => ({ x: 0, z: (z * POOL_WIDTH) / 2 }));
    return {
        surface: {
            friction: 0.1,
            pull: LEVEL,
            pieceBounce: 0.95,
            walls: boxWalls(POOL_LENGTH, POOL_WIDTH, 0.8),
            pegs: [],
            pockets: [...corners, ...middles].map((position) => ({ position, radius: 0.06 })),
        },
        pieces: [{ ...ball, position: { x: -0.635, z: aside }, velocity: { x: speed, z: 0 } }, ...rack],
    };
}

/**
 * A few pieces of different sizes on a small table with pegs, some of them very fast. Every other table is steep, like
 * a pachinko machine.
 */
export function randomShot(seed: number, hasPockets = true): Shot {
    const random = createSeededRandom(seed);
    const between = (low: number, high: number): number => low + (high - low) * random();
    const isSteep = seed % 2 === 1;
    // One circle to a cell, so that nothing starts inside anything else.
    const cells = Array.from({ length: 24 }, (_, i) => ({
        x: ((i % 6) - 2.5) * 0.2,
        z: (Math.floor(i / 6) - 1.5) * 0.2,
    }));
    const takeCell = (): FlatVector => cells.splice(Math.floor(random() * cells.length), 1)[0];
    return {
        surface: {
            friction: isSteep ? 0 : between(0.05, 2),
            pull: isSteep ? { x: between(-1, 1), z: -9.81 } : LEVEL,
            pieceBounce: between(0, 1),
            walls: [
                ...boxWalls(1.4, 1, between(0, 1)),
                { from: { x: -0.7, z: 0.35 }, to: { x: -0.55, z: 0.5 }, bounce: between(0, 1) },
            ],
            pegs: Array.from({ length: 4 }, () => ({
                position: takeCell(),
                radius: between(0.002, 0.04),
                bounce: between(0, 1),
            })),
            pockets: hasPockets ? [{ position: { x: 0.7, z: -0.5 }, radius: 0.1 }] : [],
        },
        pieces: Array.from({ length: 2 + Math.floor(random() * 5) }, () => {
            const fastest = random() < 0.1 ? 1000 : 8;
            return {
                position: takeCell(),
                velocity: { x: between(-fastest, fastest), z: between(-fastest, fastest) },
                radius: between(0.01, 0.055),
                mass: between(0.2, 5),
            };
        }),
    };
}

/** One number that changes if any digit of where any of these shots ends does, or anything on the way. */
export function fingerprintOfShots(count: number, limitSeconds: number): number {
    let mark = 0x811c9dc5;
    const add = (values: readonly number[]): void => {
        for (const byte of new Uint8Array(new Float64Array(values).buffer)) {
            mark = Math.imul(mark ^ byte, 0x01000193) >>> 0;
        }
    };
    for (let seed = 0; seed < count; seed++) {
        const { surface, pieces } = randomShot(seed);
        const motion = new FlatMotion(surface, pieces);
        const events = motion.run(limitSeconds);
        add([events.length, ...events.map(({ atSeconds }) => atSeconds)]);
        for (const piece of motion.pieces) {
            add(piece === null ? [-1] : [piece.position.x, piece.position.z, piece.velocity.x, piece.velocity.z]);
        }
    }
    return mark;
}
