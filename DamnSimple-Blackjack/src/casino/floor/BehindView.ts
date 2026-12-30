import { clearanceFrom, FloorPoint, headingVector, Obstacle } from "./FloorGeometry";
import { FloorLayout, WALL_RADIUS } from "./FloorLayout";
import { thickened } from "./FloorPath";
import { stationHeight } from "./FloorSurfaces";

/** Where the camera is for a player who watches their own figure: behind it, a little to the right, and above. */
const BEHIND = 2.3;
const RIGHT = 0.45;
export const BEHIND_HEIGHT = 2;
/** How far the camera keeps from what it could look into, in metres. */
const CLEARANCE = 0.22;
/** Nearer than this, the player's own head would fill the view. */
const NEAREST = 0.75;
/** How quickly the camera goes back out once there is room again, as a share of the way each second. */
const RESPONSE = 4;
const STEP = 0.05;

/** Keeps a camera behind a player, and out of the walls. */
export class BehindView {
    private readonly solids: readonly Obstacle[];
    private distance = 0;

    constructor({ rooms, stations }: FloorLayout) {
        const tall = stations.filter((station) => {
            const room = rooms.find(({ id }) => id === station.roomId)!;
            return stationHeight(station, room) > BEHIND_HEIGHT - CLEARANCE;
        });
        this.solids = [
            ...rooms.flatMap(({ walls }) => walls.map((path) => thickened(path, WALL_RADIUS))),
            ...tall.map(({ footprint }) => footprint),
        ];
    }

    /** Where the camera goes now, or null if there is no room for it and the player sees with their own eyes. */
    public placeBehind(place: FloorPoint, heading: number, seconds: number): FloorPoint | null {
        const ahead = headingVector(heading);
        const length = Math.hypot(BEHIND, RIGHT);
        const way = {
            x: (-ahead.x * BEHIND + ahead.z * RIGHT) / length,
            z: (-ahead.z * BEHIND - ahead.x * RIGHT) / length,
        };
        const at = (distance: number): FloorPoint => ({ x: place.x + way.x * distance, z: place.z + way.z * distance });
        let free = 0;
        while (free < length && this.isClear(at(free + STEP))) {
            free += STEP;
        }
        // In at once, so that it never looks through a wall, and out again gently.
        this.distance = Math.min(free, this.distance + (free - this.distance) * (1 - Math.exp(-RESPONSE * seconds)));
        return this.distance < NEAREST ? null : at(this.distance);
    }

    private isClear(point: FloorPoint): boolean {
        return this.solids.every((solid) => clearanceFrom(point, solid).distance > CLEARANCE);
    }
}
