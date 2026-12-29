import type { FlatVector } from "../../casino/motion/FlatSurface";
import { BallPlaces, CueStroke, startShot } from "../../games/pool/rules/PoolShot";
import type { PoolTable } from "../../games/pool/rules/PoolTable";

/** A place on the way of a ball, with the height of its lowest point above the cloth. All of it is in metres. */
export interface HopPoint extends FlatVector {
    readonly height: number;
}

export interface HopPath {
    /** Evenly spread along the way. */
    readonly points: readonly HopPoint[];
    /** What the cue ball meets first, and the unit direction in which that ball leaves. Null if it meets none. */
    readonly hit: { readonly ball: number; readonly place: FlatVector; readonly push: FlatVector } | null;
}

/** The way is worked out for this long, in seconds. */
const LONGEST = 1.5;
const SPACING = 0.03;

/** Follows the cue ball of a shot in the simulator until it meets another ball or a cushion, or is gone. */
export function traceHop(table: PoolTable, places: BallPlaces, stroke: CueStroke): HopPath {
    const { motion, balls } = startShot(table, places, stroke);
    const cue = balls.indexOf(0);
    const start = places[0]!;
    const points: HopPoint[] = [];
    let last: HopPoint = { ...start, height: 0 };
    let place = last;
    while (motion.seconds < LONGEST && !motion.isAtRest) {
        const events = motion.step();
        const hit = events.find((event) => event.kind === "pieces" && (event.first === cue || event.second === cue));
        const piece = motion.pieces[cue];
        if (hit?.kind === "pieces") {
            const index = hit.first === cue ? hit.second : hit.first;
            const { x, z } = motion.pieces[index]?.velocity ?? { x: 0, z: 0 };
            const speed = Math.hypot(x, z);
            const push = speed > 0 ? { x: x / speed, z: z / speed } : { x: 0, z: 1 };
            return { points, hit: { ball: balls[index], place, push } };
        }
        if (piece === null || events.some((event) => event.kind === "wall" && event.piece === cue)) {
            break;
        }
        place = { ...piece.position, height: piece.lift?.height ?? 0 };
        if (Math.hypot(place.x - last.x, place.z - last.z, place.height - last.height) >= SPACING) {
            points.push(place);
            last = place;
        }
    }
    return { points, hit: null };
}
