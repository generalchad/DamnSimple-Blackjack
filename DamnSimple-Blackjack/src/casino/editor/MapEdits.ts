import { CasinoMap, MapDoorway, MapNook, MapRoom, MapStation } from "../floor/CasinoMap";
import { FloorPoint } from "../floor/FloorGeometry";
import { outlineContains, outlineThrough } from "../floor/FloorOutline";
import { STATION_KINDS, StationKindId } from "../floor/StationKinds";
import { roomsOnDoorway } from "./SharedWalls";

/**
 * A part of the map that can be chosen. Rooms, nooks and stations have ids, which outlive every change.
 * `corner` is a corner of a room or nook and `side` the side from it to the next, both under the id of that.
 */
export type MapPart =
    | { readonly kind: "room"; readonly id: string }
    | { readonly kind: "nook"; readonly id: string }
    | { readonly kind: "station"; readonly id: string }
    | { readonly kind: "corner"; readonly id: string; readonly index: number }
    | { readonly kind: "side"; readonly id: string; readonly index: number }
    | { readonly kind: "doorway"; readonly index: number };

const TURN = 360;

export function isSamePart(a: MapPart | null, b: MapPart | null): boolean {
    return JSON.stringify(a && keysOf(a)) === JSON.stringify(b && keysOf(b));
}

function keysOf(part: MapPart): (string | number)[] {
    return [part.kind, "id" in part ? part.id : "", "index" in part ? part.index : 0];
}

export function stationIn(map: CasinoMap, part: MapPart | null): MapStation | null {
    return (part?.kind === "station" && map.stations.find(({ id }) => id === part.id)) || null;
}

/** The room or nook that a part is, or is a corner or side of. */
export function areaIn(map: CasinoMap, part: MapPart | null): MapRoom | MapNook | null {
    if (part === null || part.kind === "station" || part.kind === "doorway") {
        return null;
    }
    return [...map.rooms, ...map.nooks].find(({ id }) => id === part.id) ?? null;
}

/** The nooks that lie in a room. */
export function nooksIn(map: CasinoMap, room: MapRoom): MapNook[] {
    const outline = outlineThrough(room.outline);
    return map.nooks.filter((nook) => {
        const { minX, maxX, minZ, maxZ } = outlineThrough(nook.outline).bounds;
        return outlineContains(outline, { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 });
    });
}

export function doorwayIn(map: CasinoMap, part: MapPart | null): MapDoorway | null {
    return (part?.kind === "doorway" && map.doorways[part.index]) || null;
}

export function hasPart(map: CasinoMap, part: MapPart): boolean {
    switch (part.kind) {
        case "station":
            return stationIn(map, part) !== null;
        case "room":
        case "nook":
            return areaIn(map, part) !== null;
        default:
            return part.index < countBeside(map, part);
    }
}

/** How many there are of what a part is counted among. If that changes, its number may mean another one. */
export function countBeside(map: CasinoMap, part: MapPart): number {
    if (part.kind === "doorway") {
        return map.doorways.length;
    }
    return part.kind === "corner" || part.kind === "side" ? (areaIn(map, part)?.outline.length ?? 0) : 0;
}

/** What to call a part of the map. Several stations share a name, so their ids tell them apart. */
export function nameOf(map: CasinoMap, part: MapPart): string {
    if (part.kind === "station") {
        const station = stationIn(map, part);
        return station === null ? part.id : `${STATION_KINDS[station.kind].name} (${station.id})`;
    }
    if (part.kind === "doorway") {
        const names = roomsOnDoorway(map, map.doorways[part.index]).map(({ name }) => name);
        return names.length === 2 ? `Doorway from ${names[0]} to ${names[1]}` : `Doorway ${part.index + 1}`;
    }
    const area = areaIn(map, part)?.name ?? part.id;
    if (part.kind === "room" || part.kind === "nook") {
        return area;
    }
    return `${part.kind === "corner" ? "Corner" : "Side"} ${part.index + 1} of ${area}`;
}

/** The map with one station somewhere else, to the centimetre. */
export function moveStation(map: CasinoMap, id: string, { x, z }: FloorPoint): CasinoMap {
    return changeStation(map, id, { x: toCentimetre(x), z: toCentimetre(z) });
}

/** Turns a station to a heading in degrees. What has square corners stands square to the axes, so it takes the nearest way. */
export function turnStation(map: CasinoMap, id: string, heading: number): CasinoMap {
    const station = map.stations.find((candidate) => candidate.id === id);
    const step = station !== undefined && STATION_KINDS[station.kind].space.shape === "box" ? 90 : 0.1;
    // Whole numbers of tenths, because 0.1 itself is not exact.
    const steps = Math.round(heading / step);
    const turned = step < 1 ? steps / 10 : steps * step;
    return changeStation(map, id, { heading: ((turned % TURN) + TURN) % TURN });
}

function changeStation(map: CasinoMap, id: string, change: Partial<MapStation>): CasinoMap {
    return {
        ...map,
        stations: map.stations.map((station) => (station.id === id ? { ...station, ...change } : station)),
    };
}

/** A changed map, and what to choose in it. Null if there is nothing to do. */
export type MapEdit = { readonly map: CasinoMap; readonly selection: MapPart | null } | null;

export function addStation(
    map: CasinoMap,
    kind: StationKindId,
    { x, z }: FloorPoint,
    heading = 0,
): { map: CasinoMap; selection: MapPart } {
    const id = nextId(
        kind,
        map.stations.map((station) => station.id),
    );
    const station = { id, kind, x: toCentimetre(x), z: toCentimetre(z), heading };
    return { map: { ...map, stations: [...map.stations, station] }, selection: { kind: "station", id } };
}

/** The first number after every one in use, since saved seats must not find another station under an old id. */
export function nextId(prefix: string, ids: readonly string[]): string {
    const numbers = ids
        .filter((id) => id.startsWith(`${prefix}-`))
        .map((id) => Number(id.slice(prefix.length + 1)))
        .filter(Number.isInteger);
    return `${prefix}-${Math.max(0, ...numbers) + 1}`;
}

/** Takes a station, a doorway or a nook away, or a room with all that is in it and on its walls. */
export function removeWhole(map: CasinoMap, part: MapPart): MapEdit {
    if (part.kind === "station") {
        return { map: { ...map, stations: map.stations.filter(({ id }) => id !== part.id) }, selection: null };
    }
    if (part.kind === "doorway") {
        return { map: { ...map, doorways: map.doorways.filter((_, index) => index !== part.index) }, selection: null };
    }
    const without = (ids: readonly string[]): CasinoMap => {
        const looks = Object.entries(map.dressing.looks).filter(([id]) => !ids.includes(id));
        return {
            ...map,
            rooms: map.rooms.filter(({ id }) => !ids.includes(id)),
            nooks: map.nooks.filter(({ id }) => !ids.includes(id)),
            dressing: { ...map.dressing, looks: Object.fromEntries(looks) },
        };
    };
    if (part.kind === "nook") {
        return { map: without([part.id]), selection: null };
    }
    const room = map.rooms.find(({ id }) => id === part.id);
    // Players have to come in somewhere.
    if (room === undefined || map.rooms.length === 1) {
        return null;
    }
    const outline = outlineThrough(room.outline);
    return {
        map: {
            ...without([room.id, ...nooksIn(map, room).map(({ id }) => id)]),
            doorways: map.doorways.filter((doorway) => !roomsOnDoorway(map, doorway).includes(room)),
            stations: map.stations.filter((station) => !outlineContains(outline, station)),
        },
        selection: null,
    };
}

export function toCentimetre(length: number): number {
    return Math.round(length * 100) / 100 + 0;
}
