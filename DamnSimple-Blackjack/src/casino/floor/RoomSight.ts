import { crossOf, distanceBetween, FloorPoint } from "./FloorGeometry";
import { FloorLayout, FloorRoom } from "./FloorLayout";
import { outlineContains } from "./FloorOutline";
import { nearestOn } from "./FloorPath";
import { DoorwaySide, doorwaySides, isOutdoors } from "./FloorSurfaces";

/** Closer to a doorway than this, in metres, a player can look into both rooms whichever side they are on. */
const IN_DOORWAY = 0.6;
/** Added to each end of a doorway, in metres, so that nothing goes missing at the edge of the view through it. */
const MARGIN = 0.3;

/** Everything between two directions, less than half a turn apart, with the first on the right. */
interface Wedge {
    readonly right: FloorPoint;
    readonly left: FloorPoint;
}

/**
 * The ids of the rooms that somebody at a place can see any of, whichever way they turn. It may name a room that
 * is just out of sight, but never leaves out one that can be seen. Somewhere outside every room, that is all of them.
 */
export function roomsSeenFrom(layout: FloorLayout, eye: FloorPoint): ReadonlySet<string> {
    const { rooms } = layout;
    const sides = doorwaySides(layout);
    const seen = new Set<string>();
    const isOut = (room: FloorRoom): boolean => isOutdoors(room);

    const look = (room: FloorRoom, view: Wedge | null, passed: readonly DoorwaySide["doorway"][]): void => {
        seen.add(room.id);
        for (const side of sides) {
            if (side.room !== room || passed.includes(side.doorway)) {
                continue;
            }
            const beyond = viewThrough(side, eye);
            const both = beyond === null ? null : view === null ? beyond : overlapOf(view, beyond);
            if (both !== null) {
                enter(side.leadsTo, both, [...passed, side.doorway]);
            }
        }
    };
    const enter = (room: FloorRoom, view: Wedge | null, passed: readonly DoorwaySide["doorway"][]): void => {
        if (!isOut(room)) {
            look(room, view, passed);
            return;
        }
        // Hedges and fences are low, so whoever sees one garden sees them all, and through any doorway there.
        if (!seen.has(room.id)) {
            rooms.filter(isOut).forEach(({ id }) => seen.add(id));
            rooms.filter(isOut).forEach((garden) => look(garden, null, passed));
        }
    };

    const here = rooms.filter(({ outline }) => outlineContains(outline, eye));
    const inDoorway = sides.filter(({ path }) => nearestOn(path, eye).distance < IN_DOORWAY).map(({ room }) => room);
    const starts = new Set([...here, ...inDoorway]);
    if (starts.size === 0) {
        return new Set(rooms.map(({ id }) => id));
    }
    starts.forEach((room) => enter(room, null, []));
    return seen;
}

/** What a doorway shows of the room behind it, or null from behind it. */
function viewThrough({ doorway: { centre }, facing, path }: DoorwaySide, eye: FloorPoint): Wedge | null {
    const isInFront = (eye.x - centre.x) * facing.x + (eye.z - centre.z) * facing.z > 0;
    if (!isInFront) {
        return null;
    }
    const width = distanceBetween(path.from, path.to);
    const along = { x: (path.to.x - path.from.x) / width, z: (path.to.z - path.from.z) / width };
    const from = { x: path.from.x - along.x * MARGIN - eye.x, z: path.from.z - along.z * MARGIN - eye.z };
    const to = { x: path.to.x + along.x * MARGIN - eye.x, z: path.to.z + along.z * MARGIN - eye.z };
    return crossOf(from, to) > 0 ? { right: from, left: to } : { right: to, left: from };
}

function overlapOf(a: Wedge, b: Wedge): Wedge | null {
    const right = crossOf(a.right, b.right) > 0 ? b.right : a.right;
    const left = crossOf(a.left, b.left) > 0 ? a.left : b.left;
    return crossOf(right, left) > 0 && contains(a, right, left) && contains(b, right, left) ? { right, left } : null;
}

/** Whether the middle between two directions is in a wedge. */
function contains({ right, left }: Wedge, a: FloorPoint, b: FloorPoint): boolean {
    const [lengthA, lengthB] = [Math.hypot(a.x, a.z), Math.hypot(b.x, b.z)];
    const middle = { x: a.x / lengthA + b.x / lengthB, z: a.z / lengthA + b.z / lengthB };
    return crossOf(right, middle) >= 0 && crossOf(middle, left) >= 0;
}
