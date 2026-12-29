import { CasinoMap, MapProblem } from "./CasinoMap";
import { clearanceFrom, crossOf, distanceBetween, FloorPoint, Obstacle } from "./FloorGeometry";
import { Doorway, FloorLayout, FloorRoom, layOutFloor, PLAYER_RADIUS, WALL_RADIUS } from "./FloorLayout";
import { canStandAt } from "./FloorMovement";
import { outlineContains, outlinePoints } from "./FloorOutline";
import { FloorPath, marksAlong, nearestOn, pointOn, thickened } from "./FloorPath";
import { canWalkStraight, OpenSpot, spotsReachedFrom } from "./FloorRoute";
import { busiestView, MOST_DRAWN } from "./FloorView";
import { isOutdoors, signHeights } from "./FloorSurfaces";
import { looksLit } from "./SignColors";
import { findStationInReach } from "./StationTriggers";

/** Rooms that share a wall may each be this far over it, in metres, before they count as overlapping. */
const SHARED_WALL_TOLERANCE = 0.05;
/** How far apart to look for places where two things meet. */
const LOOK_SPACING = 0.1;
const ROOM_SPACING = 0.25;
/** The narrowest doorway a player finds their way through, posts and all, with a little to spare on each side. */
const NARROWEST_DOORWAY = 2 * (PLAYER_RADIUS + WALL_RADIUS) + 0.3;
/** The lowest doorway a player walks through without a thought of their head. */
const LOWEST_DOORWAY = 2;
/** How far in front of a doorway and behind it there must be space to walk. */
const DOORWAY_DEPTH = 0.5;
/** Two places to stand this close together never have a wall between them. */
const SAME_SPOT = 0.4;
/** How many of the places to stand are looked round from. One in so many still leaves several in each room. */
const VIEW_SAMPLE = 40;

/**
 * Everything wrong with a map that `readCasinoMap` could read, what must be fixed first. A part that has
 * no place on the floor is not looked at any further, so fixing one thing can bring out another.
 */
export function checkCasinoMap(map: CasinoMap): MapProblem[] {
    const { layout, problems } = layOutFloor(map);
    const all = [
        ...problems,
        ...repeatedIds(map),
        ...tangledRooms(layout),
        ...overlappingRooms(layout),
        ...badDoorways(layout),
        ...overlappingStations(layout),
        ...unreachedParts(layout),
        ...unlitSigns(layout),
    ];
    return [...all.filter(({ mustFix }) => mustFix), ...all.filter(({ mustFix }) => !mustFix)];
}

function mustFix(part: string, problem: string, place: FloorPoint): MapProblem {
    return { part, problem, place, mustFix: true };
}

function worthALook(part: string, problem: string, place: FloorPoint): MapProblem {
    return { part, problem, place, mustFix: false };
}

/** Every two things in a list. */
function pairsOf<T>(items: readonly T[]): [T, T][] {
    return items.flatMap((first, index) => items.slice(index + 1).map((second): [T, T] => [first, second]));
}

function pointsAlong(path: FloorPath): FloorPoint[] {
    return marksAlong(path, LOOK_SPACING).map((mark) => pointOn(path, mark));
}

function repeatedIds({ rooms, stations }: CasinoMap): MapProblem[] {
    const repeats = <T extends { readonly id: string }>(items: readonly T[]): T[] =>
        items.filter(({ id }, index) => items.findIndex((item) => item.id === id) < index);
    return [
        ...repeats(rooms).map(({ id, outline: [corner] }) =>
            mustFix(`room "${id}"`, "has the same id as another room", { x: corner.x, z: corner.z }),
        ),
        ...repeats(stations).map(({ id, x, z }) =>
            mustFix(`station "${id}"`, "has the same id as another station", { x, z }),
        ),
    ];
}

/** Rooms whose sides cross each other, so that it is not clear what is inside. */
function tangledRooms({ rooms }: FloorLayout): MapProblem[] {
    return rooms.flatMap(({ id, outline }) => {
        const points = outlinePoints(outline);
        const lines = points.map((from, index) => ({ from, to: points[(index + 1) % points.length] }));
        const crossing = pairsOf(lines).find(([a, b]) => isSplitBy(a, b) && isSplitBy(b, a));
        return crossing === undefined
            ? []
            : [mustFix(`room "${id}"`, "has sides that cross each other", crossing[0].from)];
    });
}

interface Line {
    readonly from: FloorPoint;
    readonly to: FloorPoint;
}

/** Whether the ends of a line are on opposite sides of another. */
function isSplitBy({ from, to }: Line, other: Line): boolean {
    const along = { x: other.to.x - other.from.x, z: other.to.z - other.from.z };
    const sideOf = (point: FloorPoint): number =>
        crossOf(along, { x: point.x - other.from.x, z: point.z - other.from.z });
    return sideOf(from) * sideOf(to) < 0;
}

function overlappingRooms({ rooms }: FloorLayout): MapProblem[] {
    return pairsOf(rooms).flatMap(([a, b]) => {
        const place = overlapOf(a, b);
        return place === undefined ? [] : [mustFix(`room "${a.id}"`, `overlaps room "${b.id}"`, place)];
    });
}

/** A place well inside two rooms at once. */
function overlapOf(a: FloorRoom, b: FloorRoom): FloorPoint | undefined {
    const isDeepIn = ({ outline }: FloorRoom, point: FloorPoint): boolean =>
        outlineContains(outline, point) &&
        outline.sides.every((side) => nearestOn(side, point).distance > SHARED_WALL_TOLERANCE);
    const edgeOf = ({ outline }: FloorRoom): FloorPoint[] => outline.sides.flatMap(pointsAlong);
    // A sliver has part of one room's edge in the other. The middle is for two rooms with the same edge.
    return (
        middleOf(a, b).find((point) => isDeepIn(a, point) && isDeepIn(b, point)) ??
        edgeOf(a).find((point) => isDeepIn(b, point)) ??
        edgeOf(b).find((point) => isDeepIn(a, point))
    );
}

/** A grid over the space that the boxes round two rooms share. */
function middleOf({ outline: { bounds: a } }: FloorRoom, { outline: { bounds: b } }: FloorRoom): FloorPoint[] {
    const points: FloorPoint[] = [];
    for (let x = Math.max(a.minX, b.minX); x <= Math.min(a.maxX, b.maxX); x += ROOM_SPACING) {
        for (let z = Math.max(a.minZ, b.minZ); z <= Math.min(a.maxZ, b.maxZ); z += ROOM_SPACING) {
            points.push({ x, z });
        }
    }
    return points;
}

function badDoorways(layout: FloorLayout): MapProblem[] {
    const { doorways, rooms } = layout;
    const nameOf = ({ number }: Doorway): string => `doorway number ${number}`;
    const crossing = pairsOf(doorways).filter(([a, b]) =>
        pointsAlong(a.path).some((point) => nearestOn(b.path, point).distance < WALL_RADIUS),
    );
    return [
        ...crossing.map(([a, b]) => mustFix(nameOf(b), `runs into ${nameOf(a)}`, b.centre)),
        ...doorways.flatMap((doorway) => {
            const { width, height, centre, roomIds } = doorway;
            if (width < NARROWEST_DOORWAY) {
                const needed = `is ${width} m wide, and a player needs ${NARROWEST_DOORWAY.toFixed(1)} m`;
                return [mustFix(nameOf(doorway), needed, centre)];
            }
            if (height < LOWEST_DOORWAY) {
                const needed = `is ${height} m high, and a player needs ${LOWEST_DOORWAY} m`;
                return [mustFix(nameOf(doorway), needed, centre)];
            }
            const { top } = signHeights(doorway);
            const low = rooms.find((room) => roomIds.includes(room.id) && !isOutdoors(room) && room.height < top);
            if (low !== undefined) {
                const problem = `needs a ceiling of ${top.toFixed(1)} m for its sign, and room "${low.id}" has ${low.height} m`;
                return [mustFix(nameOf(doorway), problem, centre)];
            }
            return isWalkable(layout, doorway) ? [] : [mustFix(nameOf(doorway), "has something in the way", centre)];
        }),
    ];
}

/** Whether a player can walk straight through a doorway somewhere along its width. */
function isWalkable(layout: FloorLayout, { path, facing }: Doorway): boolean {
    return pointsAlong(path).some(({ x, z }) => {
        const [out, back] = [1, -1].map((side) => ({
            x: x + facing.x * DOORWAY_DEPTH * side,
            z: z + facing.z * DOORWAY_DEPTH * side,
        }));
        return canWalkStraight(layout, out, back);
    });
}

function overlappingStations({ rooms, stations }: FloorLayout): MapProblem[] {
    const walls = rooms.flatMap((room) => room.walls.map((path) => thickened(path, WALL_RADIUS)));
    return [
        ...pairsOf(stations)
            .filter(([a, b]) => isTouching(a.footprint, b.footprint))
            .map(([a, b]) => mustFix(`station "${b.id}"`, `overlaps station "${a.id}"`, b.centre)),
        ...stations
            .filter(({ footprint }) => walls.some((wall) => isTouching(footprint, wall)))
            .map(({ id, centre }) => mustFix(`station "${id}"`, "stands partly in a wall", centre)),
    ];
}

function isTouching(a: Obstacle, b: Obstacle): boolean {
    if (a.kind === "box") {
        return b.kind === "box"
            ? a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ
            : isTouching(b, a);
    }
    // Anything else is a line with some thickness.
    const middle: FloorPath = a.kind === "arc" ? a.path : { kind: "line", from: a.from, to: a.to };
    const places = distanceBetween(middle.from, middle.to) === 0 ? [middle.from] : pointsAlong(middle);
    return places.some((point) => clearanceFrom(point, b).distance < a.radius);
}

/** What a player who starts at the entrance cannot get to or use, and where they see too much at once. */
function unreachedParts(layout: FloorLayout): MapProblem[] {
    const { position } = layout.spawn;
    if (!canStandAt(layout, position)) {
        return [mustFix("the entrance", "has no space for a player to stand", position)];
    }
    const spots = spotsReachedFrom(layout, position);
    const reached = spots.filter(({ isReached }) => isReached).map(({ point }) => point);
    const rooms = layout.rooms.map((room) => ({ room, spots: spots.filter(({ point }) => isIn(room, point)) }));
    const open = new Set(
        rooms.filter((entry) => entry.spots.some(({ isReached }) => isReached)).map(({ room }) => room.id),
    );
    return [
        ...rooms.flatMap((entry) => unreachedSpots(entry.room, entry.spots)),
        // In a room that nobody can get to, the room is what needs fixing.
        ...layout.stations
            .filter(({ roomId }) => open.has(roomId))
            .flatMap((station) => {
                const { id, approach, heading, centre } = station;
                const problem = (text: string): MapProblem[] => [mustFix(`station "${id}"`, text, centre)];
                if (!canStandAt(layout, approach)) {
                    return problem("has no space in front of it for a player to stand");
                }
                if (!reached.some((point) => distanceBetween(point, approach) < SAME_SPOT)) {
                    return problem("cannot be walked to from the entrance");
                }
                const offered = findStationInReach(layout, approach, heading);
                return offered === station
                    ? []
                    : problem("is not the one offered to a player who stands in front of it");
            }),
        ...crowdedView(layout, reached),
    ];
}

function isIn({ outline }: FloorRoom, point: FloorPoint): boolean {
    return outlineContains(outline, point);
}

function unreachedSpots({ id, outline }: FloorRoom, spots: readonly OpenSpot[]): MapProblem[] {
    const cutOff = spots.find(({ isReached }) => !isReached);
    if (spots.length === 0) {
        return [mustFix(`room "${id}"`, "has no space for a player to stand", pointOn(outline.sides[0], 0))];
    }
    if (cutOff === undefined) {
        return [];
    }
    return spots.some(({ isReached }) => isReached)
        ? [worthALook(`room "${id}"`, "has a part that nobody can walk to", cutOff.point)]
        : [mustFix(`room "${id}"`, "cannot be walked to from the entrance", cutOff.point)];
}

/** Every doorway into a room has a sign in the room's neon. */
function unlitSigns({ rooms, doorways }: FloorLayout): MapProblem[] {
    return rooms.flatMap(({ id, look }) => {
        const doorway = doorways.find(({ roomIds }) => roomIds.includes(id));
        return doorway === undefined || looksLit(look.neon)
            ? []
            : [worthALook(`room "${id}"`, "has neon so dark that its signs look unlit", doorway.centre)];
    });
}

function crowdedView(layout: FloorLayout, reached: readonly FloorPoint[]): MapProblem[] {
    const busiest = busiestView(
        layout,
        reached.filter((_, index) => index % VIEW_SAMPLE === 0),
    );
    if (busiest === null || busiest.drawn <= MOST_DRAWN) {
        return [];
    }
    const problem = `has about ${busiest.drawn} things to draw at once, and more than ${MOST_DRAWN} may be slow`;
    return [worthALook("the view from here", problem, busiest.place)];
}
