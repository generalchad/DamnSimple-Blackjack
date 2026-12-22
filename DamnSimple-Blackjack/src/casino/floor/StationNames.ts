import { FloorStation } from "./FloorLayout";
import { STATION_KINDS } from "./StationKinds";

/** What players call a station. */
export function stationName({ kind }: FloorStation): string {
    return STATION_KINDS[kind].name;
}
