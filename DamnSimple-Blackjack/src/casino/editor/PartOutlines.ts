import { CasinoMap, MapStation } from "../floor/CasinoMap";
import { FloorPoint, headingVector } from "../floor/FloorGeometry";
import { FloorOutline, OutlineCorner, outlineThrough } from "../floor/FloorOutline";
import { FloorPath } from "../floor/FloorPath";
import { STATION_KINDS } from "../floor/StationKinds";
import { MapPart, stationIn } from "./MapEdits";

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
    if (space.shape === "cabinet") {
        const half = space.side / 2 + margin;
        return outlineThrough([at(-half, -half), at(half, -half), at(half, half), at(-half, half)]);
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

/** The edge of a part of the map, or null if it is not there. */
export function outlineOfPart(map: CasinoMap, part: MapPart, margin = 0): FloorOutline | null {
    if (part.kind === "room") {
        const room = map.rooms.find(({ id }) => id === part.id);
        return room === undefined ? null : outlineThrough(room.outline);
    }
    const station = stationIn(map, part);
    return station === null ? null : outlineOfStation(station, margin);
}

/** Follows paths in the notation of an SVG `d` attribute, in metres with +Z up. */
export function svgPath(sides: readonly FloorPath[]): string {
    const place = ({ x, z }: FloorPoint): string => `${x.toFixed(4)} ${z.toFixed(4)}`;
    return sides
        .map((side, index) => {
            const last = sides[index - 1];
            const isJoined = last !== undefined && last.to.x === side.from.x && last.to.z === side.from.z;
            const start = isJoined ? "" : `M${place(side.from)}`;
            if (side.kind === "line") {
                return `${start}L${place(side.to)}`;
            }
            const radius = side.curveRadius.toFixed(4);
            return `${start}A${radius} ${radius} 0 0 ${side.sweep > 0 ? 1 : 0} ${place(side.to)}`;
        })
        .join("");
}
