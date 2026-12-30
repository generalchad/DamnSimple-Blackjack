import type { Point } from "../figures/Space";

/**
 * Where a camera is at a table and what it shows, in the scene units of the table's own node: +X is the player's
 * left, -Z is toward the dealer and +Y is up from the felt.
 */
export interface Sight {
    readonly eye: Point;
    /** The turn about the upright axis. Pi looks toward the dealer. */
    readonly yaw: number;
    /** How far down it looks, in radians. */
    readonly pitch: number;
    readonly fieldOfView: number;
    /** How far the picture moves right and up on the screen, as shares of half of it. */
    readonly shift: { readonly right: number; readonly up: number };
}

/** The shares of the screen that panels cover on each side. */
export interface ScreenEdges {
    readonly left: number;
    readonly right: number;
    readonly top: number;
    readonly bottom: number;
}

export const NO_SHIFT = { right: 0, up: 0 };
/** Wider than this, what is near the edges looks stretched. */
const WIDEST = 1.45;
const ROUNDS = 24;

/** Where a point is on a screen one unit in front of the eye. */
function onScreen(point: Point, eye: Point, yaw: number, pitch: number): { right: number; up: number } {
    const [x, y, z] = [point.x - eye.x, point.y - eye.y, point.z - eye.z];
    const [sinYaw, cosYaw, sinPitch, cosPitch] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)];
    const along = x * sinYaw + z * cosYaw;
    const depth = Math.max(1e-3, along * cosPitch - y * sinPitch);
    return { right: (x * cosYaw - z * sinYaw) / depth, up: (along * sinPitch + y * cosPitch) / depth };
}

/** Turns the eyes of somebody who stays where they are so that they see all of some points between the panels. */
export function lookAtAll(eye: Point, points: readonly Point[], aspect: number, edges: ScreenEdges): Sight {
    const window = {
        width: 2 * (1 - edges.left - edges.right),
        height: 2 * (1 - edges.top - edges.bottom),
        right: edges.left - edges.right,
        up: edges.bottom - edges.top,
    };
    const count = points.length;
    const middle = {
        x: points.reduce((sum, { x }) => sum + x, 0) / count,
        y: points.reduce((sum, { y }) => sum + y, 0) / count,
        z: points.reduce((sum, { z }) => sum + z, 0) / count,
    };
    const away = { x: middle.x - eye.x, z: middle.z - eye.z };
    let yaw = Math.atan2(away.x, away.z);
    let pitch = Math.atan2(eye.y - middle.y, Math.hypot(away.x, away.z));
    let halfHeight = 0;
    // Each turn changes how large everything looks, so it settles in a few rounds.
    for (let round = 0; round < ROUNDS; round++) {
        const seen = points.map((point) => onScreen(point, eye, yaw, pitch));
        const [rights, ups] = [seen.map(({ right }) => right), seen.map(({ up }) => up)];
        const [left, right, low, high] = [Math.min(...rights), Math.max(...rights), Math.min(...ups), Math.max(...ups)];
        halfHeight = Math.min(
            Math.tan(WIDEST / 2),
            Math.max((right - left) / (window.width * aspect), (high - low) / window.height),
        );
        yaw += Math.atan((left + right) / 2 - window.right * halfHeight * aspect);
        pitch -= Math.atan((low + high) / 2 - window.up * halfHeight);
    }
    return { eye, yaw, pitch, fieldOfView: 2 * Math.atan(halfHeight), shift: NO_SHIFT };
}

/** The view of a camera at one point that looks at another. */
export function lookFrom(eye: Point, target: Point, fieldOfView: number, shift = NO_SHIFT): Sight {
    const [x, z] = [target.x - eye.x, target.z - eye.z];
    return { eye, yaw: Math.atan2(x, z), pitch: Math.atan2(eye.y - target.y, Math.hypot(x, z)), fieldOfView, shift };
}

/** A view on the way from one to another. */
export function betweenSights(from: Sight, to: Sight, share: number): Sight {
    const mix = (a: number, b: number): number => a * (1 - share) + b * share;
    const turn = Math.atan2(Math.sin(to.yaw - from.yaw), Math.cos(to.yaw - from.yaw));
    return {
        eye: { x: mix(from.eye.x, to.eye.x), y: mix(from.eye.y, to.eye.y), z: mix(from.eye.z, to.eye.z) },
        yaw: from.yaw + turn * share,
        pitch: mix(from.pitch, to.pitch),
        fieldOfView: mix(from.fieldOfView, to.fieldOfView),
        shift: { right: mix(from.shift.right, to.shift.right), up: mix(from.shift.up, to.shift.up) },
    };
}
