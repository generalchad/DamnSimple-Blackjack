import { CASINO_FLOOR } from "./CasinoFloor";
import { readCasinoMap } from "./CasinoMap";
import { buildFloorLayout, FloorLayout, FloorStation } from "./FloorLayout";
import { listStations } from "./FloorDirectory";
import { doorwaySides } from "./FloorSurfaces";
import casualFloor from "./casual-floor.json";
import landing from "./landing.json";

export interface CasinoLevel {
    readonly name: string;
    readonly layout: FloorLayout;
}

/** Each unopened floor starts with the same empty landing, in the editor's map format. */
function emptyLevel(name: string): CasinoLevel {
    const map = readCasinoMap(landing);
    const rooms = map.rooms.map((room) => (room.id === "landing" ? { ...room, name } : room));
    return { name, layout: buildFloorLayout({ ...map, rooms }) };
}

export const CASINO_LEVELS = [
    { name: "Main Casino", layout: CASINO_FLOOR },
    { name: "Casual Games", layout: buildFloorLayout(readCasinoMap(casualFloor)) },
    emptyLevel("Macau"),
    emptyLevel("Europe"),
    emptyLevel("India"),
    emptyLevel("Britain and Australia"),
];

export function elevatorDoor(layout: FloorLayout) {
    const door = doorwaySides(layout).find(({ room }) => room.id === "entrance");
    if (!door) throw new Error("The elevator has no door.");
    return door;
}

/** Station ids are addresses in saved seats and on the wire, so they must be unique across the building. */
export function casinoBuilding(levels: readonly CasinoLevel[]) {
    const stations = levels.flatMap(({ layout }) => layout.stations);
    const byStation = new Map<string, CasinoLevel>();
    for (const level of levels) {
        for (const { id } of level.layout.stations) {
            if (byStation.has(id)) throw new Error(`Two stations have the id "${id}".`);
            byStation.set(id, level);
        }
    }
    return {
        levels,
        stations,
        spawn: levels[0].layout.spawn,
        rooms: levels.flatMap(({ layout }) => layout.rooms),
        levelOf: (station: FloorStation) => byStation.get(station.id)!,
        directory: levels.flatMap(({ name, layout }, index) =>
            listStations(layout).map((room) => ({ ...room, name: index === 0 ? room.name : `${name} · ${room.name}` })),
        ),
    };
}
