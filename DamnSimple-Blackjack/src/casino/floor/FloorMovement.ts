import { clamp, clearanceFrom, distanceBetween, FloorPoint, headingVector, rectContains } from "./FloorGeometry";
import { FloorLayout, PLAYER_RADIUS } from "./FloorLayout";

/** Shorter than the player is wide, so no step can jump a wall however long the frame was. */
const MAX_STEP = 0.1;
/** Overlap too small to see. Without it, rounding would keep pushing a player who only touches a wall. */
const TOUCH_TOLERANCE = 1e-6;
const MAX_PUSHES = 16;
/** How finely, and how far out, to look for somewhere to stand near a click. */
const SEARCH_SPACING = 0.1;
const SEARCH_LIMIT = 5;
/** A walk that closes less than this share of its step on the target has nowhere left to slide. */
const MIN_PROGRESS = 0.02;

export interface WalkResult {
    readonly position: FloorPoint;
    /** `arrived` at the target, `blocked` by something in the way, or still `walking`. */
    readonly status: "arrived" | "blocked" | "walking";
}

/** Pushes a player out of whatever they overlap most until they overlap nothing, or null if they do not fit. */
function pushOut(layout: FloorLayout, start: FloorPoint): FloorPoint | null {
    let point = start;
    for (let push = 0; push <= MAX_PUSHES; push++) {
        let deepest = { distance: Number.POSITIVE_INFINITY, outX: 0, outZ: 0 };
        for (const obstacle of layout.obstacles) {
            const clearance = clearanceFrom(point, obstacle);
            if (clearance.distance < deepest.distance) {
                deepest = clearance;
            }
        }
        const overlap = PLAYER_RADIUS - deepest.distance;
        if (overlap <= TOUCH_TOLERANCE) {
            return point;
        }
        point = { x: point.x + deepest.outX * overlap, z: point.z + deepest.outZ * overlap };
    }
    return null;
}

/** Whether a player fits at a point: inside a room and clear of every wall and station. */
export function canStandAt(layout: FloorLayout, point: FloorPoint): boolean {
    return (
        layout.rooms.some((room) => rectContains(room, point)) &&
        layout.obstacles.every(
            (obstacle) => clearanceFrom(point, obstacle).distance >= PLAYER_RADIUS - 2 * TOUCH_TOLERANCE,
        )
    );
}

/** Moves a player by an offset, sliding along anything in the way. They always end where they can stand. */
export function moveOnFloor(layout: FloorLayout, from: FloorPoint, offset: FloorPoint): FloorPoint {
    const length = Math.hypot(offset.x, offset.z);
    if (!Number.isFinite(length) || length === 0) {
        return from;
    }
    const steps = Math.ceil(length / MAX_STEP);
    let position = from;
    for (let step = 0; step < steps; step++) {
        const next = pushOut(layout, { x: position.x + offset.x / steps, z: position.z + offset.z / steps });
        if (next === null) {
            return position;
        }
        position = next;
    }
    return position;
}

/**
 * Where a player goes for a point they clicked: the point itself, or if that is in a wall or a table,
 * the nearest place they can stand, to within `SEARCH_SPACING`. A click outside counts as one on the
 * nearest edge of the floor.
 */
export function clampToFloor(layout: FloorLayout, target: FloorPoint): FloorPoint {
    const centre = nearestInRooms(layout, target);
    if (canStandAt(layout, centre)) {
        return centre;
    }
    for (let radius = SEARCH_SPACING; radius <= SEARCH_LIMIT; radius += SEARCH_SPACING) {
        const count = Math.ceil((2 * Math.PI * radius) / SEARCH_SPACING);
        for (let index = 0; index < count; index++) {
            const out = headingVector((2 * Math.PI * index) / count);
            const point = { x: centre.x + out.x * radius, z: centre.z + out.z * radius };
            if (canStandAt(layout, point)) {
                return point;
            }
        }
    }
    return layout.spawn.position;
}

/** The nearest point to a target that is inside some room. */
function nearestInRooms(layout: FloorLayout, target: FloorPoint): FloorPoint {
    let nearest = layout.spawn.position;
    for (const room of layout.rooms) {
        const point = {
            x: clamp(target.x, room.minX, room.maxX),
            z: clamp(target.z, room.minZ, room.maxZ),
        };
        if (distanceBetween(point, target) < distanceBetween(nearest, target)) {
            nearest = point;
        }
    }
    return nearest;
}

/** Walks a player up to `distance` straight toward a target, sliding along anything in the way. */
export function walkToward(layout: FloorLayout, from: FloorPoint, target: FloorPoint, distance: number): WalkResult {
    const remaining = distanceBetween(from, target);
    if (remaining <= TOUCH_TOLERANCE) {
        return { position: from, status: "arrived" };
    }
    const step = Math.min(distance, remaining);
    const position = moveOnFloor(layout, from, {
        x: ((target.x - from.x) / remaining) * step,
        z: ((target.z - from.z) / remaining) * step,
    });
    const left = distanceBetween(position, target);
    if (left <= TOUCH_TOLERANCE * 10) {
        return { position, status: "arrived" };
    }
    return { position, status: remaining - left < step * MIN_PROGRESS ? "blocked" : "walking" };
}
