import { CasinoMap, Enclosure, MapNook, MapRoom, NookCorner } from "../floor/CasinoMap";
import { clamp, distanceBetween, FloorPoint } from "../floor/FloorGeometry";
import { outlineArea, outlineContains, OutlineCorner, outlineThrough, sidesByCorner } from "../floor/FloorOutline";
import { bendOf, lengthOf, nearestOn, pieceOf, pointOn } from "../floor/FloorPath";
import { MapEdit, nextId, nooksIn, toCentimetre } from "./MapEdits";
import { fitAround, joinedPath } from "./RoomFit";
import { exact, SAME_LINE, toTenthOfMillimetre } from "./SharedWalls";

/** In metres and square metres. Anything smaller is a slip of the hand, and hard to take hold of again. */
const SHORTEST_SIDE = 0.2;
const SMALLEST_ROOM = 1;

type Corners = readonly OutlineCorner[];
/** The corners of a room or nook. Only those of a nook ever have dividers. */
type AreaCorners = readonly NookCorner[];
type Area = MapRoom | MapNook;

/** What to do to the corners of a room or nook. The same corners back means to leave it alone. */
type OutlineChange = (corners: AreaCorners, area: Area) => AreaCorners;

function isSamePlace(a: FloorPoint, b: FloorPoint): boolean {
    return distanceBetween(a, b) <= SAME_LINE;
}

/**
 * Changes the outline of a room or nook, and of the others of its sort that share what changes. Moves each
 * doorway along with its wall. The map comes back as it was if that would leave one without a proper shape.
 */
function changeOutlines(map: CasinoMap, id: string, change: OutlineChange): CasinoMap {
    const changed = <T extends Area>(areas: readonly T[]): readonly T[] | null => {
        const next = areas.map((area) => {
            const outline = change(area.outline, area);
            return outline === area.outline ? area : { ...area, outline: withinHalfCircles(outline) };
        });
        const different = next.filter((area, index) => area !== areas[index]);
        return different.length > 0 && different.every(hasShape) ? next : null;
    };
    if (map.nooks.some((nook) => nook.id === id)) {
        const nooks = changed(map.nooks);
        return nooks === null ? map : { ...map, nooks };
    }
    const rooms = changed(map.rooms);
    return rooms === null ? map : { ...map, rooms, doorways: carriedDoorways(map, rooms) };
}

/** A side bends at most into half a circle, so moving its ends together can flatten it. */
function withinHalfCircles(corners: AreaCorners): AreaCorners {
    return corners.map(({ bend = 0, ...corner }, index) => {
        const next = corners[(index + 1) % corners.length];
        const most = Math.floor(distanceBetween(corner, next) * 5000) / 10_000;
        const kept = clamp(bend, -most, most);
        return kept === 0 ? corner : { ...corner, bend: kept };
    });
}

function hasShape({ outline }: Area): boolean {
    return (
        outline.length >= 2 &&
        outline.every(
            (corner, index) => distanceBetween(corner, outline[(index + 1) % outline.length]) >= SHORTEST_SIDE,
        ) &&
        outlineArea(outlineThrough(outline)) >= SMALLEST_ROOM
    );
}

/** Where the doorways go when the walls they are in change: as far along the same side, or else to the nearest place. */
function carriedDoorways(map: CasinoMap, rooms: readonly MapRoom[]): CasinoMap["doorways"] {
    const changes = map.rooms.flatMap((room, index) => {
        const next = rooms[index];
        return next === room
            ? []
            : [{ before: sidesByCorner(room.outline), after: sidesByCorner(next.outline), outline: next.outline }];
    });
    return map.doorways.map((doorway) => {
        for (const { before, after } of changes) {
            const index = before.findIndex((side) => nearestOn(side, doorway).distance <= SAME_LINE);
            if (index < 0 || after.some((side) => nearestOn(side, doorway).distance <= SAME_LINE / 10)) {
                continue;
            }
            if (before.length === after.length) {
                const share = nearestOn(before[index], doorway).along / lengthOf(before[index]);
                return { ...doorway, ...exact(pointOn(after[index], share * lengthOf(after[index]))) };
            }
            const [nearest] = after.map((side) => nearestOn(side, doorway)).sort((a, b) => a.distance - b.distance);
            return { ...doorway, ...exact(nearest.point) };
        }
        return doorway;
    });
}

/** Moves every corner at some places to others. Rooms that share a corner keep sharing it, so walls stay joined. */
function moveCorners(map: CasinoMap, id: string, moves: readonly { from: FloorPoint; to: FloorPoint }[]): CasinoMap {
    return changeOutlines(map, id, (corners) => {
        const targets = corners.map((corner) => moves.find(({ from }) => isSamePlace(from, corner))?.to);
        return targets.every((target) => target === undefined)
            ? corners
            : corners.map((corner, index) => ({ ...corner, ...targets[index] }));
    });
}

export function moveCorner(map: CasinoMap, id: string, index: number, to: FloorPoint): CasinoMap {
    const corner = cornersIn(map, id)[index];
    return corner === undefined
        ? map
        : moveCorners(map, id, [{ from: corner, to: { x: toCentimetre(to.x), z: toCentimetre(to.z) } }]);
}

/** Moves both ends of a side, so that it keeps its length and direction. */
export function moveSide(map: CasinoMap, id: string, index: number, by: FloorPoint): CasinoMap {
    const moves = endsOf(map, id, index).map((from) => ({
        from,
        to: exact({ x: from.x + by.x, z: from.z + by.z }),
    }));
    return moveCorners(map, id, moves);
}

/** Moves the end of a side to make it a certain length, in the same direction. */
export function setSideLength(map: CasinoMap, id: string, index: number, length: number): CasinoMap {
    const [from, to] = endsOf(map, id, index);
    if (to === undefined || length < SHORTEST_SIDE) {
        return map;
    }
    const share = length / distanceBetween(from, to);
    const end = exact({ x: from.x + (to.x - from.x) * share, z: from.z + (to.z - from.z) * share });
    return moveCorners(map, id, [{ from: to, to: end }]);
}

/** Bends a side out of its room, or into it below 0. A neighbour's copy of the wall bends with it. */
export function bendSide(map: CasinoMap, id: string, index: number, bend: number): CasinoMap {
    const rounded = toTenthOfMillimetre(bend);
    return changeSide(map, id, index, (corner, isOwn) => [{ ...corner, bend: isOwn ? rounded : -rounded }]);
}

/** Puts a new corner in the middle of a side, which keeps its shape. */
export function splitSide(map: CasinoMap, id: string, index: number): CasinoMap {
    return changeSide(map, id, index, (_corner, _isOwn, corners, place) => {
        const path = sidesByCorner(corners)[place];
        // A divider goes on past the new corner.
        const middle = { ...corners[place], ...exact(pointOn(path, lengthOf(path) / 2)) };
        const bend = toTenthOfMillimetre(bendOf(pieceOf(path, 0, lengthOf(path) / 2)));
        return [
            { ...corners[place], bend },
            { ...middle, bend },
        ];
    });
}

/** Changes one side of a room, and every other room's copy of the same wall. A side goes by the corner it starts at. */
function changeSide(
    map: CasinoMap,
    id: string,
    index: number,
    change: (corner: NookCorner, isOwn: boolean, corners: AreaCorners, place: number) => NookCorner[],
): CasinoMap {
    const [from, to] = endsOf(map, id, index);
    if (to === undefined) {
        return map;
    }
    const bend = from.bend ?? 0;
    return changeOutlines(map, id, (corners, area) => {
        const place = corners.findIndex((corner, start) => {
            if (area.id === id) {
                return start === index;
            }
            const next = corners[(start + 1) % corners.length];
            const joinsSame =
                (isSamePlace(corner, from) && isSamePlace(next, to)) ||
                (isSamePlace(corner, to) && isSamePlace(next, from));
            return joinsSame && Math.abs((corner.bend ?? 0) + bend) <= SAME_LINE;
        });
        return place < 0
            ? corners
            : corners.flatMap((corner, start) =>
                  start === place ? change(corner, area.id === id, corners, place) : [corner],
              );
    });
}

/** Takes a corner away. The two sides that met there become one, straight unless they were parts of one curve. */
export function removeCorner(map: CasinoMap, id: string, index: number): CasinoMap {
    const own = cornersIn(map, id);
    const around = [-1, 0, 1].map((step) => own[(index + step + own.length) % own.length]);
    if (own.length < 3) {
        return map;
    }
    return changeOutlines(map, id, (corners, area) => {
        const placeOf = (point: FloorPoint): number => corners.findIndex((corner) => isSamePlace(corner, point));
        // A neighbour loses its copy of the corner only if it has the whole of both sides.
        if (area.id !== id && (corners.length < 3 || around.some((point) => placeOf(point) < 0))) {
            return corners;
        }
        const place = area.id === id ? index : placeOf(own[index]);
        const before = (place - 1 + corners.length) % corners.length;
        const sides = sidesByCorner(corners);
        const whole = joinedPath(sides[before], sides[place]) ?? joinedPath(sides[place], sides[before]);
        const joined = { ...corners[before], bend: whole === null ? 0 : toTenthOfMillimetre(bendOf(whole)) };
        return corners.map((corner, at) => (at === before ? joined : corner)).filter((_, at) => at !== place);
    });
}

/** Takes a side away by bringing its ends together in its middle. */
export function removeSide(map: CasinoMap, id: string, index: number): CasinoMap {
    const [from, to] = endsOf(map, id, index);
    const own = cornersIn(map, id);
    if (to === undefined || own.length < 3) {
        return map;
    }
    const middle = exact({ x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 });
    return changeOutlines(map, id, (corners, area) =>
        area.id !== id
            ? corners
            : corners.flatMap((corner, place) => {
                  if (place === index) {
                      return [];
                  }
                  return [place === (index + 1) % corners.length ? { ...corner, ...middle } : corner];
              }),
    );
}

/** Moves a room or nook with everything in it. Its neighbours stay where they are. */
export function moveArea(map: CasinoMap, id: string, by: FloorPoint): CasinoMap {
    const area = [...map.rooms, ...map.nooks].find((candidate) => candidate.id === id);
    if (area === undefined) {
        return map;
    }
    const inside = outlineThrough(area.outline);
    const moved = <T extends FloorPoint>(spot: T): T => ({ ...spot, ...exact({ x: spot.x + by.x, z: spot.z + by.z }) });
    const next = changeOutlines(map, id, (corners, candidate) => (candidate === area ? corners.map(moved) : corners));
    const taken = "enclosure" in area ? nooksIn(map, area) : [];
    return next === map
        ? map
        : {
              ...next,
              nooks: next.nooks.map((nook) =>
                  taken.includes(nook) ? { ...nook, outline: nook.outline.map(moved) } : nook,
              ),
              spawn: outlineContains(inside, map.spawn) ? moved(map.spawn) : map.spawn,
              stations: map.stations.map((station) => (outlineContains(inside, station) ? moved(station) : station)),
          };
}

export function changeRoom(
    map: CasinoMap,
    id: string,
    change: { readonly name?: string; readonly enclosure?: Enclosure; readonly height?: number | undefined },
): CasinoMap {
    if (change.name?.trim() === "" || (change.height ?? 1) <= 0) {
        return map;
    }
    return { ...map, rooms: map.rooms.map((room) => (room.id === id ? { ...room, ...change } : room)) };
}

/** @param change A ceiling height of `undefined` leaves the nook open to the ceiling of its room. */
export function changeNook(
    map: CasinoMap,
    id: string,
    change: { readonly name?: string; readonly height?: number | undefined },
): CasinoMap {
    if (change.name?.trim() === "") {
        return map;
    }
    return { ...map, nooks: map.nooks.map((nook) => (nook.id === id ? { ...nook, ...change } : nook)) };
}

/** Puts a low divider on a side of a nook, or takes it away. */
export function divideSide(map: CasinoMap, id: string, index: number, isDivided: boolean): CasinoMap {
    const nooks = map.nooks.map((nook) => {
        const outline = nook.outline.map(({ divider, ...corner }, at) =>
            (at === index ? isDivided : divider) ? { ...corner, divider: true } : corner,
        );
        return nook.id === id ? { ...nook, outline } : nook;
    });
    return { ...map, nooks };
}

/** Cuts away what a room shares with the others, so that its walls follow theirs. Null if nothing would be left. */
export function fitRoom(map: CasinoMap, id: string): CasinoMap | null {
    const others = map.rooms.filter((room) => room.id !== id).map(({ outline }) => outlineThrough(outline));
    const fitted = fitAround(cornersIn(map, id), others);
    return fitted === null ? null : changeOutlines(map, id, (corners, room) => (room.id === id ? fitted : corners));
}

/** Adds a room, cut to fit round the ones that are there. It looks like the nearest of them. */
export function addRoom(map: CasinoMap, outline: Corners): MapEdit {
    const ids = map.rooms.map((room) => room.id);
    const others = map.rooms.map((room) => outlineThrough(room.outline));
    const fitted = fitAround(outline, others);
    if (fitted === null) {
        return null;
    }
    const id = nextId("room", ids);
    const room: MapRoom = { id, name: `Room ${id.slice("room-".length)}`, enclosure: "walls", outline: fitted };
    if (!hasShape(room)) {
        return null;
    }
    const { minX, maxX, minZ, maxZ } = outlineThrough(fitted).bounds;
    const middle = { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
    const distances = others.map(({ sides }) => Math.min(...sides.map((side) => nearestOn(side, middle).distance)));
    const nearest = ids[distances.indexOf(Math.min(...distances))];
    const looks = { ...map.dressing.looks, [id]: map.dressing.looks[nearest] };
    return {
        map: { ...map, rooms: [...map.rooms, room], dressing: { ...map.dressing, looks } },
        selection: { kind: "room", id },
    };
}

/** Adds a nook to the room that its middle is in, with the look of that room. Null if it is in none. */
export function addNook(map: CasinoMap, outline: Corners): MapEdit {
    const { minX, maxX, minZ, maxZ } = outlineThrough(outline).bounds;
    const middle = { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
    const room = map.rooms.find((candidate) => outlineContains(outlineThrough(candidate.outline), middle));
    const id = nextId(
        "nook",
        [...map.rooms, ...map.nooks].map((area) => area.id),
    );
    const nook: MapNook = { id, name: `Nook ${id.slice("nook-".length)}`, outline };
    if (room === undefined || !hasShape(nook)) {
        return null;
    }
    const looks = { ...map.dressing.looks, [id]: map.dressing.looks[room.id] };
    return {
        map: { ...map, nooks: [...map.nooks, nook], dressing: { ...map.dressing, looks } },
        selection: { kind: "nook", id },
    };
}

/** A room with four straight walls between two opposite corners. */
export function boxBetween(a: FloorPoint, b: FloorPoint): Corners {
    const [minX, maxX] = [Math.min(a.x, b.x), Math.max(a.x, b.x)].map(toCentimetre);
    const [minZ, maxZ] = [Math.min(a.z, b.z), Math.max(a.z, b.z)].map(toCentimetre);
    return [
        { x: minX, z: minZ },
        { x: maxX, z: minZ },
        { x: maxX, z: maxZ },
        { x: minX, z: maxZ },
    ];
}

export function circleRound({ x, z }: FloorPoint, radius: number): Corners {
    const [middle, reach] = [{ x: toCentimetre(x), z: toCentimetre(z) }, toCentimetre(radius)];
    return [
        { x: middle.x - reach, z: middle.z, bend: reach },
        { x: middle.x + reach, z: middle.z, bend: reach },
    ];
}

export function cornersIn(map: CasinoMap, id: string): AreaCorners {
    return [...map.rooms, ...map.nooks].find((area) => area.id === id)?.outline ?? [];
}

/** The two corners that a side joins, or none if there is no such side. */
export function endsOf(map: CasinoMap, id: string, index: number): NookCorner[] {
    const corners = cornersIn(map, id);
    return index < corners.length ? [corners[index], corners[(index + 1) % corners.length]] : [];
}
