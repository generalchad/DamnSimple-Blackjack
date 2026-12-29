import {
    ArcPath,
    clamp,
    clearanceFrom,
    crossOf,
    distanceBetween,
    FloorPoint,
    Obstacle,
    pointsAtArc,
} from "./FloorGeometry";

export interface LinePath {
    readonly kind: "line";
    readonly from: FloorPoint;
    readonly to: FloorPoint;
}

/** One side of a room, or a piece of one. Places on it are measured in metres from its start. */
export type FloorPath = LinePath | ArcPath;

/** How long the flat pieces are that a curve is drawn with, in metres. */
const CURVE_PIECE = 0.3;

/**
 * The side of a room from one corner to the next, with the room on its left. `bend` is how far the middle
 * bulges out of the room, or into it if below 0, and at most half the distance between the corners.
 */
export function sideBetween(from: FloorPoint, to: FloorPoint, bend: number): FloorPath {
    if (bend === 0) {
        return { kind: "line", from, to };
    }
    const half = distanceBetween(from, to) / 2;
    const depth = Math.abs(bend);
    const curveRadius = (half * half + depth * depth) / (2 * depth);
    const turn = Math.sign(bend);
    const left = { x: (from.z - to.z) / (2 * half), z: (to.x - from.x) / (2 * half) };
    const chord = { x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 };
    const toCentre = (curveRadius - depth) * turn;
    return {
        kind: "arc",
        centre: { x: chord.x + left.x * toCentre, z: chord.z + left.z * toCentre },
        curveRadius,
        from,
        middle: { x: chord.x - left.x * bend, z: chord.z - left.z * bend },
        to,
        sweep: 2 * Math.asin(Math.min(1, half / curveRadius)) * turn,
    };
}

/** How far the middle of a side bulges out of its room, as `sideBetween` takes it. */
export function bendOf(path: FloorPath): number {
    return path.kind === "line"
        ? 0
        : path.curveRadius * (1 - Math.cos(Math.abs(path.sweep) / 2)) * Math.sign(path.sweep);
}

export function lengthOf(path: FloorPath): number {
    return path.kind === "line" ? distanceBetween(path.from, path.to) : path.curveRadius * Math.abs(path.sweep);
}

export function pointOn(path: FloorPath, along: number): FloorPoint {
    const { from, to } = path;
    const share = along / lengthOf(path);
    if (path.kind === "line") {
        return { x: from.x + (to.x - from.x) * share, z: from.z + (to.z - from.z) * share };
    }
    const { centre, sweep } = path;
    const [cos, sin] = [Math.cos(sweep * share), Math.sin(sweep * share)];
    const start = { x: from.x - centre.x, z: from.z - centre.z };
    return { x: centre.x + start.x * cos - start.z * sin, z: centre.z + start.x * sin + start.z * cos };
}

/** The unit direction to the left of someone walking along a path. That is into the room it is a side of. */
export function leftOf(path: FloorPath, along: number): FloorPoint {
    if (path.kind === "line") {
        const length = lengthOf(path);
        return { x: (path.from.z - path.to.z) / length, z: (path.to.x - path.from.x) / length };
    }
    const { centre, curveRadius, sweep } = path;
    const point = pointOn(path, along);
    const inward = Math.sign(sweep) / curveRadius;
    return { x: (centre.x - point.x) * inward, z: (centre.z - point.z) * inward };
}

export interface NearestOnPath {
    readonly point: FloorPoint;
    readonly along: number;
    readonly distance: number;
}

export function nearestOn(path: FloorPath, point: FloorPoint): NearestOnPath {
    const along = nearestAlong(path, point);
    const nearest = pointOn(path, along);
    return { point: nearest, along, distance: distanceBetween(nearest, point) };
}

function nearestAlong(path: FloorPath, point: FloorPoint): number {
    const { from, to } = path;
    const length = lengthOf(path);
    if (path.kind === "line") {
        const reach = (point.x - from.x) * (to.x - from.x) + (point.z - from.z) * (to.z - from.z);
        return clamp(reach / length, 0, length);
    }
    const { centre, curveRadius } = path;
    const toPoint = { x: point.x - centre.x, z: point.z - centre.z };
    if (!pointsAtArc(path, toPoint)) {
        return distanceBetween(point, from) <= distanceBetween(point, to) ? 0 : length;
    }
    const start = { x: from.x - centre.x, z: from.z - centre.z };
    const angle = Math.atan2(crossOf(start, toPoint), start.x * toPoint.x + start.z * toPoint.z);
    return Math.min(Math.abs(angle) * curveRadius, length);
}

/** The piece of a path between two places on it. */
export function pieceOf(path: FloorPath, start: number, end: number): FloorPath {
    const from = pointOn(path, start);
    const to = pointOn(path, end);
    if (path.kind === "line") {
        return { ...path, from, to };
    }
    const sweep = (path.sweep * (end - start)) / lengthOf(path);
    return { ...path, from, to, middle: pointOn(path, (start + end) / 2), sweep };
}

/** The same path walked the other way. */
export function reversed(path: FloorPath): FloorPath {
    const { from, to } = path;
    return path.kind === "line" ? { ...path, from: to, to: from } : { ...path, from: to, to: from, sweep: -path.sweep };
}

/** Evenly spaced places along a path, both ends included, no further apart than `gap`. */
export function marksAlong(path: FloorPath, gap: number): number[] {
    const length = lengthOf(path);
    const count = Math.max(1, Math.ceil(length / gap - 1e-9));
    return Array.from({ length: count + 1 }, (_, index) => (length * index) / count);
}

/** The places to join with straight lines to draw a path. */
export function drawingMarks(path: FloorPath): number[] {
    return marksAlong(path, path.kind === "line" ? Number.POSITIVE_INFINITY : CURVE_PIECE);
}

/** What a player bumps into when a path is a wall. */
export function thickened(path: FloorPath, radius: number): Obstacle {
    return path.kind === "line"
        ? { kind: "capsule", from: path.from, to: path.to, radius }
        : { kind: "arc", path, radius };
}

/** How far apart to look for places where two things meet. */
const LOOK_SPACING = 0.1;

export function pointsAlong(path: FloorPath): FloorPoint[] {
    return marksAlong(path, LOOK_SPACING).map((mark) => pointOn(path, mark));
}

/** Whether two things share any floor. */
export function isTouching(a: Obstacle, b: Obstacle): boolean {
    if (a.kind === "box") {
        return b.kind === "box"
            ? a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ
            : isTouching(b, a);
    }
    // Anything else is a line with some thickness.
    const middle: FloorPath = a.kind === "arc" ? a.path : { kind: "line", from: a.from, to: a.to };
    const places = distanceBetween(middle.from, middle.to) === 0 ? [middle.from] : pointsAlong(middle);
    return places.some((point) => clearanceFrom(point, b).distance < a.radius);
}
