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

export interface FloorRect {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
}

export interface BoxObstacle extends FloorRect {
    readonly kind: "box";
}

export type Obstacle = CapsuleObstacle | BoxObstacle;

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
    return obstacle.kind === "capsule" ? clearanceFromCapsule(point, obstacle) : clearanceFromBox(point, obstacle);
}
