import { SCENE_UNITS_PER_METRE } from "../../casino/floor/StationPlacement";
import { headingVector } from "../../casino/floor/FloorGeometry";
import type { TableSpot, Vector } from "../../core/dice/DiceMotion";
import { axesOf } from "../figures/Skeleton";
import { lift, moved, Point, UP } from "../figures/Space";
import type { SeatPlace } from "../seats/SeatHands";
import { CRAPS_SHAPE } from "./CrapsShape";

/**
 * Where players stand round a Craps table, on its plan in metres: +X is to the left of the first one, and -Z away from
 * them. The dice always go to the left end, so that end stays free.
 */

/** Where somebody stands and what they reach from there. */
export interface CrapsPlace extends SeatPlace {
    /** Where the dice wait for them, in scene units on the felt. */
    readonly diceHome: TableSpot;
    /** The point between the dice when the hand takes them, and where it usually shakes and lets go. */
    readonly grasp: Point;
    readonly hold: Point;
}

/** How far the hips of a player are outside the rail. */
const GAP = 0.13;
/** Along the straight side, the first place in the middle of the bets, and then round the right end. */
const PLACES: readonly { readonly along: number; readonly turn: number }[] = [
    { along: -0.27, turn: 0 },
    { along: 0.31, turn: 0 },
    { along: -0.85, turn: 0 },
    { along: -CRAPS_SHAPE.reach, turn: -0.5 },
    { along: -CRAPS_SHAPE.reach, turn: -1.1 },
    { along: -CRAPS_SHAPE.reach, turn: -1.7 },
    { along: 0.88, turn: 0 },
];
const DICE_HOME = { ahead: 0.51, right: 0.1 };
const HOLD = { ahead: 0.44, left: 0.39, up: 0.42 };
/** Hands stay this far from the end that the dice fly to. */
const FARTHEST_HOLD = 0.72;
/** How high the point between two dice is that lie on the felt. */
const DICE_UP = 0.022;

/** The way that everybody throws. */
export const TOSS_WAY: Point = { x: 1, y: 0, z: 0 };
export const TOSS_HEADING = Math.PI / 2;

export const CRAPS_PLACES: readonly CrapsPlace[] = PLACES.map(({ along, turn }) => {
    const out = CRAPS_SHAPE.outer + GAP;
    const place = { x: along + Math.sin(turn) * out, z: Math.cos(turn) * out };
    const heading = turn + Math.PI;
    const { ahead, right } = axesOf(headingVector(heading));
    const grasp = moved(lift(place, CRAPS_SHAPE.felt + DICE_UP), [ahead, DICE_HOME.ahead], [right, DICE_HOME.right]);
    const hold = moved(lift(place, CRAPS_SHAPE.felt + HOLD.up), [ahead, HOLD.ahead], [TOSS_WAY, HOLD.left]);
    return {
        place,
        heading,
        felt: CRAPS_SHAPE.felt,
        diceHome: { x: grasp.x * SCENE_UNITS_PER_METRE, z: grasp.z * SCENE_UNITS_PER_METRE },
        grasp,
        hold: { ...hold, x: Math.min(hold.x, FARTHEST_HOLD) },
    };
});

/** The place of a seat at an online table. */
export function placeOf(seatIndex: number): number {
    return seatIndex % CRAPS_PLACES.length;
}

/** From metres above the floor to scene units above the felt. */
export function onFelt({ x, y, z }: Point): Vector {
    return {
        x: x * SCENE_UNITS_PER_METRE,
        y: (y - CRAPS_SHAPE.felt) * SCENE_UNITS_PER_METRE,
        z: z * SCENE_UNITS_PER_METRE,
    };
}

/** From scene units on the felt to metres above the floor. */
export function inRoom({ x, z }: TableSpot): Point {
    return moved(lift({ x: x / SCENE_UNITS_PER_METRE, z: z / SCENE_UNITS_PER_METRE }, 0), [UP, CRAPS_SHAPE.felt]);
}
