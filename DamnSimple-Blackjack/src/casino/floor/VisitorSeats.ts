import { clearanceFrom, headingVector } from "./FloorGeometry";
import type { FloorStation } from "./FloorLayout";
import { stoolPlaces } from "./FloorSurfaces";
import { STATION_KINDS } from "./StationKinds";
import type { VisitorPlace } from "./VisitorWalk";

/** Players who stand at the same table stand this far apart. */
const APART = 0.75;

/** Where somebody is who plays at a station. */
export interface StationPlace extends VisitorPlace {
    /** Whether they sit on a stool there. */
    readonly isSeated: boolean;
}

/**
 * Where one of the players at a station is drawn. At a card table they take a stool each, and stand when there is
 * none left.
 * @param index How many others came before them.
 */
export function placeAtStation(station: FloorStation, index: number): StationPlace {
    const { seats = "row", space } = STATION_KINDS[station.kind];
    const stool = seats === "row" && space.shape === "table" ? stoolPlaces(station)[index] : undefined;
    if (stool !== undefined) {
        const { outX, outZ } = clearanceFrom(stool, station.footprint);
        return { point: stool, heading: Math.atan2(-outX, -outZ), isSeated: true };
    }
    const { approach, heading } = station;
    const ahead = headingVector(heading);
    const aside = Math.ceil(index / 2) * (index % 2 === 0 ? 1 : -1) * APART;
    const point = { x: approach.x + ahead.z * aside, z: approach.z - ahead.x * aside };
    return { point, heading, isSeated: false };
}
