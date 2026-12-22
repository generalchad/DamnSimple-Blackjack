import { CapsuleObstacle, FloorPoint, FloorRect, headingVector, Obstacle } from "./FloorGeometry";

export type RoomId = "entrance" | "rotunda" | "slots-alley" | "card-pit" | "poker-room" | "dice-lounge";

export interface FloorRoom extends FloorRect {
    readonly id: RoomId;
    readonly name: string;
    /** How much of each corner is cut off. */
    readonly cornerCut?: number;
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
    /** The game played here, or `concierge`. */
    readonly gameId: string;
    readonly roomId: RoomId;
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

const NORTH = 0;
const SOUTH = Math.PI;

/** How far a player stands from a station before sitting down, on top of their own radius. */
const APPROACH_GAP = 0.4;
/** Table sizes: `length` across the players' side, `depth` from them to the dealer. */
const CARD_TABLE = { length: 2.7, depth: 1.5 };
const POKER_TABLE = { length: 3, depth: 1.6 };
const CONCIERGE_COUNTER = { length: 3, depth: 3 };
const ROOMS: readonly FloorRoom[] = [
    { id: "entrance", name: "Entrance", minX: -2, maxX: 2, minZ: -10, maxZ: -6 },
    // Cut corners make it read as round.
    { id: "rotunda", name: "Concierge Rotunda", minX: -8, maxX: 8, minZ: -6, maxZ: 6, cornerCut: 1.25 },
    { id: "slots-alley", name: "Slots Alley", minX: -20, maxX: -8, minZ: -4, maxZ: 4 },
    { id: "card-pit", name: "Card Pit", minX: -14, maxX: 0, minZ: 6, maxZ: 16 },
    { id: "poker-room", name: "Poker Room", minX: 0, maxX: 14, minZ: 6, maxZ: 16 },
    { id: "dice-lounge", name: "Dice & Wheel Lounge", minX: 8, maxX: 20, minZ: -6, maxZ: 6 },
];

const DOORWAYS: readonly Doorway[] = [
    { centre: { x: 0, z: -6 }, width: 3, along: "x" },
    { centre: { x: -8, z: 0 }, width: 2.5, along: "z" },
    { centre: { x: -5, z: 6 }, width: 2.5, along: "x" },
    { centre: { x: 5, z: 6 }, width: 2.5, along: "x" },
    { centre: { x: 8, z: 0 }, width: 2.5, along: "z" },
];

function wall(from: FloorPoint, to: FloorPoint): CapsuleObstacle {
    return { kind: "capsule", from, to, radius: WALL_RADIUS };
}

/** One side of a room, from `start` to `end` along an axis at a fixed `line`, broken by its doorways. */
function wallsAlong(along: "x" | "z", line: number, start: number, end: number): CapsuleObstacle[] {
    const at = (value: number): FloorPoint => (along === "x" ? { x: value, z: line } : { x: line, z: value });
    const openings = DOORWAYS.filter(({ centre, along: axis }) => {
        const [position, offset] = axis === "x" ? [centre.x, centre.z] : [centre.z, centre.x];
        return axis === along && offset === line && position > start && position < end;
    })
        .map(({ centre, width }) => ({ middle: along === "x" ? centre.x : centre.z, half: width / 2 }))
        .sort((a, b) => a.middle - b.middle);

    const edges = [start, ...openings.flatMap(({ middle, half }) => [middle - half, middle + half]), end];
    return Array.from({ length: edges.length / 2 }, (_, i) => wall(at(edges[i * 2]), at(edges[i * 2 + 1])));
}

/** Every wall round a room, broken by its doorways. Rooms that share a wall each have their own copy of it. */
export function wallsOfRoom(room: FloorRoom): CapsuleObstacle[] {
    const { minX, maxX, minZ, maxZ, cornerCut } = room;
    return [
        ...wallsAlong("x", minZ, minX, maxX),
        ...wallsAlong("x", maxZ, minX, maxX),
        ...wallsAlong("z", minX, minZ, maxZ),
        ...wallsAlong("z", maxX, minZ, maxZ),
        ...(cornerCut === undefined ? [] : cutCorners(room, cornerCut)),
    ];
}

function cutCorners({ minX, maxX, minZ, maxZ }: FloorRoom, cut: number): CapsuleObstacle[] {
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

/** A table with rounded ends. */
function table(
    id: string,
    gameId: string,
    roomId: RoomId,
    centre: FloorPoint,
    heading: number,
    size = CARD_TABLE,
): FloorStation {
    const radius = size.depth / 2;
    const reach = size.length / 2 - radius;
    const across = headingVector(heading + Math.PI / 2);
    const footprint: CapsuleObstacle = {
        kind: "capsule",
        from: { x: centre.x - across.x * reach, z: centre.z - across.z * reach },
        to: { x: centre.x + across.x * reach, z: centre.z + across.z * reach },
        radius,
    };
    return { id, gameId, roomId, centre, heading, footprint, approach: approachTo(centre, heading, radius) };
}

/** A row of cabinets against a wall, side by side from west to east. */
function cabinetRow(gameId: string, count: number, firstCentre: FloorPoint, heading: number): FloorStation[] {
    const half = 0.4;
    const spacing = 0.9;
    return Array.from({ length: count }, (_, index) => {
        const centre = { x: firstCentre.x + index * spacing, z: firstCentre.z };
        return {
            id: `${gameId}-${index + 1}`,
            gameId,
            roomId: "slots-alley",
            centre,
            heading,
            footprint: {
                kind: "box",
                minX: centre.x - half,
                maxX: centre.x + half,
                minZ: centre.z - half,
                maxZ: centre.z + half,
            },
            approach: approachTo(centre, heading, half),
        };
    });
}

const STATIONS: readonly FloorStation[] = [
    table("concierge", "concierge", "rotunda", { x: 0, z: 0 }, NORTH, CONCIERGE_COUNTER),
    table("blackjack-1", "blackjack", "card-pit", { x: -11, z: 12 }, NORTH),
    table("blackjack-2", "blackjack", "card-pit", { x: -7, z: 12 }, NORTH),
    table("baccarat-1", "baccarat", "card-pit", { x: -3, z: 12 }, NORTH),
    ...cabinetRow("slots-classic", 4, { x: -15.5, z: 3.35 }, NORTH),
    ...cabinetRow("slots-video", 4, { x: -15.5, z: -3.35 }, SOUTH),
    table("sic-bo-1", "sic-bo", "dice-lounge", { x: 14, z: 3 }, NORTH),
    table("cho-han-1", "cho-han", "dice-lounge", { x: 14, z: -3 }, SOUTH),
    table("holdem-1", "holdem", "poker-room", { x: 4.5, z: 12 }, NORTH, POKER_TABLE),
    table("holdem-2", "holdem", "poker-room", { x: 9.5, z: 12 }, NORTH, POKER_TABLE),
];

const WALLS: readonly CapsuleObstacle[] = ROOMS.flatMap(wallsOfRoom);

/** The casino floor. A new station is one more entry in `STATIONS`; the tests check that players can reach it. */
export const CASINO_FLOOR: FloorLayout = {
    rooms: ROOMS,
    doorways: DOORWAYS,
    walls: WALLS,
    stations: STATIONS,
    obstacles: [...WALLS, ...STATIONS.map(({ footprint }) => footprint)],
    spawn: { position: { x: 0, z: -9 }, heading: NORTH },
};
