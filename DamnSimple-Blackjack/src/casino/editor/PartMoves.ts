import { CasinoMap, MapStation } from "../floor/CasinoMap";
import { distanceBetween, FloorPoint } from "../floor/FloorGeometry";
import { WALL_RADIUS } from "../floor/FloorLayout";
import { outlineThrough, sidesByCorner } from "../floor/FloorOutline";
import { leftOf, lengthOf, nearestOn, pointOn } from "../floor/FloorPath";
import { areaIn, doorwayIn, MapPart, moveStation, stationIn } from "./MapEdits";
import { outlineOfStation } from "./PartOutlines";
import { cornersIn, endsOf, moveArea, moveCorner, moveSide } from "./RoomEdits";
import { sharedWalls, slideDoorway } from "./SharedWalls";

/** How strongly a thing being moved is drawn to others. */
export interface Snap {
    /** How near something must be to draw it in, in metres. 0 turns snapping off. */
    readonly reach: number;
}

export const NO_SNAP: Snap = { reach: 0 };
/** Things land on a grid of this size, in metres, unless something else draws them in. */
export const GRID = 0.25;
/** The space left between a station and the wall it is drawn to. */
const WALL_GAP = 0.1;

/** Moves a part of the map from where it was taken hold of to somewhere else. A side moves only straight in or out. */
export function dragPart(map: CasinoMap, part: MapPart, from: FloorPoint, to: FloorPoint, snap: Snap): CasinoMap {
    const by = { x: to.x - from.x, z: to.z - from.z };
    switch (part.kind) {
        case "station": {
            const station = stationIn(map, part);
            if (station === null) {
                return map;
            }
            const place = { x: station.x + by.x, z: station.z + by.z };
            return moveStation(map, part.id, snapped(place, linesNear(map, station, place, snap), snap));
        }
        case "doorway": {
            const doorway = doorwayIn(map, part);
            if (doorway === null) {
                return map;
            }
            const slid = slideDoorway(map, part.index, { x: doorway.x + by.x, z: doorway.z + by.z });
            const middle = middleNear(map, slid.doorways[part.index], snap);
            return middle === null ? slid : slideDoorway(map, part.index, middle);
        }
        case "corner": {
            const corner = cornersIn(map, part.id)[part.index];
            if (corner === undefined) {
                return map;
            }
            const place = { x: corner.x + by.x, z: corner.z + by.z };
            return moveCorner(map, part.id, part.index, snappedCorner(map, corner, place, snap));
        }
        case "side":
            return dragSide(map, part.id, part.index, by, snap);
        case "room":
        case "nook": {
            const corner = cornersIn(map, part.id)[0];
            if (corner === undefined) {
                return map;
            }
            return moveArea(map, part.id, areaOffset(map, part.id, by, snap));
        }
    }
}

/** Moves a part by a small step, just as far as asked. */
export function nudgePart(map: CasinoMap, part: MapPart, by: FloorPoint): CasinoMap {
    return dragPart(map, part, { x: 0, z: 0 }, by, NO_SNAP);
}

interface Lines {
    readonly x: readonly number[];
    readonly z: readonly number[];
}

/** A place drawn to the nearest line within reach, or else to the grid, east and north each by themselves. */
function snapped({ x, z }: FloorPoint, lines: Lines, snap: Snap): FloorPoint {
    return { x: snappedLength(x, lines.x, snap), z: snappedLength(z, lines.z, snap) };
}

function snappedLength(value: number, lines: readonly number[], { reach }: Snap): number {
    if (reach === 0) {
        return value;
    }
    const near = lines
        .filter((line) => Math.abs(line - value) <= reach)
        .sort((a, b) => Math.abs(a - value) - Math.abs(b - value));
    return near[0] ?? Math.round(value / GRID) * GRID;
}

/** The lines that a station is drawn to: in a row with others, or with an edge along a straight wall. */
function linesNear(map: CasinoMap, station: MapStation, place: FloorPoint, { reach }: Snap): Lines {
    const others = map.stations.filter(({ id }) => id !== station.id);
    const { bounds } = outlineOfStation({ ...station, ...place }, WALL_GAP + WALL_RADIUS);
    const x = others.map((other) => other.x);
    const z = others.map((other) => other.z);
    for (const side of map.rooms.flatMap(({ outline }) => outlineThrough(outline).sides)) {
        // The station has to stand beside the wall, and not beyond its end.
        if (
            side.kind !== "line" ||
            nearestOn(side, place).distance > Math.max(place.x - bounds.minX, place.z - bounds.minZ) + reach
        ) {
            continue;
        }
        if (Math.abs(side.from.x - side.to.x) < 1e-6) {
            const half = place.x - bounds.minX;
            x.push(side.from.x + (place.x > side.from.x ? half : -half));
        } else if (Math.abs(side.from.z - side.to.z) < 1e-6) {
            const half = place.z - bounds.minZ;
            z.push(side.from.z + (place.z > side.from.z ? half : -half));
        }
    }
    return { x, z };
}

/** Corners are drawn to other corners first, then to walls, and then into line with other corners. */
function snappedCorner(map: CasinoMap, own: FloorPoint, place: FloorPoint, snap: Snap): FloorPoint {
    if (snap.reach === 0) {
        return place;
    }
    const isOwn = (corner: FloorPoint): boolean => distanceBetween(corner, own) < 0.01;
    const areas = [...map.rooms, ...map.nooks];
    const corners = areas.flatMap(({ outline }): readonly FloorPoint[] => outline).filter((corner) => !isOwn(corner));
    const walls = areas
        .filter(({ outline }) => !outline.some(isOwn))
        .flatMap(({ outline }) => outlineThrough(outline).sides)
        .map((side) => nearestOn(side, place).point);
    for (const candidates of [corners, walls]) {
        const [nearest] = candidates
            .filter((candidate) => distanceBetween(candidate, place) <= snap.reach)
            .sort((a, b) => distanceBetween(a, place) - distanceBetween(b, place));
        if (nearest !== undefined) {
            return nearest;
        }
    }
    return snapped(place, { x: corners.map(({ x }) => x), z: corners.map(({ z }) => z) }, snap);
}

/** How far a room or nook moves: so that one of its corners meets another one's, or else by whole steps of the grid. */
function areaOffset(map: CasinoMap, id: string, by: FloorPoint, { reach }: Snap): FloorPoint {
    if (reach === 0) {
        return by;
    }
    const others = [...map.rooms, ...map.nooks]
        .filter((area) => area.id !== id)
        .flatMap(({ outline }): readonly FloorPoint[] => outline);
    const meetings = cornersIn(map, id).flatMap((corner) =>
        others.map((other) => ({ x: other.x - corner.x, z: other.z - corner.z })),
    );
    const [nearest] = meetings
        .filter((offset) => distanceBetween(offset, by) <= reach)
        .sort((a, b) => distanceBetween(a, by) - distanceBetween(b, by));
    return nearest ?? snapped(by, { x: [], z: [] }, { reach });
}

function dragSide(map: CasinoMap, id: string, index: number, by: FloorPoint, { reach }: Snap): CasinoMap {
    const ends = endsOf(map, id, index);
    if (ends.length === 0) {
        return map;
    }
    const [from, to] = ends;
    const length = distanceBetween(from, to);
    const out = { x: (to.z - from.z) / length, z: (from.x - to.x) / length };
    const along = (point: FloorPoint): number => point.x * out.x + point.z * out.z;
    const others = [...map.rooms, ...map.nooks]
        .flatMap(({ outline }): readonly FloorPoint[] => outline)
        .filter((corner) => ends.every((end) => distanceBetween(end, corner) > 0.01))
        .map((corner) => along(corner) - along(from));
    const distance = snappedLength(along(by), others, { reach });
    return moveSide(map, id, index, { x: out.x * distance, z: out.z * distance });
}

/** The middle of a wall that a doorway is close to, which draws it there. */
function middleNear(map: CasinoMap, doorway: FloorPoint, { reach }: Snap): FloorPoint | null {
    const middles = sharedWalls(map).map(({ path }) => pointOn(path, lengthOf(path) / 2));
    return middles.find((middle) => distanceBetween(middle, doorway) <= reach) ?? null;
}

/** A place that is not taken by anything yet, drawn to corners, walls and the grid. */
export function snapPlace(map: CasinoMap, place: FloorPoint, snap: Snap): FloorPoint {
    return snappedCorner(map, { x: Number.NaN, z: Number.NaN }, place, snap);
}

/** How far the middle of a side is bent if it is pulled to a point. */
export function bendTo(map: CasinoMap, part: MapPart, point: FloorPoint, { reach }: Snap): number {
    const area = areaIn(map, part);
    const [from, to] = part.kind === "side" ? endsOf(map, part.id, part.index) : [];
    if (area === null || part.kind !== "side" || from === undefined || to === undefined) {
        return 0;
    }
    const straight = sidesByCorner(area.outline.map(({ x, z }) => ({ x, z })))[part.index];
    const inward = leftOf(straight, 0);
    const middle = { x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 };
    const bend = (middle.x - point.x) * inward.x + (middle.z - point.z) * inward.z;
    const half = distanceBetween(from, to) / 2;
    // Straight and half round are the two that people aim for.
    return snappedLength(bend, reach === 0 ? [] : [0, half, -half], { reach });
}
