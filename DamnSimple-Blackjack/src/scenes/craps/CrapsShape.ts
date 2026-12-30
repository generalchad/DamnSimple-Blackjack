import { SCENE_UNITS_PER_METRE } from "../../casino/floor/StationPlacement";

/** How large a Craps table is, in metres. Its ends are round, and a padded wall with a rail on top goes all the way. */
export const CRAPS_SHAPE = {
    /** From the middle to where each end starts to curve. */
    reach: 1,
    /** From there, or from the line down the middle, to the outside of the rail. */
    outer: 0.8,
    /** The same to the inside of the wall, where the felt ends. */
    inner: 0.655,
    felt: 0.75,
    rail: 1,
};

/** The inside of the wall, in scene units on the felt. */
const REACH = CRAPS_SHAPE.reach * SCENE_UNITS_PER_METRE;
const INNER = CRAPS_SHAPE.inner * SCENE_UNITS_PER_METRE;

/** How far a place on the felt is from the wall, in scene units. Below zero it is in the wall or behind it. */
export function roomToWall({ x, z }: { readonly x: number; readonly z: number }): number {
    return INNER - Math.hypot(Math.max(0, Math.abs(x) - REACH), z);
}

/** How far along the table the wall at its left end is, on a line that is this far from the middle. */
export function wallAtEnd(z: number): number {
    return REACH + Math.sqrt(Math.max(0, INNER * INNER - z * z));
}
