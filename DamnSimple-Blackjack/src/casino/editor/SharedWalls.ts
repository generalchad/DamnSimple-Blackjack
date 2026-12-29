import { CasinoMap, MapDoorway, MapRoom } from "../floor/CasinoMap";
import { clamp, distanceBetween, FloorPoint } from "../floor/FloorGeometry";
import { outlineThrough } from "../floor/FloorOutline";
import { FloorPath, lengthOf, nearestOn, pieceOf, pointOn } from "../floor/FloorPath";

/** How far apart two rooms' copies of a wall may be, in metres, for figures that were rounded. */
export const SAME_LINE = 0.01;
/** The shortest piece of shared wall that counts. */
const SHORTEST_SHARED = 0.1;
/** The width of a new doorway, where the wall has space for it. */
const DOORWAY_WIDTH = 2.5;

/** A piece of wall with a room on both sides, which is where a doorway can go. */
export interface SharedWall {
    readonly path: FloorPath;
    readonly rooms: readonly [MapRoom, MapRoom];
}

/** The rooms that have a doorway on one of their sides. */
export function roomsOnDoorway({ rooms }: CasinoMap, doorway: FloorPoint): MapRoom[] {
    return rooms.filter(({ outline }) =>
        outlineThrough(outline).sides.some((side) => nearestOn(side, doorway).distance <= SAME_LINE),
    );
}

export function sharedWalls({ rooms }: CasinoMap): SharedWall[] {
    const sided = rooms.map((room) => ({ room, sides: outlineThrough(room.outline).sides }));
    return sided.flatMap((a, index) =>
        sided
            .slice(index + 1)
            .flatMap((b) =>
                piecesBetween(a.sides, b.sides).map((path): SharedWall => ({ path, rooms: [a.room, b.room] })),
            ),
    );
}

/** The pieces that the sides of two rooms have in common. */
function piecesBetween(sides: readonly FloorPath[], others: readonly FloorPath[]): FloorPath[] {
    return sides.flatMap((side) => others.flatMap((other) => sharedPieces(side, other)));
}

/** The pieces of one path that another follows too. */
function sharedPieces(path: FloorPath, other: FloorPath): FloorPath[] {
    const ends = [other.from, other.to].map((end) => nearestOn(path, end).along);
    const marks = [0, ...ends, lengthOf(path)].sort((a, b) => a - b);
    return marks.slice(1).flatMap((end, index) => {
        const start = marks[index];
        const isShared =
            end - start >= SHORTEST_SHARED &&
            [0.25, 0.5, 0.75].every(
                (share) => nearestOn(other, pointOn(path, start + (end - start) * share)).distance <= SAME_LINE,
            );
        return isShared ? [pieceOf(path, start, end)] : [];
    });
}

/** The place for a doorway nearest to a point, or null if no shared wall has space for it. */
function placeOnWall(walls: readonly SharedWall[], width: number, point: FloorPoint): FloorPoint | null {
    const places = walls
        .filter(({ path }) => lengthOf(path) >= width)
        .map(({ path }) => {
            const { along } = nearestOn(path, point);
            return pointOn(path, clamp(along, width / 2, lengthOf(path) - width / 2));
        });
    return places.reduce<FloorPoint | null>(
        (best, place) => (best === null || distanceBetween(place, point) < distanceBetween(best, point) ? place : best),
        null,
    );
}

/** Slides a doorway to the place nearest to a point, on this wall or another. It stays put if it fits nowhere. */
export function slideDoorway(map: CasinoMap, index: number, point: FloorPoint): CasinoMap {
    const doorway = map.doorways[index];
    const place = placeOnWall(sharedWalls(map), doorway.width, point);
    return place === null ? map : withDoorway(map, index, { ...doorway, ...exact(place) });
}

export function sizeDoorway(
    map: CasinoMap,
    index: number,
    size: { readonly width?: number; readonly height?: number | undefined },
): CasinoMap {
    const isSize = Object.values(size).every((length) => length === undefined || length > 0);
    return isSize ? withDoorway(map, index, { ...map.doorways[index], ...size }) : map;
}

function withDoorway(map: CasinoMap, index: number, changed: MapDoorway): CasinoMap {
    return { ...map, doorways: map.doorways.map((doorway, place) => (place === index ? changed : doorway)) };
}

/** Opens a doorway in the shared wall nearest to a point. Null if the nearest is further away than `reach`. */
export function addDoorway(map: CasinoMap, point: FloorPoint, reach: number): CasinoMap | null {
    const [nearest] = sharedWalls(map)
        .map(({ path }) => ({ path, distance: nearestOn(path, point).distance }))
        .filter(({ distance }) => distance <= reach)
        .sort((a, b) => a.distance - b.distance);
    if (nearest === undefined) {
        return null;
    }
    const width = Math.floor(Math.min(DOORWAY_WIDTH, lengthOf(nearest.path)) * 10) / 10;
    const { along } = nearestOn(nearest.path, point);
    const place = pointOn(nearest.path, clamp(along, width / 2, lengthOf(nearest.path) - width / 2));
    return width > 0 ? { ...map, doorways: [...map.doorways, { ...exact(place), width }] } : null;
}

/** To a tenth of a millimetre, as the file keeps it. A doorway on a curve has no round figures. */
export function exact({ x, z }: FloorPoint): FloorPoint {
    return { x: toTenthOfMillimetre(x), z: toTenthOfMillimetre(z) };
}

export function toTenthOfMillimetre(length: number): number {
    return Math.round(length * 10_000) / 10_000 + 0;
}
