import { RandomInt } from "../../../core/RandomInt";
import { DieFace } from "./DiceBets";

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
function thenTurn(first: Rotation, second: Rotation): Rotation {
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

/** The gap under the die: it falls from `dropHeight`, then bounces lower each time. */
function bounceHeight(dropHeight: number, time: number): number {
    // A bounce lasts in proportion to the square root of its height. The first one is only the fall.
    let start = -1;
    const arcs = Array.from({ length: BOUNCE_COUNT + 1 }, (_, bounce) => {
        const halfLength = BOUNCE_RATIO ** (bounce / 2);
        const arc = { middle: start + halfLength, halfLength, peak: dropHeight * BOUNCE_RATIO ** bounce };
        start += 2 * halfLength;
        return arc;
    });
    const now = (time / AIRBORNE_SHARE) * start;
    const arc = arcs.find(({ middle, halfLength }) => now < middle + halfLength);
    return arc === undefined ? 0 : arc.peak * (1 - ((now - arc.middle) / arc.halfLength) ** 2);
}

/** Where a die is at one instant of its throw. Times outside 0 to 1 are clamped. */
export function sampleDieThrow(dieThrow: DieThrow, time: number): DiePose {
    const { face, from, rest, size, dropHeight, turns, restYaw } = dieThrow;
    const clamped = Math.min(1, Math.max(0, time));
    const left = (1 - clamped) ** 2;
    const alongX = rest.x - from.x;
    const alongZ = rest.z - from.z;
    const distance = Math.hypot(alongX, alongZ);
    // The die rolls the way it travels, unwinding to nothing exactly as it stops.
    const rollAxis: Vector =
        distance === 0 ? { x: 1, y: 0, z: 0 } : { x: alongZ / distance, y: 0, z: -alongX / distance };
    const stopped = thenTurn(faceUp(face), turnAbout(UP, restYaw));
    const rotation = thenTurn(stopped, turnAbout(rollAxis, -2 * Math.PI * turns * left));
    return {
        position: {
            x: rest.x - alongX * left,
            y: reachBelow(size, rotation) + bounceHeight(dropHeight, clamped),
            z: rest.z - alongZ * left,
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
export function planDieThrow(
    setup: Pick<DieThrow, "face" | "from" | "rest" | "size" | "dropHeight">,
    randomInt: RandomInt,
): DieThrow {
    return {
        ...setup,
        turns: 1.5 + randomInt(11) / 10,
        restYaw: (randomInt(360) * Math.PI) / 180,
    };
}
