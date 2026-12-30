import { RandomInt } from "../RandomInt";
import { DieFace } from "./Dice";

export interface Vector {
    readonly x: number;
    readonly y: number;
    readonly z: number;
}

/** A rotation with the same component order and meaning as Babylon's `Quaternion`. */
export interface Rotation extends Vector {
    readonly w: number;
}

/** A spot on the table top, in the table's own units. */
export interface TableSpot {
    readonly x: number;
    readonly z: number;
}

/** Everything that decides how one die tumbles. The face is chosen before the throw and never by it. */
export interface DieThrow {
    readonly face: DieFace;
    readonly from: TableSpot;
    readonly rest: TableSpot;
    /** The length of the die's edge. */
    readonly size: number;
    /** How far the die's lowest point starts above the table. */
    readonly dropHeight: number;
    /** How many times it rolls over on the way. */
    readonly turns: number;
    /** How it is turned about the vertical when it stops, in radians. */
    readonly restYaw: number;
    /**
     * Where the die's middle turns back, on its way to a wall that runs along x. Left out, it goes straight to where
     * it rests. It starts and rests on the same side of the wall.
     */
    readonly wallZ?: number;
    /**
     * The share of its way after which the die touches the table for the first time, above 0 and below 1. Left out,
     * it drops soon after it is thrown.
     */
    readonly firstTouch?: number;
}

export interface DiePose {
    /** The die's centre. The table top is at `y = 0`. */
    readonly position: Vector;
    readonly rotation: Rotation;
}

export interface DieKeyframe extends DiePose {
    /** 0 when the die is thrown, 1 when it has stopped. */
    readonly time: number;
}

const UP: Vector = { x: 0, y: 1, z: 0 };

/**
 * The way each face points on a die that has not been turned. Opposite faces add up to seven, and
 * 1, 2 and 3 run counterclockwise round their corner. A die's texture must follow this.
 */
export const FACE_NORMALS: Readonly<Record<DieFace, Vector>> = {
    1: UP,
    2: { x: 0, y: 0, z: -1 },
    3: { x: 1, y: 0, z: 0 },
    4: { x: -1, y: 0, z: 0 },
    5: { x: 0, y: 0, z: 1 },
    6: { x: 0, y: -1, z: 0 },
};

/** Each bounce rises to this share of the one before. */
const BOUNCE_RATIO = 0.35;
const BOUNCE_COUNT = 3;
/** The share of the throw spent falling and bouncing. The die rolls out flat on the table after that. */
const AIRBORNE_SHARE = 0.75;

function turnAbout(axis: Vector, angle: number): Rotation {
    const s = Math.sin(angle / 2);
    return { x: axis.x * s, y: axis.y * s, z: axis.z * s, w: Math.cos(angle / 2) };
}

/** The rotation that does `first` and then `second`. */
export function thenTurn(first: Rotation, second: Rotation): Rotation {
    const [a, b] = [second, first];
    return {
        x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
        y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
        z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
        w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    };
}

export function rotateVector({ x, y, z }: Vector, q: Rotation): Vector {
    const tx = 2 * (q.y * z - q.z * y);
    const ty = 2 * (q.z * x - q.x * z);
    const tz = 2 * (q.x * y - q.y * x);
    return {
        x: x + q.w * tx + q.y * tz - q.z * ty,
        y: y + q.w * ty + q.z * tx - q.x * tz,
        z: z + q.w * tz + q.x * ty - q.y * tx,
    };
}

/** Turns a die so that a face points straight up. */
function faceUp(face: DieFace): Rotation {
    const normal = FACE_NORMALS[face];
    if (normal.y !== 0) {
        return turnAbout({ x: 1, y: 0, z: 0 }, normal.y > 0 ? 0 : Math.PI);
    }
    return turnAbout({ x: -normal.z, y: 0, z: normal.x }, Math.PI / 2);
}

/** How far a turned die reaches below its centre. */
function reachBelow(size: number, rotation: Rotation): number {
    const axes = [FACE_NORMALS[3], FACE_NORMALS[1], FACE_NORMALS[5]];
    return (size / 2) * axes.reduce((sum, axis) => sum + Math.abs(rotateVector(axis, rotation).y), 0);
}

/** How long the fall takes beside a bounce that is as high, for a die that touches the table after this much of its way. */
function lengthOfFall(firstTouch: number): number {
    const bounces = Array.from({ length: BOUNCE_COUNT }, (_, bounce) => 2 * BOUNCE_RATIO ** ((bounce + 1) / 2));
    const time = Math.min(AIRBORNE_SHARE * 0.9, 1 - Math.sqrt(1 - firstTouch));
    return (bounces.reduce((sum, length) => sum + length, 0) * time) / (AIRBORNE_SHARE - time);
}

/** The gap under the die: it falls from `dropHeight`, then bounces lower each time. */
function bounceHeight(dropHeight: number, time: number, fall: number): number {
    // A bounce lasts in proportion to the square root of its height. The first one is only the fall.
    let start = -fall;
    const arcs = Array.from({ length: BOUNCE_COUNT + 1 }, (_, bounce) => {
        const halfLength = bounce === 0 ? fall : BOUNCE_RATIO ** (bounce / 2);
        const arc = { middle: start + halfLength, halfLength, peak: dropHeight * BOUNCE_RATIO ** bounce };
        start += 2 * halfLength;
        return arc;
    });
    const now = (time / AIRBORNE_SHARE) * start;
    const arc = arcs.find(({ middle, halfLength }) => now < middle + halfLength);
    return arc === undefined ? 0 : arc.peak * (1 - ((now - arc.middle) / arc.halfLength) ** 2);
}

/** The axis a die rolls about when it travels this way. */
function rollAxis(alongX: number, alongZ: number): Vector {
    const distance = Math.hypot(alongX, alongZ);
    return distance === 0 ? { x: 1, y: 0, z: 0 } : { x: alongZ / distance, y: 0, z: -alongX / distance };
}

/** Where a die is at one instant of its throw. Times outside 0 to 1 are clamped. */
export function sampleDieThrow(dieThrow: DieThrow, time: number): DiePose {
    const { face, from, rest, size, dropHeight, turns, restYaw, wallZ, firstTouch } = dieThrow;
    const fall = firstTouch === undefined ? 1 : lengthOfFall(firstTouch);
    const clamped = Math.min(1, Math.max(0, time));
    const left = (1 - clamped) ** 2;
    // A die that comes back from a wall goes as far as one that flies on to its mirror image behind the wall.
    const endZ = wallZ === undefined ? rest.z : 2 * wallZ - rest.z;
    const alongX = rest.x - from.x;
    const alongZ = endZ - from.z;
    /** How much of the way is left when the die meets the wall. Without a wall, that is behind it from the start. */
    const leftAtWall = wallZ === undefined || alongZ === 0 ? 1 : (endZ - wallZ) / alongZ;
    const isBack = left <= leftAtWall;
    // The die rolls the way it travels, unwinding to nothing exactly as it stops.
    const rolled = (share: number): number => -2 * Math.PI * turns * share;
    const stopped = thenTurn(faceUp(face), turnAbout(UP, restYaw));
    const lastAxis = rollAxis(alongX, wallZ === undefined ? alongZ : -alongZ);
    const rolledBack = thenTurn(stopped, turnAbout(lastAxis, rolled(Math.min(left, leftAtWall))));
    const rotation = isBack
        ? rolledBack
        : thenTurn(rolledBack, turnAbout(rollAxis(alongX, alongZ), rolled(left - leftAtWall)));
    const straightZ = endZ - alongZ * left;
    return {
        position: {
            x: rest.x - alongX * left,
            y: reachBelow(size, rotation) + bounceHeight(dropHeight, clamped, fall),
            z: wallZ !== undefined && isBack ? 2 * wallZ - straightZ : straightZ,
        },
        rotation,
    };
}

/** Evenly spaced poses from the throw to rest, both included. */
export function dieKeyframes(dieThrow: DieThrow, count: number): DieKeyframe[] {
    if (!Number.isInteger(count) || count < 2) {
        throw new RangeError(`Expected at least two keyframes, received ${count}.`);
    }
    return Array.from({ length: count }, (_, index) => {
        const time = index / (count - 1);
        return { time, ...sampleDieThrow(dieThrow, time) };
    });
}

/** Varies the look of a throw. The same random numbers always give the same tumble. */
export function planDieThrow(setup: Omit<DieThrow, "turns" | "restYaw">, randomInt: RandomInt): DieThrow {
    return {
        ...setup,
        turns: 1.5 + randomInt(11) / 10,
        restYaw: (randomInt(360) * Math.PI) / 180,
    };
}
