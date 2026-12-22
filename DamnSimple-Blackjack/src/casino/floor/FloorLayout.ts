import { brokenMap, CasinoMap, MapRoom, MapStation, readCasinoMap, RoomLook } from "./CasinoMap";
import mapFile from "./casino-map.json";
import { CapsuleObstacle, FloorPoint, headingVector, Obstacle, rectContains } from "./FloorGeometry";
import { STATION_KINDS, StationKindId } from "./StationKinds";

export interface FloorRoom extends MapRoom {
    readonly look: RoomLook;
}

/** An opening centred on a wall two rooms share. */
export interface Doorway {
    readonly centre: FloorPoint;
    readonly width: number;
    /** The axis the wall runs along. */
    readonly along: "x" | "z";
}

export interface FloorStation {
    readonly id: string;
    readonly kind: StationKindId;
    readonly roomId: string;
    readonly centre: FloorPoint;
    /** The way a player faces when playing here. */
    readonly heading: number;
    readonly footprint: Obstacle;
    /** Where a player stands before sitting down and after getting up. */
    readonly approach: FloorPoint;
}

export interface FloorLayout {
    readonly rooms: readonly FloorRoom[];
    readonly doorways: readonly Doorway[];
    readonly walls: readonly CapsuleObstacle[];
    readonly stations: readonly FloorStation[];
    /** Everything that stops a player: the walls and every station's footprint. */
    readonly obstacles: readonly Obstacle[];
    readonly spawn: { readonly position: FloorPoint; readonly heading: number };
}

/** The room a player takes up, as the radius of a circle round them. */
export const PLAYER_RADIUS = 0.3;
/** Walls are drawn and walked against as rounded lines, so a doorway has no corner to catch on. */
export const WALL_RADIUS = 0.15;

/** How far a player stands from a station before sitting down, on top of their own radius. */
const APPROACH_GAP = 0.4;

function wall(from: FloorPoint, to: FloorPoint): CapsuleObstacle {
    return { kind: "capsule", from, to, radius: WALL_RADIUS };
}

/** One side of a room, from `start` to `end` along an axis at a fixed `line`, broken by its doorways. */
function wallsAlong(
    doorways: readonly Doorway[],
    along: "x" | "z",
    line: number,
    start: number,
    end: number,
): CapsuleObstacle[] {
    const at = (value: number): FloorPoint => (along === "x" ? { x: value, z: line } : { x: line, z: value });
    const openings = doorways
        .filter(({ centre, along: axis }) => {
            const [position, offset] = axis === "x" ? [centre.x, centre.z] : [centre.z, centre.x];
            return axis === along && offset === line && position > start && position < end;
        })
        .map(({ centre, width }) => ({ middle: along === "x" ? centre.x : centre.z, half: width / 2 }))
        .sort((a, b) => a.middle - b.middle);

    const edges = [start, ...openings.flatMap(({ middle, half }) => [middle - half, middle + half]), end];
    return Array.from({ length: edges.length / 2 }, (_, i) => wall(at(edges[i * 2]), at(edges[i * 2 + 1])));
}

/** Every wall round a room, broken by its doorways. Rooms that share a wall each have their own copy of it. */
export function wallsOfRoom(room: MapRoom, doorways: readonly Doorway[]): CapsuleObstacle[] {
    const { minX, maxX, minZ, maxZ, cornerCut } = room;
    return [
        ...wallsAlong(doorways, "x", minZ, minX, maxX),
        ...wallsAlong(doorways, "x", maxZ, minX, maxX),
        ...wallsAlong(doorways, "z", minX, minZ, maxZ),
        ...wallsAlong(doorways, "z", maxX, minZ, maxZ),
        ...(cornerCut === undefined ? [] : cutCorners(room, cornerCut)),
    ];
}

function cutCorners({ minX, maxX, minZ, maxZ }: MapRoom, cut: number): CapsuleObstacle[] {
    return [
        wall({ x: minX, z: minZ + cut }, { x: minX + cut, z: minZ }),
        wall({ x: maxX - cut, z: minZ }, { x: maxX, z: minZ + cut }),
        wall({ x: maxX, z: maxZ - cut }, { x: maxX - cut, z: maxZ }),
        wall({ x: minX + cut, z: maxZ }, { x: minX, z: maxZ - cut }),
    ];
}

/** The spot in front of a station whose near side is `depth` from its centre. */
function approachTo(centre: FloorPoint, heading: number, depth: number): FloorPoint {
    const forward = headingVector(heading);
    const distance = depth + PLAYER_RADIUS + APPROACH_GAP;
    return { x: centre.x - forward.x * distance, z: centre.z - forward.z * distance };
}

/** The floor a station takes up, and how far its near side is from its centre. */
function spaceOf({ id, kind, x, z }: MapStation, heading: number): { footprint: Obstacle; depth: number } {
    const { space } = STATION_KINDS[kind];
    if (space.shape === "cabinet") {
        const half = space.side / 2;
        // Its footprint lies along the axes, so at any other angle it would not match the cabinet.
        if (Math.abs(Math.sin(heading * 2)) > 1e-9) {
            throw brokenMap(`station "${id}"`, "can only face 0, 90, 180 or 270 degrees");
        }
        return {
            footprint: { kind: "box", minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half },
            depth: half,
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

function placeStation(station: MapStation, rooms: readonly MapRoom[]): FloorStation {
    const { id, kind, x, z } = station;
    const centre = { x, z };
    const room = rooms.find((candidate) => rectContains(candidate, centre));
    if (room === undefined) {
        throw brokenMap(`station "${id}"`, "does not stand in any room");
    }
    const heading = toRadians(station.heading);
    const { footprint, depth } = spaceOf(station, heading);
    return { id, kind, roomId: room.id, centre, heading, footprint, approach: approachTo(centre, heading, depth) };
}

function toRadians(degrees: number): number {
    return (degrees * Math.PI) / 180;
}

/** Works out everything the floor needs from a map. */
export function buildFloorLayout({ spawn, rooms, doorways: openings, stations, dressing }: CasinoMap): FloorLayout {
    const doorways = openings.map(({ x, z, width, along }) => ({ centre: { x, z }, width, along }));
    const walls = rooms.flatMap((room) => wallsOfRoom(room, doorways));
    const placed = stations.map((station) => placeStation(station, rooms));
    return {
        rooms: rooms.map((room) => ({ ...room, look: dressing.looks[room.id] })),
        doorways,
        walls,
        stations: placed,
        obstacles: [...walls, ...placed.map(({ footprint }) => footprint)],
        spawn: { position: { x: spawn.x, z: spawn.z }, heading: toRadians(spawn.heading) },
    };
}

/** The casino floor. To change it, edit `casino-map.json`; the tests check that players can reach every station. */
export const CASINO_FLOOR: FloorLayout = buildFloorLayout(readCasinoMap(mapFile));
