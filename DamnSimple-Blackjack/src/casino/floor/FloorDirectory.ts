import { FloorLayout, FloorStation } from "./FloorLayout";
import { STATION_KINDS } from "./StationKinds";
import { stationName } from "./StationNames";

export interface DirectoryEntry {
    readonly station: FloorStation;
    /** Tells the station apart from others of its kind. */
    readonly name: string;
}

export interface DirectoryRoom {
    readonly name: string;
    readonly entries: readonly DirectoryEntry[];
}

/** Every room that has a station, with its stations, in the map's order. */
export function listStations({ rooms, stations }: FloorLayout): DirectoryRoom[] {
    return rooms
        .map(({ id, name }) => ({
            name,
            entries: stations
                .filter(({ roomId }) => roomId === id)
                .map((station) => ({ station, name: nameAmong(stations, station) })),
        }))
        .filter(({ entries }) => entries.length > 0);
}

/** The station that a link to a game leads to, or null if the casino has no such game. */
export function findGame({ stations }: Pick<FloorLayout, "stations">, game: string | null): FloorStation | null {
    return stations.find(({ kind }) => kind === game) ?? stations.find(({ id }) => id === game) ?? null;
}

function nameAmong(stations: readonly FloorStation[], station: FloorStation): string {
    const alike = stations.filter(({ kind }) => kind === station.kind);
    if (alike.length === 1) {
        return stationName(station);
    }
    const type = STATION_KINDS[station.kind].space.shape === "cabinet" ? "Machine" : "Table";
    return `${stationName(station)}, ${type} ${alike.indexOf(station) + 1}`;
}
