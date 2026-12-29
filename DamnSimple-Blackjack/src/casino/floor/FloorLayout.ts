import {
    brokenMap,
    CasinoMap,
    DOOR_HEIGHT,
    Enclosure,
    ENCLOSURE_HEIGHTS,
    MapDoorway,
    MapNook,
    MapProblem,
    MapStation,
    RoomLook,
} from "./CasinoMap";
import { BoxObstacle, CapsuleObstacle, distanceBetween, FloorPoint, headingVector, Obstacle } from "./FloorGeometry";
import { FloorOutline, outlineContains, outlinePoints, outlineThrough, sidesByCorner } from "./FloorOutline";
import { FloorPath, leftOf, lengthOf, nearestOn, pieceOf, thickened } from "./FloorPath";
import { STATION_KINDS, StationKindId } from "./StationKinds";

export interface FloorRoom {
    readonly id: string;
    readonly name: string;
    readonly enclosure: Enclosure;
    /** How high its walls, hedge or fence stand. The ceiling lies on the walls. */
    readonly height: number;
    readonly outline: FloorOutline;
    /** What is left of the outline between the doorways. Rooms that share a wall each have their own copy of it. */
    readonly walls: readonly FloorPath[];
    readonly look: RoomLook;
}

/** A part of a room with a look of its own. */
export interface FloorNook {
    readonly id: string;
    readonly name: string;
    readonly roomId: string;
    readonly outline: FloorOutline;
    /** Where low dividers stand. */
    readonly dividers: readonly FloorPath[];
    /** How high its own ceiling hangs, or null if it is open to the ceiling of the room. */
    readonly ceiling: number | null;
    readonly look: RoomLook;
}

/** An opening in a wall that two rooms share. */
export interface Doorway {
    /** Its place in the map's list, counted from 1. */
    readonly number: number;
    readonly centre: FloorPoint;
    readonly width: number;
    readonly height: number;
    /** The missing piece of wall, from one post to the other. The first of the rooms is on its left. */
    readonly path: FloorPath;
    readonly roomIds: readonly [string, string];
    /** The unit direction from the middle of the opening straight into the first of the rooms. */
    readonly facing: FloorPoint;
}

type Footprint = CapsuleObstacle | BoxObstacle;

export interface FloorStation {
    readonly id: string;
    readonly kind: StationKindId;
    readonly roomId: string;
    readonly centre: FloorPoint;
    /** The way a player faces when playing here. */
    readonly heading: number;
    readonly footprint: Footprint;
    /** Where a player stands before sitting down and after getting up. */
    readonly approach: FloorPoint;
}

export interface FloorLayout {
    readonly rooms: readonly FloorRoom[];
    readonly nooks: readonly FloorNook[];
    readonly doorways: readonly Doorway[];
    readonly stations: readonly FloorStation[];
    /** Everything that stops a player: the walls, the dividers and every station's footprint. */
    readonly obstacles: readonly Obstacle[];
    readonly spawn: { readonly position: FloorPoint; readonly heading: number };
}

/** The room a player takes up, as the radius of a circle round them. */
export const PLAYER_RADIUS = 0.3;
/** Walls are drawn and walked against as rounded lines, so a doorway has no corner to catch on. */
export const WALL_RADIUS = 0.15;
export const DIVIDER_RADIUS = 0.06;

/** How far a player stands from a station before sitting down, on top of their own radius. */
const APPROACH_GAP = 0.4;

/** How far off a wall a doorway may be, and how far apart two rooms' copies of a wall, for figures that were rounded. */
const WALL_TOLERANCE = 0.01;

/** Where a doorway opens one side of a room. */
interface Opening {
    readonly room: Omit<FloorRoom, "walls">;
    readonly side: FloorPath;
    readonly start: number;
    readonly end: number;
}

/** The opening a doorway makes in a room, or null if it is not on a side with space for all of it. */
function openingIn(room: Opening["room"], { x, z, width }: MapDoorway): Opening | null {
    for (const side of room.outline.sides) {
        const { along, distance } = nearestOn(side, { x, z });
        const [start, end] = [along - width / 2, along + width / 2];
        const isOnSide = start >= -WALL_TOLERANCE && end <= lengthOf(side) + WALL_TOLERANCE;
        if (distance <= WALL_TOLERANCE && isOnSide) {
            return { room, side, start: Math.max(start, 0), end: Math.min(end, lengthOf(side)) };
        }
    }
    return null;
}

/** The openings a doorway makes in the two rooms it joins, or what is wrong with it. */
function openingsOf(rooms: readonly Opening["room"][], doorway: MapDoorway): [Opening, Opening] | string {
    const [first, second, ...others] = rooms.flatMap((room) => openingIn(room, doorway) ?? []);
    if (first === undefined || second === undefined || others.length > 0) {
        return "is not on a wall that two rooms share, with space for its width";
    }
    // The rooms see the wall from opposite sides, so one opening starts where the other ends.
    const isGap = distanceBetween(pathOf(first).from, pathOf(second).to) > WALL_TOLERANCE * 2;
    if (isGap || distanceBetween(pathOf(first).to, pathOf(second).from) > WALL_TOLERANCE * 2) {
        return "is where the walls of its two rooms do not follow the same line";
    }
    return [first, second];
}

function pathOf({ side, start, end }: Opening): FloorPath {
    return pieceOf(side, start, end);
}

function placeDoorway(
    { x, z, width, height = DOOR_HEIGHT }: MapDoorway,
    number: number,
    [first, second]: [Opening, Opening],
): Doorway {
    const path = pathOf(first);
    return {
        number,
        centre: { x, z },
        width,
        height,
        path,
        roomIds: [first.room.id, second.room.id],
        facing: leftOf(path, lengthOf(path) / 2),
    };
}

/** A nook in the room that all of it lies in, or null if there is none. */
function placeNook({ id, name, height, outline: corners }: MapNook, rooms: readonly FloorRoom[], look: RoomLook) {
    const outline = outlineThrough(corners);
    const points = outlinePoints(outline);
    const room = rooms.find((candidate) => points.every((point) => isWithin(candidate.outline, point)));
    return room === undefined
        ? null
        : {
              id,
              name,
              roomId: room.id,
              outline,
              dividers: sidesByCorner(corners).filter((_, index) => corners[index].divider === true),
              ceiling: height ?? null,
              look,
          };
}

/** Whether a point is inside an outline or on it. */
function isWithin(outline: FloorOutline, point: FloorPoint): boolean {
    return (
        outlineContains(outline, point) ||
        outline.sides.some((side) => nearestOn(side, point).distance <= WALL_TOLERANCE)
    );
}

/** What the doorways leave of a side of a room. */
function wallsLeftOf(side: FloorPath, openings: readonly Opening[]): FloorPath[] {
    const cuts = openings.filter((opening) => opening.side === side).sort((a, b) => a.start - b.start);
    const edges = [0, ...cuts.flatMap(({ start, end }) => [start, end]), lengthOf(side)];
    return Array.from({ length: edges.length / 2 }, (_, i) => [edges[i * 2], edges[i * 2 + 1]])
        .filter(([start, end]) => end > start)
        .map(([start, end]) => pieceOf(side, start, end));
}

/** The spot in front of a station whose near side is `depth` from its centre. */
function approachTo(centre: FloorPoint, heading: number, depth: number): FloorPoint {
    const forward = headingVector(heading);
    const distance = depth + PLAYER_RADIUS + APPROACH_GAP;
    return { x: centre.x - forward.x * distance, z: centre.z - forward.z * distance };
}

/** The floor a station takes up, and how far its near side is from its centre. */
function spaceOf({ kind, x, z }: MapStation, heading: number): { footprint: Footprint; depth: number } {
    const { space } = STATION_KINDS[kind];
    if (space.shape === "box") {
        const [across, ahead] = [space.width / 2, space.depth / 2];
        const isSideways = Math.abs(Math.sin(heading)) > 0.5;
        const [halfX, halfZ] = isSideways ? [ahead, across] : [across, ahead];
        return {
            footprint: { kind: "box", minX: x - halfX, maxX: x + halfX, minZ: z - halfZ, maxZ: z + halfZ },
            depth: ahead,
        };
    }
    const radius = space.depth / 2;
    const reach = space.length / 2 - radius;
    const across = headingVector(heading + Math.PI / 2);
    const footprint: CapsuleObstacle = {
        kind: "capsule",
        from: { x: x - across.x * reach, z: z - across.z * reach },
        to: { x: x + across.x * reach, z: z + across.z * reach },
        radius,
    };
    return { footprint, depth: radius };
}

/** A station where it stands in its room, or what is wrong with it. */
function placeStation(station: MapStation, rooms: readonly FloorRoom[]): FloorStation | string {
    const { id, kind, x, z } = station;
    const centre = { x, z };
    const room = rooms.find(({ outline }) => outlineContains(outline, centre));
    if (room === undefined) {
        return "does not stand in any room";
    }
    const heading = toRadians(station.heading);
    // A box's footprint lies along the axes, so at any other angle it would not match what stands there.
    if (STATION_KINDS[kind].space.shape === "box" && Math.abs(Math.sin(heading * 2)) > 1e-9) {
        return "can only face 0, 90, 180 or 270 degrees";
    }
    const { footprint, depth } = spaceOf(station, heading);
    return { id, kind, roomId: room.id, centre, heading, footprint, approach: approachTo(centre, heading, depth) };
}

function toRadians(degrees: number): number {
    return (degrees * Math.PI) / 180;
}

/** Works out everything the floor needs from a map. Leaves out each doorway, nook and station that has no place in it, and says why. */
export function layOutFloor({
    spawn,
    rooms: plans,
    nooks: areas,
    doorways: gaps,
    stations: spots,
    dressing,
}: CasinoMap): {
    layout: FloorLayout;
    problems: MapProblem[];
} {
    const problems: MapProblem[] = [];
    const leaveOut = (part: string, { x, z }: FloorPoint, problem: string): [] => {
        problems.push({ part, problem, place: { x, z }, mustFix: true });
        return [];
    };
    const unwalled = plans.map(({ id, name, enclosure, height = ENCLOSURE_HEIGHTS[enclosure], outline }) => ({
        id,
        name,
        enclosure,
        height,
        outline: outlineThrough(outline),
        look: dressing.looks[id],
    }));
    const openings: Opening[] = [];
    const doorways = gaps.flatMap((gap, index) => {
        const pair = openingsOf(unwalled, gap);
        if (typeof pair === "string") {
            return leaveOut(`doorway number ${index + 1}`, gap, pair);
        }
        openings.push(...pair);
        return placeDoorway(gap, index + 1, pair);
    });
    const rooms = unwalled.map((room) => ({
        ...room,
        walls: room.outline.sides.flatMap((side) => wallsLeftOf(side, openings)),
    }));
    const nooks = areas.flatMap((area) => {
        const nook = placeNook(area, rooms, dressing.looks[area.id]);
        return nook ?? leaveOut(`nook "${area.id}"`, area.outline[0], "does not lie inside one room");
    });
    const stations = spots.flatMap((spot) => {
        const station = placeStation(spot, rooms);
        return typeof station === "string" ? leaveOut(`station "${spot.id}"`, spot, station) : station;
    });
    const layout = {
        rooms,
        nooks,
        doorways,
        stations,
        obstacles: [
            ...rooms.flatMap(({ walls }) => walls.map((path) => thickened(path, WALL_RADIUS))),
            ...nooks.flatMap(({ dividers }) => dividers.map((path) => thickened(path, DIVIDER_RADIUS))),
            ...stations.map(({ footprint }) => footprint),
        ],
        spawn: { position: { x: spawn.x, z: spawn.z }, heading: toRadians(spawn.heading) },
    };
    return { layout, problems };
}

/** The floor of a map in which everything has its place. Throws an error that says which part does not. */
export function buildFloorLayout(map: CasinoMap): FloorLayout {
    const { layout, problems } = layOutFloor(map);
    if (problems.length > 0) {
        throw brokenMap(problems[0].part, problems[0].problem);
    }
    return layout;
}
