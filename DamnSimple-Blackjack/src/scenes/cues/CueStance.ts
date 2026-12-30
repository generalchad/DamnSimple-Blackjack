import type { FlatVector } from "../../casino/motion/FlatSurface";
import { distanceToEdge, RoundThing } from "./FirstHit";
import { awayFrom, NEAREST_FEET, standNear, TableEdge } from "./TableWalk";

/** What somebody with a cue has to know of a table. All of it is in metres, from the middle of the cloth. */
export interface CueTable {
    /** The outside of the table. */
    readonly edge: TableEdge;
    /** Half the length and the width of the cloth between the cushions. */
    readonly bed: TableEdge;
    /** How high the cushions and the rails stand above the cloth. */
    readonly railHeight: number;
}

/**
 * What carries a player who is down: both feet on the floor, or one of them and a thigh on the rail, which the rules
 * allow. What is too far away even for that takes a rest under the cue, and the player stays on their feet.
 */
export type CueSupport = "floor" | "rail" | "rest";

/** Where a player's feet go for a shot, and how the cue lies. */
export interface CueStance {
    /** Beside the line of the cue, which would otherwise go through the player. */
    readonly feet: FlatVector;
    /** Where the player stands up again. The cue points at the ball from there. */
    readonly place: FlatVector;
    readonly support: CueSupport;
    /** How far the cue rises for each metre behind the ball. */
    readonly slope: number;
}

/** How far behind the ball a player likes to stand, and the most that their arms allow. */
const LIKED_DISTANCE = 1.15;
const NEAREST_DISTANCE = 0.8;
const FARTHEST_REACH = { floor: 1.5, rail: 1.78 };
/** How far beside the line of the cue the feet may be, for a player who leans in from the side. */
const FARTHEST_ASIDE = { floor: 0.5, rail: 0.62 };
/** The feet are at least this far beside the line of the cue. */
const BESIDE_CUE = 0.27;
/** The cue is this far clear of what it passes over. */
const CLEARANCE = 0.016;
const FLATTEST = 0.06;
const STEEPEST = 0.3;
/** Nothing nearer to the ball than this can lift the cue any more. */
const NEAREST_LIFT = 0.03;
/** How many times the search for the edge of the table halves the way that is left. */
const HALVINGS = 24;

export function minus(a: FlatVector, b: FlatVector): FlatVector {
    return { x: a.x - b.x, z: a.z - b.z };
}

/** The unit direction of a vector, or straight ahead for one without a length. */
export function unitOf({ x, z }: FlatVector): FlatVector {
    const size = Math.hypot(x, z);
    return size < 1e-9 ? { x: 0, z: 1 } : { x: x / size, z: z / size };
}

/** A place behind the ball, on the line of the cue. */
export function behindBall(ball: FlatVector, way: FlatVector, distance: number): FlatVector {
    return { x: ball.x - way.x * distance, z: ball.z - way.z * distance };
}

/** How far behind the ball the line of the cue first gets to where somebody can stand. */
function distanceToStanding({ edge }: CueTable, ball: FlatVector, way: FlatVector): number {
    let near = 0;
    let far = 2 * (edge.halfLength + edge.halfWidth) + 1;
    for (let step = 0; step < HALVINGS; step++) {
        const middle = (near + far) / 2;
        if (awayFrom(edge, behindBall(ball, way, middle)).gap < NEAREST_FEET) {
            near = middle;
        } else {
            far = middle;
        }
    }
    return far;
}

/** How steeply the cue has to lie to pass over the rail, and over any ball behind the one it hits. */
function slopeFor(
    { edge, bed, railHeight }: CueTable,
    { position, radius }: RoundThing,
    way: FlatVector,
    others: readonly (RoundThing | null)[],
): number {
    const back = { x: -way.x, z: -way.z };
    const lift = (height: number, distance: number): number =>
        (height + CLEARANCE - radius) / Math.max(NEAREST_LIFT, distance - radius);
    const rails = [bed, edge].map(({ halfLength, halfWidth }) =>
        lift(railHeight, distanceToEdge(position, back, halfLength, halfWidth)),
    );
    const balls = others.flatMap((other) => {
        if (other === null) {
            return [];
        }
        const off = minus(other.position, position);
        const behind = off.x * back.x + off.z * back.z;
        const aside = Math.abs(off.x * back.z - off.z * back.x);
        return behind > 0 && aside < other.radius + CLEARANCE ? [lift(other.radius * 2, behind)] : [];
    });
    return Math.min(STEEPEST, Math.max(FLATTEST, ...rails, ...balls));
}

/** A place for the feet, and where it is from the ball: behind it, and to the right of the line of the cue. */
interface Footing {
    readonly feet: FlatVector;
    readonly behind: number;
    readonly aside: number;
}

export function footingOf({ x, z }: FlatVector, ball: FlatVector, way: FlatVector): Footing {
    const off = minus({ x, z }, ball);
    return { feet: { x, z }, behind: -(off.x * way.x + off.z * way.z), aside: off.x * way.z - off.z * way.x };
}

/**
 * Moves the feet off the line of the cue. A right hand holds it, so they go to the left, unless the table is there.
 */
function besideCue({ edge }: CueTable, { position }: RoundThing, way: FlatVector, place: FlatVector): Footing {
    const { aside } = footingOf(place, position, way);
    const [left, right] = [-1, 1].map((side) => {
        const move = side * Math.max(BESIDE_CUE, side * aside) - aside;
        const wanted = { x: place.x + way.z * move, z: place.z - way.x * move };
        return footingOf(standNear(edge, wanted), position, way);
    });
    return left.aside < -0.75 * BESIDE_CUE || -left.aside > right.aside ? left : right;
}

function isInReach({ behind, aside }: Footing, support: "floor" | "rail"): boolean {
    return (
        behind >= NEAREST_DISTANCE && behind <= FARTHEST_REACH[support] && Math.abs(aside) <= FARTHEST_ASIDE[support]
    );
}

/**
 * How a player stands to hit a ball one way.
 * @param way A unit direction.
 * @param others The other balls, which the cue has to pass over if they lie behind.
 * @param steepness How much the player wants the cue to rise for each metre. It never lies flatter than it has to.
 */
export function stanceFor(
    table: CueTable,
    ball: RoundThing,
    way: FlatVector,
    others: readonly (RoundThing | null)[],
    steepness = 0,
): CueStance {
    const { position } = ball;
    const standing = distanceToStanding(table, position, way);
    const place = standNear(table.edge, behindBall(position, way, Math.max(LIKED_DISTANCE, standing)));
    const slope = Math.max(steepness, slopeFor(table, ball, way, others));
    const behind = besideCue(table, ball, way, place);
    if (standing <= FARTHEST_REACH.floor) {
        return { feet: behind.feet, place, support: "floor", slope };
    }
    const beside = besideCue(table, ball, way, standNear(table.edge, behindBall(position, way, LIKED_DISTANCE)));
    for (const support of ["floor", "rail"] as const) {
        if (isInReach(beside, support)) {
            return { feet: beside.feet, place, support, slope };
        }
        if (isInReach(behind, support)) {
            return { feet: behind.feet, place, support, slope };
        }
    }
    return { feet: behind.feet, place, support: "rest", slope };
}
