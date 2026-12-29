import { crossOf, distanceBetween, FloorPoint } from "./FloorGeometry";
import { FloorLayout, FloorNook, FloorRoom, FloorStation, WALL_RADIUS } from "./FloorLayout";
import { outlineContains } from "./FloorOutline";
import { nearestOn } from "./FloorPath";
import { DOOR_SIGN, DoorwaySide, doorwaySides, isOutdoors } from "./FloorSurfaces";
import { STATION_KINDS, StationKindId } from "./StationKinds";

/** Closer to a doorway than this, in metres, a player can look into both rooms whichever side they are on. */
const IN_DOORWAY = 0.6;
/** Added to each end of a doorway, in metres, so that nothing goes missing at the edge of the view through it. */
const MARGIN = 0.3;

/** In metres. Somebody in line with a wall counts as in front of it, however their place was rounded. */
const ROUNDING = 1e-6;

/** Everything between two directions, less than half a turn apart, with the first on the right. */
interface Wedge {
    readonly right: FloorPoint;
    readonly left: FloorPoint;
}

/** Something in a room: all of the room, or whatever fits in a circle. */
export interface Place {
    readonly roomId: string;
    readonly circle?: { readonly centre: FloorPoint; readonly radius: number };
    /** For what hangs on a wall and shows only from in front: the unit direction that it faces. */
    readonly facing?: FloorPoint;
}

/**
 * What somebody at a place can see, whichever way they turn. It may count something that is just out of sight, but
 * never leaves out what can be seen.
 */
export interface Sight {
    /** The ids of the rooms that they can see any of. Somewhere outside every room, that is all of them. */
    readonly rooms: ReadonlySet<string>;
    sees(place: Place): boolean;
}

/** How far a station of a kind reaches from its middle, stools and all, in metres. */
export function reachOf(kind: StationKindId): number {
    const { space } = STATION_KINDS[kind];
    return (space.shape === "table" ? space.length : Math.hypot(space.width, space.depth)) / 2 + STOOL_REACH;
}
const STOOL_REACH = 0.4;

export function placeOfStation({ roomId, kind, centre }: FloorStation): Place {
    return { roomId, circle: { centre, radius: reachOf(kind) } };
}

export function placeOfNook({ roomId, outline: { bounds } }: FloorNook): Place {
    const { minX, maxX, minZ, maxZ } = bounds;
    const centre = { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
    return { roomId, circle: { centre, radius: Math.hypot(maxX - minX, maxZ - minZ) / 2 + WALL_RADIUS } };
}

/** Where the sign over one side of a doorway hangs. */
export function placeOfSign({ doorway: { centre }, room, facing }: Pick<DoorwaySide, "doorway" | "room" | "facing">) {
    return { roomId: room.id, circle: { centre, radius: DOOR_SIGN.width / 2 + WALL_RADIUS }, facing };
}

/** Everything that can be seen from a place on the floor. */
export function sightFrom(layout: FloorLayout, eye: FloorPoint): Sight {
    const views = viewsFrom(layout, eye);
    return {
        rooms: new Set(views.keys()),
        sees: ({ roomId, circle, facing }) => {
            const own = views.get(roomId);
            if (own === undefined || circle === undefined) {
                return own !== undefined;
            }
            const away = { x: circle.centre.x - eye.x, z: circle.centre.z - eye.z };
            if (facing !== undefined && away.x * facing.x + away.z * facing.z > ROUNDING) {
                return false;
            }
            return own.some((view) => view === null || isInWedge(view, away, circle.radius));
        },
    };
}

/** Whether any of a circle is in a wedge. Its middle is given from where the wedge starts. */
function isInWedge({ right, left }: Wedge, middle: FloorPoint, radius: number): boolean {
    return (
        (crossOf(right, middle) >= 0 && crossOf(middle, left) >= 0) ||
        [right, left].some((way) => {
            const length = Math.hypot(way.x, way.z);
            const along = Math.max(0, (middle.x * way.x + middle.z * way.z) / length);
            return Math.hypot(middle.x - (way.x / length) * along, middle.z - (way.z / length) * along) < radius;
        })
    );
}

/** The parts of each room that can be seen, by its id. Null is all of the room. */
function viewsFrom(layout: FloorLayout, eye: FloorPoint): ReadonlyMap<string, readonly (Wedge | null)[]> {
    const { rooms } = layout;
    const sides = doorwaySides(layout);
    const seen = new Map<string, (Wedge | null)[]>();
    const isOut = (room: FloorRoom): boolean => isOutdoors(room);

    const look = (room: FloorRoom, view: Wedge | null, passed: readonly DoorwaySide["doorway"][]): void => {
        seen.set(room.id, [...(seen.get(room.id) ?? []), view]);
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
        const gardens = rooms.filter((garden) => isOut(garden) && !seen.has(garden.id));
        gardens.forEach(({ id }) => seen.set(id, []));
        gardens.forEach((garden) => look(garden, null, passed));
    };

    const here = rooms.filter(({ outline }) => outlineContains(outline, eye));
    const inDoorway = sides.filter(({ path }) => nearestOn(path, eye).distance < IN_DOORWAY).map(({ room }) => room);
    const starts = new Set([...here, ...inDoorway]);
    if (starts.size === 0) {
        return new Map(rooms.map(({ id }) => [id, [null]]));
    }
    starts.forEach((room) => enter(room, null, []));
    return seen;
}

/** What a doorway shows of the room behind it, or null from behind it. */
function viewThrough({ doorway: { centre }, facing, path }: DoorwaySide, eye: FloorPoint): Wedge | null {
    const isInFront = (eye.x - centre.x) * facing.x + (eye.z - centre.z) * facing.z > -ROUNDING;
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
