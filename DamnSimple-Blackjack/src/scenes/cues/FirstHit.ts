import type { FlatVector } from "../../casino/motion/FlatSurface";

export interface RoundThing {
    readonly position: FlatVector;
    readonly radius: number;
}

/** What a piece meets first on a straight way. */
export interface FirstHit {
    /** How far its middle gets. */
    readonly distance: number;
    /** The thing's place in the list, or null if the piece meets none on its way. */
    readonly index: number | null;
    /** The unit direction that the thing is pushed in. */
    readonly push: FlatVector | null;
}

/**
 * Looks along a straight way for what a piece meets first.
 * @param way A unit direction.
 * @param farthest How far to look.
 */
export function findFirstHit(
    { position, radius }: RoundThing,
    way: FlatVector,
    things: readonly (RoundThing | null)[],
    farthest: number,
): FirstHit {
    let first: FirstHit = { distance: farthest, index: null, push: null };
    things.forEach((thing, index) => {
        if (thing === null) {
            return;
        }
        const off = { x: thing.position.x - position.x, z: thing.position.z - position.z };
        const ahead = off.x * way.x + off.z * way.z;
        const aside = off.x * way.z - off.z * way.x;
        const reach = radius + thing.radius;
        if (ahead <= 0 || Math.abs(aside) >= reach) {
            return;
        }
        const distance = Math.max(0, ahead - Math.sqrt(reach * reach - aside * aside));
        if (distance < first.distance) {
            const push = { x: (off.x - way.x * distance) / reach, z: (off.z - way.z * distance) / reach };
            first = { distance, index, push };
        }
    });
    return first;
}

/** How far a piece gets before its middle leaves a rectangle round 0. */
export function distanceToEdge({ x, z }: FlatVector, way: FlatVector, halfLength: number, halfWidth: number): number {
    const along = (from: number, step: number, half: number): number =>
        Math.abs(step) < 1e-9 ? Number.POSITIVE_INFINITY : (Math.sign(step) * half - from) / step;
    return Math.max(0, Math.min(along(x, way.x, halfLength), along(z, way.z, halfWidth)));
}
