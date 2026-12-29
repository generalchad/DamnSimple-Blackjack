import type { PoolTable } from "../../games/pool/rules/PoolTable";
import type { CueTable } from "../cues/CueStance";

/** From the edge of the bed to the outside of the table, in metres. */
export const RAIL_WIDTH = 0.16;
/** How far the rails stand above the cloth. */
export const RAIL_HEIGHT = 0.045;

/** The table as somebody with a cue walks round it. */
export function cueTableOf({ length, width }: PoolTable): CueTable {
    const [halfLength, halfWidth] = [length / 2, width / 2];
    return {
        edge: { halfLength: halfLength + RAIL_WIDTH, halfWidth: halfWidth + RAIL_WIDTH },
        bed: { halfLength, halfWidth },
        railHeight: RAIL_HEIGHT,
    };
}
