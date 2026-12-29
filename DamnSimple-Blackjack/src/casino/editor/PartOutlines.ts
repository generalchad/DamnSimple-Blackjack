import { CasinoMap, MapDoorway, MapStation } from "../floor/CasinoMap";
import { FloorPoint, headingVector } from "../floor/FloorGeometry";
import { FloorOutline, OutlineCorner, outlineThrough, sidesByCorner } from "../floor/FloorOutline";
import { FloorPath, lengthOf, marksAlong, nearestOn, pieceOf, pointOn } from "../floor/FloorPath";
import { STATION_KINDS } from "../floor/StationKinds";
import { doorwayIn, MapPart, areaIn, stationIn } from "./MapEdits";
import { SAME_LINE } from "./SharedWalls";

/** The size of the ring round a chosen corner, in metres. */
const CORNER_MARK = 0.35;

/** The edge of a station, wherever it stands, with some space round it. */
export function outlineOfStation({ kind, x, z, heading }: MapStation, margin = 0): FloorOutline {
    const { space } = STATION_KINDS[kind];
    const angle = (heading * Math.PI) / 180;
    const [ahead, across] = [headingVector(angle), headingVector(angle + Math.PI / 2)];
    const at = (right: number, forward: number, bend = 0): OutlineCorner => ({
        x: x + across.x * right + ahead.x * forward,
        z: z + across.z * right + ahead.z * forward,
        bend,
    });
    if (space.shape === "box") {
        const [right, front] = [space.width / 2 + margin, space.depth / 2 + margin];
        return outlineThrough([at(-right, -front), at(right, -front), at(right, front), at(-right, front)]);
    }
    const radius = space.depth / 2 + margin;
    const reach = (space.length - space.depth) / 2;
    // A round table has no straight sides between its two halves.
    return outlineThrough(
        reach === 0
            ? [at(0, -radius, radius), at(0, radius, radius)]
            : [at(-reach, -radius), at(reach, -radius, radius), at(reach, radius), at(-reach, radius, radius)],
    );
}

/** The lines that mark a part of the map, which close only round a room, a nook or a station. None if it is not there. */
export function linesOfPart(map: CasinoMap, part: MapPart, margin = 0): readonly FloorPath[] {
    const station = stationIn(map, part);
    if (station !== null) {
        return outlineOfStation(station, margin).sides;
    }
    const doorway = doorwayIn(map, part);
    if (doorway !== null) {
        return [pathOfDoorway(map, doorway)];
    }
    const area = areaIn(map, part);
    if (area === null || part.kind === "station" || part.kind === "doorway") {
        return [];
    }
    if (part.kind === "room" || part.kind === "nook") {
        return outlineThrough(area.outline).sides;
    }
    const corner = area.outline[part.index];
    if (corner === undefined) {
        return [];
    }
    return part.kind === "side"
        ? [sidesByCorner(area.outline)[part.index]]
        : outlineThrough([
              { x: corner.x - CORNER_MARK, z: corner.z, bend: CORNER_MARK },
              { x: corner.x + CORNER_MARK, z: corner.z, bend: CORNER_MARK },
          ]).sides;
}

/** The middle of a part of the map, and how long it is. Null if it is not there. */
export function placeOfPart(map: CasinoMap, part: MapPart): { centre: FloorPoint; size: number } | null {
    const points = linesOfPart(map, part).flatMap((path) => marksAlong(path, 0.5).map((mark) => pointOn(path, mark)));
    if (points.length === 0) {
        return null;
    }
    const [xs, zs] = [points.map(({ x }) => x), points.map(({ z }) => z)];
    const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    return { centre: { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 }, size: Math.max(maxX - minX, maxZ - minZ) };
}

/** Where a doorway opens the wall it is in, or a line of its width if it is in none. */
export function pathOfDoorway({ rooms }: CasinoMap, { x, z, width }: MapDoorway): FloorPath {
    for (const side of rooms.flatMap(({ outline }) => outlineThrough(outline).sides)) {
        const { along, distance } = nearestOn(side, { x, z });
        if (distance <= SAME_LINE) {
            return pieceOf(side, Math.max(0, along - width / 2), Math.min(lengthOf(side), along + width / 2));
        }
    }
    return { kind: "line", from: { x: x - width / 2, z }, to: { x: x + width / 2, z } };
}

/** Follows paths in the notation of an SVG `d` attribute, in metres with +Z up. */
export function svgPath(sides: readonly FloorPath[]): string {
    const place = ({ x, z }: FloorPoint): string => `${x.toFixed(4)} ${z.toFixed(4)}`;
    return sides
        .map((side, index) => {
            const last = sides[index - 1];
            const isJoined = last?.to.x === side.from.x && last.to.z === side.from.z;
            const start = isJoined ? "" : `M${place(side.from)}`;
            if (side.kind === "line") {
                return `${start}L${place(side.to)}`;
            }
            const radius = side.curveRadius.toFixed(4);
            return `${start}A${radius} ${radius} 0 0 ${side.sweep > 0 ? 1 : 0} ${place(side.to)}`;
        })
        .join("");
}
