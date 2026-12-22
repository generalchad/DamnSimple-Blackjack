import { clearanceFrom, distanceBetween, FloorPoint, headingVector } from "./FloorGeometry";
import { FloorLayout, FloorStation } from "./FloorLayout";
import { outlineContains } from "./FloorOutline";

/** How close a player's centre must be to the edge of a station before it offers a seat. */
export const STATION_REACH = 1.3;
/** How far off to the side a player may look, as the cosine of 60 degrees. */
const MIN_FACING = 0.5;

/** The station a player is standing at and looking at, or null. Beside several, the one they face most directly. */
export function findStationInReach(layout: FloorLayout, position: FloorPoint, heading: number): FloorStation | null {
    const forward = headingVector(heading);
    let best: FloorStation | null = null;
    let bestFacing = MIN_FACING;
    for (const station of layout.stations) {
        const room = layout.rooms.find(({ id }) => id === station.roomId);
        const isNear = clearanceFrom(position, station.footprint).distance <= STATION_REACH;
        const distance = distanceBetween(position, station.centre);
        if (room === undefined || !outlineContains(room.outline, position) || !isNear || distance === 0) {
            continue;
        }
        const towardX = (station.centre.x - position.x) / distance;
        const towardZ = (station.centre.z - position.z) / distance;
        const facing = towardX * forward.x + towardZ * forward.z;
        if (facing > bestFacing) {
            best = station;
            bestFacing = facing;
        }
    }
    return best;
}
