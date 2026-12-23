import { CasinoMap, MapStation } from "../floor/CasinoMap";
import { FloorPoint } from "../floor/FloorGeometry";
import { STATION_KINDS } from "../floor/StationKinds";

/** A part of the map that can be chosen. Ids outlive every change, unlike places in a list. */
export interface MapPart {
    readonly kind: "room" | "station";
    readonly id: string;
}

export function isSamePart(a: MapPart | null, b: MapPart | null): boolean {
    return a?.kind === b?.kind && a?.id === b?.id;
}

export function stationIn(map: CasinoMap, part: MapPart | null): MapStation | null {
    return (part?.kind === "station" && map.stations.find(({ id }) => id === part.id)) || null;
}

export function hasPart({ rooms, stations }: CasinoMap, { kind, id }: MapPart): boolean {
    return (kind === "room" ? rooms : stations).some((part) => part.id === id);
}

/** What to call a part of the map. Several stations share a name, so their ids tell them apart. */
export function nameOf(map: CasinoMap, part: MapPart): string {
    const station = stationIn(map, part);
    if (station !== null) {
        return `${STATION_KINDS[station.kind].name} (${station.id})`;
    }
    return map.rooms.find(({ id }) => id === part.id)?.name ?? part.id;
}

/** The map with one station somewhere else, to the centimetre. */
export function moveStation(map: CasinoMap, id: string, { x, z }: FloorPoint): CasinoMap {
    const place = { x: toCentimetre(x), z: toCentimetre(z) };
    return {
        ...map,
        stations: map.stations.map((station) => (station.id === id ? { ...station, ...place } : station)),
    };
}

function toCentimetre(length: number): number {
    return Math.round(length * 100) / 100 + 0;
}
