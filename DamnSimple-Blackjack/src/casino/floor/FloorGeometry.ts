/** A spot on the casino floor, in metres. +Z is the way a player looks on entering, +X is to their right. */
export interface FloorPoint {
    readonly x: number;
    readonly z: number;
}

/** A line with rounded ends and sides. Equal ends make a disc. */
export interface CapsuleObstacle {
    readonly kind: "capsule";
    readonly from: FloorPoint;
    readonly to: FloorPoint;
    readonly radius: number;
}

/** Part of a circle, at most half of one. */
export interface ArcPath {
    readonly kind: "arc";
    readonly centre: FloorPoint;
    readonly curveRadius: number;
    readonly from: FloorPoint;
    readonly middle: FloorPoint;
    readonly to: FloorPoint;
    /** The angle it turns through, in radians. Positive is anticlockwise on a plan with +Z up and +X right. */
    readonly sweep: number;
}

/** A curved line with rounded ends and sides. */
export interface ArcObstacle {
    readonly kind: "arc";
    readonly path: ArcPath;
    readonly radius: number;
}

export interface FloorRect {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
}

export interface BoxObstacle extends FloorRect {
    readonly kind: "box";
}

export type Obstacle = CapsuleObstacle | ArcObstacle | BoxObstacle;

/** How far a point is outside an obstacle (negative inside), and the unit direction straight out of it. */
export interface Clearance {
    readonly distance: number;
    readonly outX: number;
    readonly outZ: number;
}

export function clamp(value: number, min: number, max: number): number {
    return Math.min(Math.max(value, min), max);
}

export function distanceBetween(a: FloorPoint, b: FloorPoint): number {
    return Math.hypot(b.x - a.x, b.z - a.z);
}

export function rectContains(rect: FloorRect, { x, z }: FloorPoint): boolean {
    return x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ;
}

/** The unit vector of a heading in radians, measured like Babylon's `rotation.y`: 0 is +Z, a quarter turn is +X. */
export function headingVector(heading: number): FloorPoint {
    return { x: Math.sin(heading), z: Math.cos(heading) };
}

/** The smallest turn from one heading to another, from -π to π. */
export function turnBetween(from: number, to: number): number {
    const turn = (to - from) % (2 * Math.PI);
    if (turn > Math.PI) {
        return turn - 2 * Math.PI;
    }
    return turn < -Math.PI ? turn + 2 * Math.PI : turn;
}

/** Above 0 when `b` points to the left of `a`, on a plan with +Z up and +X right. */
export function crossOf(a: FloorPoint, b: FloorPoint): number {
    return a.x * b.z - a.z * b.x;
}

/** Whether a direction from an arc's centre points at the arc. */
export function pointsAtArc({ centre, from, to, sweep }: ArcPath, direction: FloorPoint): boolean {
    const turn = Math.sign(sweep);
    const start = { x: from.x - centre.x, z: from.z - centre.z };
    const end = { x: to.x - centre.x, z: to.z - centre.z };
    return crossOf(start, direction) * turn >= 0 && crossOf(direction, end) * turn >= 0;
}

function clearanceFromArc(point: FloorPoint, { path, radius }: ArcObstacle): Clearance {
    const { centre, curveRadius, from, middle, to } = path;
    const fromCentre = { x: point.x - centre.x, z: point.z - centre.z };
    if (!pointsAtArc(path, fromCentre)) {
        const end = distanceBetween(point, from) < distanceBetween(point, to) ? from : to;
        return clearanceFromCapsule(point, { kind: "capsule", from: end, to: end, radius });
    }
    const reach = Math.hypot(fromCentre.x, fromCentre.z);
    if (reach === 0) {
        // Every part of the arc is as near, so leave away from the middle of it.
        const outX = (centre.x - middle.x) / curveRadius;
        return { distance: curveRadius - radius, outX, outZ: (centre.z - middle.z) / curveRadius };
    }
    const outward = reach >= curveRadius ? 1 : -1;
    return {
        distance: Math.abs(reach - curveRadius) - radius,
        outX: (fromCentre.x / reach) * outward,
        outZ: (fromCentre.z / reach) * outward,
    };
}

function clearanceFromCapsule({ x, z }: FloorPoint, { from, to, radius }: CapsuleObstacle): Clearance {
    const alongX = to.x - from.x;
    const alongZ = to.z - from.z;
    const lengthSquared = alongX * alongX + alongZ * alongZ;
    const t = lengthSquared === 0 ? 0 : clamp(((x - from.x) * alongX + (z - from.z) * alongZ) / lengthSquared, 0, 1);
    const awayX = x - (from.x + alongX * t);
    const awayZ = z - (from.z + alongZ * t);
    const away = Math.hypot(awayX, awayZ);
    if (away > 0) {
        return { distance: away - radius, outX: awayX / away, outZ: awayZ / away };
    }
    // Dead centre has no way out of its own, so leave across the line.
    const length = Math.sqrt(lengthSquared);
    return length === 0
        ? { distance: -radius, outX: 0, outZ: -1 }
        : { distance: -radius, outX: -alongZ / length, outZ: alongX / length };
}

function clearanceFromBox(point: FloorPoint, box: BoxObstacle): Clearance {
    if (!rectContains(box, point)) {
        const awayX = point.x - clamp(point.x, box.minX, box.maxX);
        const awayZ = point.z - clamp(point.z, box.minZ, box.maxZ);
        const distance = Math.hypot(awayX, awayZ);
        return { distance, outX: awayX / distance, outZ: awayZ / distance };
    }
    const west: Clearance = { distance: box.minX - point.x, outX: -1, outZ: 0 };
    const otherSides: Clearance[] = [
        { distance: point.x - box.maxX, outX: 1, outZ: 0 },
        { distance: box.minZ - point.z, outX: 0, outZ: -1 },
        { distance: point.z - box.maxZ, outX: 0, outZ: 1 },
    ];
    return otherSides.reduce((nearest, side) => (side.distance > nearest.distance ? side : nearest), west);
}

export function clearanceFrom(point: FloorPoint, obstacle: Obstacle): Clearance {
    switch (obstacle.kind) {
        case "capsule":
            return clearanceFromCapsule(point, obstacle);
        case "arc":
            return clearanceFromArc(point, obstacle);
        case "box":
            return clearanceFromBox(point, obstacle);
    }
}
