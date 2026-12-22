import { FloorStation } from "./FloorLayout";

/**
 * How many scene units one metre of the floor plan is drawn as. Tables are built in scene units,
 * 14 of them across, so the room is drawn to their size and no table has to shrink to fit it.
 */
export const SCENE_UNITS_PER_METRE = 5.2;

/** How high a table's playing surface stands, in metres. */
export const TABLE_TOP_HEIGHT = 0.85;

/** Where a station's root node goes, in scene units, with the floor at height 0. */
export interface StationPlacement {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly rotationY: number;
}

/** Stands a table on the floor plan. A table's own -Z is the dealer's side, so a player there looks along -Z. */
export function placeTable({ centre, heading }: FloorStation): StationPlacement {
    return {
        x: centre.x * SCENE_UNITS_PER_METRE,
        y: TABLE_TOP_HEIGHT * SCENE_UNITS_PER_METRE,
        z: centre.z * SCENE_UNITS_PER_METRE,
        rotationY: heading + Math.PI,
    };
}
