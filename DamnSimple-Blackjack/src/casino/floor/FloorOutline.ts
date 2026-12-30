import { ArcPath, crossOf, distanceBetween, FloorPoint, FloorRect, pointsAtArc, rectContains } from "./FloorGeometry";
import { drawingMarks, FloorPath, nearestOn, pointOn, sideBetween } from "./FloorPath";

/** A corner of a room, and how the side from it to the next corner bends. */
export interface OutlineCorner extends FloorPoint {
    /** How far the middle of the side bulges out of the room, or into it if below 0. A straight side has none. */
    readonly bend?: number;
}

/** The floor inside a closed line of straight and curved sides, each with the inside on its left. */
export interface FloorOutline {
    readonly sides: readonly FloorPath[];
    readonly bounds: FloorRect;
}

/** Twice the area inside a line of points, below 0 if they run clockwise. */
function doubleArea(points: readonly FloorPoint[]): number {
    return points.reduce((sum, point, index) => sum + crossOf(point, points[(index + 1) % points.length]), 0);
}

/** Corners may run either way round. Two are enough if both sides bend: that is how a round room is made. */
export function outlineThrough(corners: readonly OutlineCorner[]): FloorOutline {
    const sides = sidesByCorner(corners);
    if (doubleArea(corners) < 0) {
        sides.reverse();
    }
    return { sides, bounds: boundsOf(sides) };
}

/** The side that starts at each corner, in the order of the corners. Each has the inside on its left. */
export function sidesByCorner(corners: readonly OutlineCorner[]): FloorPath[] {
    const isClockwise = doubleArea(corners) < 0;
    return corners.map((corner, index) => {
        const [here, next] = [bare(corner), bare(corners[(index + 1) % corners.length])];
        const bend = corner.bend ?? 0;
        return isClockwise ? sideBetween(next, here, bend) : sideBetween(here, next, bend);
    });
}

function bare({ x, z }: FloorPoint): FloorPoint {
    return { x, z };
}

function boundsOf(sides: readonly FloorPath[]): FloorRect {
    const points = sides.flatMap((side) => [side.from, ...(side.kind === "arc" ? farthestPoints(side) : [])]);
    return {
        minX: Math.min(...points.map(({ x }) => x)),
        maxX: Math.max(...points.map(({ x }) => x)),
        minZ: Math.min(...points.map(({ z }) => z)),
        maxZ: Math.max(...points.map(({ z }) => z)),
    };
}

/** The most easterly, westerly, northerly and southerly points of an arc's circle that are on the arc. */
function farthestPoints(arc: ArcPath): FloorPoint[] {
    const { centre, curveRadius } = arc;
    return [
        { x: 1, z: 0 },
        { x: -1, z: 0 },
        { x: 0, z: 1 },
        { x: 0, z: -1 },
    ]
        .filter((direction) => pointsAtArc(arc, direction))
        .map(({ x, z }) => ({ x: centre.x + x * curveRadius, z: centre.z + z * curveRadius }));
}

/** Whether a point is inside: a line from it due east then crosses the outline an odd number of times. */
export function outlineContains({ sides, bounds }: FloorOutline, point: FloorPoint): boolean {
    return rectContains(bounds, point) && sides.reduce((sum, side) => sum + crossings(side, point), 0) % 2 === 1;
}

/** Counts a crossing at the lower end of a piece and not at the upper, so that none is counted twice at a corner. */
function crossings(side: FloorPath, { x, z }: FloorPoint): number {
    const spans = (a: number, b: number): boolean => a > z !== b > z;
    const { from, to } = side;
    if (side.kind === "line") {
        return spans(from.z, to.z) && from.x + ((z - from.z) / (to.z - from.z)) * (to.x - from.x) > x ? 1 : 0;
    }
    const { centre, curveRadius, middle } = side;
    const across = Math.sqrt(Math.max(0, curveRadius ** 2 - (z - centre.z) ** 2));
    const crosses = (a: number, b: number, eastOfCentre: boolean): number => {
        const crossingX = eastOfCentre ? centre.x + across : centre.x - across;
        return spans(a, b) && crossingX > x ? 1 : 0;
    };
    // Where an arc turns back north or south, each part of it crosses once.
    const turningPoint = [1, -1].find(
        (north) =>
            pointsAtArc(side, { x: 0, z: north }) && from.x > centre.x !== to.x > centre.x && isBetween(side, north),
    );
    if (turningPoint === undefined) {
        return crosses(from.z, to.z, middle.x > centre.x);
    }
    const turningZ = centre.z + turningPoint * curveRadius;
    return crosses(from.z, turningZ, from.x > centre.x) + crosses(turningZ, to.z, to.x > centre.x);
}

/** Whether an arc passes its most northerly (1) or southerly (-1) point, and does not merely start or end there. */
function isBetween({ centre, curveRadius, from, to }: ArcPath, north: number): boolean {
    const turn = { x: centre.x, z: centre.z + north * curveRadius };
    return distanceBetween(turn, from) > 1e-9 && distanceBetween(turn, to) > 1e-9;
}

/** The point itself if it is inside, or else the nearest one on the outline. */
export function nearestInside(outline: FloorOutline, point: FloorPoint): FloorPoint {
    if (outlineContains(outline, point)) {
        return point;
    }
    const [first, ...others] = outline.sides.map((side) => nearestOn(side, point));
    return others.reduce((nearest, candidate) => (candidate.distance < nearest.distance ? candidate : nearest), first)
        .point;
}

/** The outline as points to join with straight lines, close enough together that its curves look round. */
export function outlinePoints({ sides }: FloorOutline): FloorPoint[] {
    return sides.flatMap((side) =>
        drawingMarks(side)
            .slice(0, -1)
            .map((mark) => pointOn(side, mark)),
    );
}

/** The same line of points, this far inside the one that they make. */
export function insetPoints(points: readonly FloorPoint[], by: number): FloorPoint[] {
    const inward = points.map((from, index) => {
        const to = points[(index + 1) % points.length];
        const length = distanceBetween(from, to);
        return { x: (from.z - to.z) / length, z: (to.x - from.x) / length };
    });
    return points.map(({ x, z }, index) => {
        const [before, after] = [inward[(index + points.length - 1) % points.length], inward[index]];
        const share = by / (1 + before.x * after.x + before.z * after.z);
        return { x: x + (before.x + after.x) * share, z: z + (before.z + after.z) * share };
    });
}

export function outlineArea(outline: FloorOutline): number {
    return doubleArea(outlinePoints(outline)) / 2;
}

/** Cuts the floor inside a line of points into triangles, as three indices each, by cutting off one corner at a time. */
export function triangulate(points: readonly FloorPoint[]): [number, number, number][] {
    const left = points.map((_, index) => index);
    const triangles: [number, number, number][] = [];
    while (left.length > 2) {
        const ear = left.findIndex((_, place) => isEar(points, left, place));
        // Only a line that crosses itself has no corner to cut off. Any will do then, so that this always ends.
        const place = Math.max(ear, 0);
        triangles.push(cornerAt(left, place));
        left.splice(place, 1);
    }
    return triangles;
}

function cornerAt(left: readonly number[], place: number): [number, number, number] {
    const { length } = left;
    return [left[(place + length - 1) % length], left[place], left[(place + 1) % length]];
}

function isEar(points: readonly FloorPoint[], left: readonly number[], place: number): boolean {
    const corner = cornerAt(left, place);
    const [a, b, c] = corner.map((index) => points[index]);
    const isLeftOf = (from: FloorPoint, to: FloorPoint, point: FloorPoint): boolean =>
        crossOf({ x: to.x - from.x, z: to.z - from.z }, { x: point.x - from.x, z: point.z - from.z }) >= 0;
    return (
        crossOf({ x: b.x - a.x, z: b.z - a.z }, { x: c.x - b.x, z: c.z - b.z }) >= 0 &&
        left.every((index) => {
            const point = points[index];
            return corner.includes(index) || !(isLeftOf(a, b, point) && isLeftOf(b, c, point) && isLeftOf(c, a, point));
        })
    );
}
