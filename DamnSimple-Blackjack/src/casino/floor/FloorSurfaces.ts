import { ENCLOSURE_HEIGHTS } from "./CasinoMap";
import { crossOf, distanceBetween, FloorPoint, headingVector } from "./FloorGeometry";
import { Doorway, FloorLayout, FloorNook, FloorRoom, FloorStation, WALL_RADIUS } from "./FloorLayout";
import { drawingMarks, FloorPath, leftOf, lengthOf, marksAlong, nearestOn, pointOn, reversed } from "./FloorPath";
import { STATION_KINDS } from "./StationKinds";
import { outlineContains } from "./FloorOutline";
import { TABLE_TOP_HEIGHT } from "./StationPlacement";

/** In metres. */
export const CABINET_HEIGHT = 1.9;

/** The size of the sign over each side of a doorway, in metres. */
export const DOOR_SIGN = { width: 2.5, height: 0.66, depth: 0.12 };
const SIGN_GAP = 0.12;

/** How high the sign over a doorway hangs, from its lower edge to its upper one. */
export function signHeights({ height }: Doorway): { bottom: number; top: number } {
    return { bottom: height + SIGN_GAP, top: height + SIGN_GAP + DOOR_SIGN.height };
}

/** One flat piece of wall, from floor level `bottom` to `top`. */
export interface WallPanel {
    readonly from: FloorPoint;
    readonly to: FloorPoint;
    readonly bottom: number;
    readonly top: number;
    /** The unit direction the wall faces at each end. They differ on a curve, which makes it look round. */
    readonly facings: readonly [FloorPoint, FloorPoint];
    /** How far along its wall the panel starts, so that wallpaper runs on from one to the next. */
    readonly start: number;
}

/** One side of a doorway: what a player sees on it from `room`, and the room it leads to. */
export interface DoorwaySide {
    readonly doorway: Doorway;
    readonly room: FloorRoom;
    readonly leadsTo: FloorRoom;
    /** The unit direction from the doorway into `room`. */
    readonly facing: FloorPoint;
    /** The opening, with `room` on its left. */
    readonly path: FloorPath;
}

/** How high the ceiling over a station is, or null under the sky. A nook may have a ceiling of its own. */
export function ceilingOver({ rooms, nooks }: FloorLayout, { centre, roomId }: FloorStation): number | null {
    const room = rooms.find(({ id }) => id === roomId)!;
    const nook = nooks.find(({ outline, ceiling }) => ceiling !== null && outlineContains(outline, centre));
    return nook?.ceiling ?? (isOutdoors(room) ? null : room.height);
}

export function isOutdoors({ enclosure }: FloorRoom): boolean {
    return enclosure !== "walls";
}

/** The two sides of every doorway. */
export function doorwaySides({ rooms, doorways }: FloorLayout): DoorwaySide[] {
    const roomOf = (id: string): FloorRoom => rooms.find((room) => room.id === id)!;
    return doorways.flatMap((doorway) => {
        const { facing, path } = doorway;
        const [first, second] = doorway.roomIds.map(roomOf);
        return [
            { doorway, room: first, leadsTo: second, facing, path },
            { doorway, room: second, leadsTo: first, facing: scaled(facing, -1), path: reversed(path) },
        ];
    });
}

function scaled({ x, z }: FloorPoint, by: number): FloorPoint {
    return { x: x * by, z: z * by };
}

/** One face of a wall. */
interface Face {
    /** 1 for the face on the left of the path, inside the room, and -1 for the one outside. */
    readonly side: 1 | -1;
    /** How far the face stands out from the middle of the wall. */
    readonly out: number;
    readonly top: number;
}

/** One face of a wall that follows a path, in flat pieces. */
function panelsAlong(path: FloorPath, marks: readonly number[], { side, out, top }: Face, bottom = 0): WallPanel[] {
    const ends = marks.map((mark) => {
        const facing = scaled(leftOf(path, mark), side);
        const { x, z } = pointOn(path, mark);
        return { point: { x: x + facing.x * out, z: z + facing.z * out }, facing };
    });
    return ends.slice(1).map((to, index) => ({
        from: ends[index].point,
        to: to.point,
        bottom,
        top,
        facings: [ends[index].facing, to.facing],
        start: marks[index],
    }));
}

/** Rounds off the corners that a room's walls turn away at, where the faces of the two walls do not meet. */
function cornerPanels({ outline: { sides } }: FloorRoom, face: Face): WallPanel[] {
    return sides.flatMap((next, index) => {
        const last = sides[(index + sides.length - 1) % sides.length];
        const [before, after] = [leftOf(last, lengthOf(last)), leftOf(next, 0)];
        const turn = Math.atan2(crossOf(before, after), before.x * after.x + before.z * after.z);
        if (turn * face.side > -1e-3) {
            return [];
        }
        const count = Math.ceil(Math.abs(turn) / 0.4);
        const ends = Array.from({ length: count + 1 }, (_, step) => {
            const [cos, sin] = [Math.cos((turn * step) / count), Math.sin((turn * step) / count)];
            const facing = scaled(
                { x: before.x * cos - before.z * sin, z: before.x * sin + before.z * cos },
                face.side,
            );
            return { point: { x: next.from.x + facing.x * face.out, z: next.from.z + facing.z * face.out }, facing };
        });
        return ends.slice(1).map((to, step) => ({
            from: ends[step].point,
            to: to.point,
            bottom: 0,
            top: face.top,
            facings: [ends[step].facing, to.facing] as const,
            start: 0,
        }));
    });
}

function wallFaces(layout: FloorLayout, room: FloorRoom, face: Face): WallPanel[] {
    const walls = room.walls.flatMap((path) => panelsAlong(path, drawingMarks(path), face));
    const lintels = doorwaySides(layout)
        .filter((side) => side.room === room)
        .flatMap(({ path, doorway }) => panelsAlong(path, drawingMarks(path), face, doorway.height));
    return [...walls, ...lintels, ...cornerPanels(room, face)];
}

/** Everything that closes an indoor room in: its walls, and the pieces above its doorways. */
export function wallPanels(layout: FloorLayout, room: FloorRoom): WallPanel[] {
    return wallFaces(layout, room, { side: 1, out: WALL_RADIUS, top: room.height });
}

/** How far the front of a building rises above the ceilings inside. */
const PARAPET = 0.4;

/**
 * An indoor room from outside, for whoever sees it from an outdoor one. It lies just under the surface of a
 * room that shares the wall, so it only shows where nothing else covers it.
 */
export function outerWallPanels(layout: FloorLayout, room: FloorRoom): WallPanel[] {
    return wallFaces(layout, room, { side: -1, out: WALL_RADIUS - 0.01, top: room.height + PARAPET });
}

/** Both faces of a beam that follows a path, such as the one over a doorway. */
export function beamPanels(path: FloorPath, halfDepth: number, bottom: number, top: number): WallPanel[] {
    return ([1, -1] as const).flatMap((side) =>
        panelsAlong(path, drawingMarks(path), { side, out: halfDepth, top }, bottom),
    );
}

/** How high the dividers round a nook stand: low enough to look over. */
export const DIVIDER_HEIGHT = 1;
/** The edge round a nook's own ceiling. It hides the ends of lamp cords, which are made for a usual ceiling. */
const VALANCE = { below: 0.12, above: 0.3 };

/** The edge that hangs round a nook's own ceiling, or nothing if it has none. */
export function valancePanels({ outline, ceiling }: FloorNook): WallPanel[] {
    if (ceiling === null) {
        return [];
    }
    const top = Math.max(ceiling, ENCLOSURE_HEIGHTS.walls) + VALANCE.above;
    return outline.sides.flatMap((side) => beamPanels(side, 0.02, ceiling - VALANCE.below, top));
}

/** The outline of a strip along a path, as corners to join with straight lines. */
export function stripAlong(path: FloorPath, halfDepth: number, marks = drawingMarks(path)): FloorPoint[] {
    const edge = (side: 1 | -1): FloorPoint[] =>
        marks.map((mark) => {
            const [point, left] = [pointOn(path, mark), leftOf(path, mark)];
            return { x: point.x + left.x * halfDepth * side, z: point.z + left.z * halfDepth * side };
        });
    return [...edge(-1), ...edge(1).reverse()];
}

/** How far the back of a flat sign hangs out from the middle of the wall. The ends of a wide one would touch a hollow wall. */
export function signOffset(path: FloorPath): number {
    if (path.kind === "line" || path.sweep < 0) {
        return WALL_RADIUS;
    }
    const faceRadius = path.curveRadius - WALL_RADIUS;
    const halfWidth = Math.min(DOOR_SIGN.width / 2, faceRadius);
    return WALL_RADIUS + faceRadius - Math.sqrt(faceRadius ** 2 - halfWidth ** 2);
}

const SPACE_STEP = 0.05;

/** How far a room goes on from a point in one direction, in steps, up to the most that matters. */
export function spaceBeside({ outline }: FloorRoom, from: FloorPoint, way: FloorPoint, most: number): number {
    let space = 0;
    while (space < most) {
        const reach = space + SPACE_STEP + WALL_RADIUS;
        if (!outlineContains(outline, { x: from.x + way.x * reach, z: from.z + way.z * reach })) {
            break;
        }
        space += SPACE_STEP;
    }
    return Math.min(space, most);
}

/** How long the pieces of a hedge are, and how far apart the posts of a fence stand, in metres. */
const HEDGE_PIECE = 0.3;
const POST_SPACING = 1.5;
const HEDGE_HALF_DEPTH = WALL_RADIUS;
const FENCE_HALF_DEPTH = 0.03;

/** What goes round an outdoor room: the faces and the tops of its hedge or fence, and where a fence has its posts. */
export interface Border {
    readonly panels: readonly WallPanel[];
    readonly tops: readonly (readonly FloorPoint[])[];
    readonly posts: readonly FloorPoint[];
}

/** The hedge or fence of an outdoor room, leaving out what another room's wall, hedge or fence already closes. */
export function borderOf({ rooms }: FloorLayout, room: FloorRoom): Border {
    const others = rooms.filter((other, index) => !isOutdoors(other) || index < rooms.indexOf(room));
    const isOpen = (path: FloorPath, along: number): boolean => {
        const point = pointOn(path, along);
        return !others.some(({ outline }) =>
            outline.sides.some((side) => nearestOn(side, point).distance < WALL_RADIUS),
        );
    };
    const out = room.enclosure === "hedge" ? HEDGE_HALF_DEPTH : FENCE_HALF_DEPTH;
    const top = room.height;
    const pieces = room.walls.flatMap((path) => {
        const marks = marksAlong(path, HEDGE_PIECE);
        return marks
            .slice(1)
            .map((mark, index) => ({ path, marks: [marks[index], mark] }))
            .filter(({ marks: [start, end] }) => isOpen(path, (start + end) / 2));
    });
    const panels = pieces.flatMap(({ path, marks }) =>
        ([1, -1] as const).flatMap((side) => panelsAlong(path, marks, { side, out, top })),
    );
    const tops = pieces.map(({ path, marks }) => stripAlong(path, out, marks));
    const posts = room.walls.flatMap((path) =>
        marksAlong(path, POST_SPACING)
            .filter((mark) => isOpen(path, mark))
            .map((mark) => pointOn(path, mark)),
    );
    return { panels, tops, posts };
}

/** How high a station in a room stands, so that a tap over a low table goes to what is behind it. */
export function stationHeight({ footprint }: FloorStation, room: FloorRoom): number {
    if (footprint.kind === "box") {
        return CABINET_HEIGHT;
    }
    // The round counter holds up a canopy that reaches the ceiling.
    return distanceBetween(footprint.from, footprint.to) === 0 ? room.height : TABLE_TOP_HEIGHT;
}

/** How far a stool's middle stands out from the table it belongs to. */
const STOOL_GAP = 0.15;
/** A cabinet has nothing to put the knees under, and its player has to see all of it. */
const CABINET_STOOL_GAP = 0.28;
/** Where the stools stand along a table, from one end (-1) to the other (1). The middle stays open for walking up. */
const TABLE_STOOLS = [-0.95, -0.5, 0.5, 0.95];

/** Where a station's stools stand. */
export function stoolPlaces({ kind, centre, heading, footprint }: FloorStation): FloorPoint[] {
    const { seats = "row" } = STATION_KINDS[kind];
    if (seats === "none") {
        return [];
    }
    const back = headingVector(heading + Math.PI);
    const across = headingVector(heading + Math.PI / 2);
    const place = (sideways: number, out: number): FloorPoint => ({
        x: centre.x + across.x * sideways + back.x * out,
        z: centre.z + across.z * sideways + back.z * out,
    });
    if (footprint.kind === "box") {
        return [place(0, (footprint.maxZ - footprint.minZ) / 2 + CABINET_STOOL_GAP)];
    }
    const reach = distanceBetween(footprint.from, footprint.to) / 2;
    if (reach === 0) {
        return []; // A round counter is for standing at.
    }
    const radius = footprint.radius + STOOL_GAP;
    if (seats === "across") {
        return [place(0, radius), place(0, -radius)];
    }
    return TABLE_STOOLS.map((share) => {
        const sideways = share * (reach + radius);
        const pastTheEnd = Math.max(0, Math.abs(sideways) - reach);
        return place(sideways, Math.sqrt(radius * radius - pastTheEnd * pastTheEnd));
    });
}
