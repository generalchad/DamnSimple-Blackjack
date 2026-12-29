import { MapProblem } from "./CasinoMap";
import { clearanceFrom, distanceBetween, FloorPoint, FloorRect, headingVector, Obstacle } from "./FloorGeometry";
import { FloorLayout, FloorRoom, FloorStation, WALL_RADIUS } from "./FloorLayout";
import { outlineContains } from "./FloorOutline";
import { isTouching, thickened } from "./FloorPath";
import { isOutdoors, stationHeight, stoolPlaces } from "./FloorSurfaces";
import { STATION_KINDS } from "./StationKinds";

/** How wide the way is that leads through a room from one doorway to the next, in metres. */
export const MAIN_WAY = 3;
/** The space between the back of a seat and whatever comes next, in metres. */
export const SPACE_BEHIND_SEATS = 2;

/** How finely to look, in metres. */
const SPACING = 0.25;
/** How far from the middle of a doorway its main way may begin, in metres. */
const WAY_REACH = 2.25;
const STOOL_RADIUS = 0.2;
/** A player sees over anything lower, in metres. */
const EYE_LEVEL = 1.6;

/**
 * What stands too close together for a floor that feels roomy. A floor can be played without this space, so
 * it is no part of whether a map works.
 */
export function checkSpace(layout: FloorLayout): MapProblem[] {
    return [...narrowWays(layout), ...crampedSeats(layout), ...crampedPlayers(layout), ...blockedViews(layout)];
}

function tooTight(part: string, problem: string, { x, z }: FloorPoint): MapProblem {
    return { part, problem, place: { x, z }, mustFix: false };
}

/** Every room with several ways in needs a wide way that joins them all. */
function narrowWays(layout: FloorLayout): MapProblem[] {
    return layout.rooms.flatMap((room) => {
        const doors = layout.doorways.filter(({ roomIds }) => roomIds.includes(room.id)).map(({ centre }) => centre);
        const { position } = layout.spawn;
        const [first, ...others] = outlineContains(room.outline, position) ? [position, ...doors] : doors;
        if (first === undefined || others.length === 0) {
            return [];
        }
        const way = wideWayFrom(layout, room, first);
        return others
            .filter((door) => !way.some((point) => distanceBetween(point, door) <= WAY_REACH))
            .map((door) =>
                tooTight(`room "${room.id}"`, `has no way ${MAIN_WAY} m wide from its entrance to this doorway`, door),
            );
    });
}

/** Everywhere in a room that somebody as wide as a main way could walk to from near a place. */
function wideWayFrom(layout: FloorLayout, { outline }: FloorRoom, start: FloorPoint): FloorPoint[] {
    const { minX, maxX, minZ, maxZ } = outline.bounds;
    const columns = Math.floor((maxX - minX) / SPACING) + 1;
    // One more than there are, so that a step off the end of a row does not lead to the next one.
    const stride = columns + 1;
    const rows = Math.floor((maxZ - minZ) / SPACING) + 1;
    const wide = new Map<number, FloorPoint>();
    for (let index = 0; index < stride * rows; index++) {
        const point = { x: minX + (index % stride) * SPACING, z: minZ + Math.floor(index / stride) * SPACING };
        if (
            index % stride < columns &&
            outlineContains(outline, point) &&
            layout.obstacles.every((obstacle) => clearanceFrom(point, obstacle).distance >= MAIN_WAY / 2)
        ) {
            wide.set(index, point);
        }
    }
    const reached = new Set(
        [...wide].filter(([, point]) => distanceBetween(point, start) <= WAY_REACH).map(([i]) => i),
    );
    // A set also visits what is added to it on the way.
    for (const index of reached) {
        [index - 1, index + 1, index - stride, index + stride]
            .filter((next) => wide.has(next))
            .forEach((next) => reached.add(next));
    }
    return [...reached].map((index) => wide.get(index)!);
}

function crampedSeats(layout: FloorLayout): MapProblem[] {
    return layout.stations.flatMap((station) => {
        const others = thingsAround(layout, station);
        const isCramped = stoolPlaces(station).some((stool) => {
            const back = awayFrom(station, stool);
            const [near, far] = [STOOL_RADIUS, STOOL_RADIUS + SPACE_BEHIND_SEATS].map((out) => ({
                x: stool.x + back.x * out,
                z: stool.z + back.z * out,
            }));
            const space = thickened({ kind: "line", from: near, to: far }, 0.01);
            return others.some((obstacle) => isTouching(space, obstacle));
        });
        return isCramped
            ? [
                  tooTight(
                      `station "${station.id}"`,
                      `has less than ${SPACE_BEHIND_SEATS} m behind its seats`,
                      station.centre,
                  ),
              ]
            : [];
    });
}

/** What stands on the floor besides a station and its own stools. */
function thingsAround({ obstacles, stations }: FloorLayout, station: FloorStation): Obstacle[] {
    return [
        ...obstacles.filter((obstacle) => obstacle !== station.footprint),
        ...stations
            .filter((other) => other !== station)
            .flatMap(stoolPlaces)
            .map((place) => ({ kind: "capsule", from: place, to: place, radius: STOOL_RADIUS }) as const),
    ];
}

/** The way a player pushes a stool back. */
function awayFrom({ kind, centre, heading }: FloorStation, stool: FloorPoint): FloorPoint {
    const { seats = "row" } = STATION_KINDS[kind];
    if (seats === "row") {
        return headingVector(heading + Math.PI);
    }
    const distance = distanceBetween(centre, stool);
    return { x: (stool.x - centre.x) / distance, z: (stool.z - centre.z) / distance };
}

/** Players who do not sit need space to throw, to swing a cue, or to walk round what they play at. */
function crampedPlayers(layout: FloorLayout): MapProblem[] {
    return layout.stations.flatMap((station) => {
        const { clear } = STATION_KINDS[station.kind];
        if (clear === undefined) {
            return [];
        }
        const { side, metres } = clear;
        const space = side === "round" ? grown(station.footprint, metres) : inFrontOf(station, metres);
        const where = side === "round" ? "round it" : "in front of it";
        return thingsAround(layout, station).some((thing) => isTouching(space, thing))
            ? [tooTight(`station "${station.id}"`, `has less than ${metres} m of open floor ${where}`, station.centre)]
            : [];
    });
}

function grown(footprint: FloorStation["footprint"], by: number): Obstacle {
    if (footprint.kind === "capsule") {
        return { ...footprint, radius: footprint.radius + by };
    }
    const { minX, maxX, minZ, maxZ } = footprint;
    return { kind: "box", minX: minX - by, maxX: maxX + by, minZ: minZ - by, maxZ: maxZ + by };
}

function boundsOf(footprint: FloorStation["footprint"]): FloorRect {
    if (footprint.kind === "box") {
        return footprint;
    }
    const { from, to, radius } = footprint;
    return {
        minX: Math.min(from.x, to.x) - radius,
        maxX: Math.max(from.x, to.x) + radius,
        minZ: Math.min(from.z, to.z) - radius,
        maxZ: Math.max(from.z, to.z) + radius,
    };
}

/** The floor of a station that stands square to the axes, and as much again as its players need before it. */
function inFrontOf({ heading, footprint }: FloorStation, metres: number): Obstacle {
    const { minX, maxX, minZ, maxZ } = boundsOf(footprint);
    const back = headingVector(heading + Math.PI);
    const [x, z] = [back.x * metres, back.z * metres];
    return {
        kind: "box",
        minX: minX + Math.min(0, x),
        maxX: maxX + Math.max(0, x),
        minZ: minZ + Math.min(0, z),
        maxZ: maxZ + Math.max(0, z),
    };
}

/** From each doorway, a player should see the middle of the room, or whatever stands there. */
function blockedViews(layout: FloorLayout): MapProblem[] {
    return layout.rooms.flatMap((room) => {
        const { minX, maxX, minZ, maxZ } = room.outline.bounds;
        const middle = { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
        const walls = isOutdoors(room) ? [] : room.walls.map((path) => thickened(path, WALL_RADIUS));
        const tall = layout.stations
            .filter((station) => station.roomId === room.id && stationHeight(station, room) > EYE_LEVEL)
            .map(({ footprint }) => footprint)
            .filter((footprint) => clearanceFrom(middle, footprint).distance > 0);
        return layout.doorways
            .filter(({ roomIds }) => roomIds.includes(room.id))
            .filter(({ centre }) => {
                const view = thickened({ kind: "line", from: centre, to: middle }, 0.01);
                return [...walls, ...tall].some((obstacle) => isTouching(view, obstacle));
            })
            .map(({ centre }) =>
                tooTight(`room "${room.id}"`, "has something tall between this doorway and its middle", centre),
            );
    });
}
