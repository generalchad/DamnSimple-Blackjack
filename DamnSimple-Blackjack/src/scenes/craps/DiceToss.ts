import type { DieFace } from "../../core/dice/Dice";
import { DiePose, DieThrow, planDieThrow, TableSpot } from "../../core/dice/DiceMotion";
import type { Toss } from "../../core/dice/Toss";
import { FARTHEST_TOSS_DIRECTION } from "../../core/dice/Toss";
import type { RandomInt } from "../../core/RandomInt";
import { DICE_WALL, LANE } from "./CrapsLayout";

/** How two dice fly down the lane, for any hand and any numbers. Lengths are in scene units on the felt. */

export const DIE_SIZE = 0.46;
/** A die never reaches further from its middle than this, however it is turned. */
export const DIE_REACH = (DIE_SIZE * Math.sqrt(3)) / 2;
/** Each die keeps to its own side of the pair, so that they can never touch. */
const HALF_GAP = DIE_REACH + 0.02;

const LANE_LEFT = LANE.x + LANE.width / 2;
const LANE_RIGHT = LANE.x - LANE.width / 2;
const LANE_FAR = LANE.z - LANE.depth / 2;
const LANE_NEAR = LANE.z + LANE.depth / 2;
/** Where the middle of a die turns back from the wall. */
const WALL_Z = LANE_FAR + DICE_WALL.thickness + DIE_REACH;
/** The farthest the pair's middle can be from the middle of the lane, with both dice inside. */
const SIDE_ROOM = LANE.width / 2 - HALF_GAP - DIE_REACH;

/** Where a hand that shakes the dice can take them. In front of it there is always room to throw. */
const HAND_AREA = {
    left: LANE_LEFT - HALF_GAP - DIE_REACH,
    right: LANE_RIGHT + HALF_GAP + DIE_REACH,
    far: 0,
    near: LANE_NEAR - DIE_REACH,
};
/** How far the lowest point of a die in the hand is above the felt. */
export const HAND_HEIGHT = 0.8;
/** How far a die turns in the hand for each unit that the hand moves, in radians. */
const RATTLE = 2.6;

/** Where the dice lie before anybody has thrown them. */
export const DICE_HOME: TableSpot = { x: LANE.x, z: 1.25 };

/** Where throws of each strength come to rest, softest first, and whether they hit the wall on the way. */
const RESTS = [
    { z: -0.55, hitsWall: false },
    { z: -1.05, hitsWall: false },
    { z: -1.2, hitsWall: true },
    { z: -0.6, hitsWall: true },
    { z: 0, hitsWall: true },
];
/** How far a resting die can be from there, either way. */
const REST_SPREAD = 0.22;

const SOFTEST_SECONDS = 1;
const SECONDS_PER_STRENGTH = 0.14;

export interface DiceToss {
    readonly dice: readonly DieThrow[];
    readonly seconds: number;
}

function clamp(value: number, least: number, most: number): number {
    return Math.min(most, Math.max(least, value));
}

/** Keeps the hand over the lane, so that the dice never go among the chips. */
export function keepHandOverLane({ x, z }: TableSpot): TableSpot {
    return {
        x: clamp(x, HAND_AREA.right, HAND_AREA.left),
        z: clamp(z, HAND_AREA.far, HAND_AREA.near),
    };
}

/** The side of the pair that a die keeps to: the first one is on the player's left. */
function sideOf(index: number): 1 | -1 {
    return index === 0 ? 1 : -1;
}

/** Where the dice lie side by side, the first on the player's left. */
export function dicePlaces({ x, z }: TableSpot): readonly TableSpot[] {
    return [0, 1].map((index) => ({ x: x + sideOf(index) * HALF_GAP, z }));
}

/**
 * The dice in a hand that has moved them this far in all. They turn as the hand moves, so shaking rattles them.
 * @param shaken The length of the hand's whole way, which only grows.
 */
export function heldDice(hand: TableSpot, shaken: number): readonly DiePose[] {
    return dicePlaces(keepHandOverLane(hand)).map(({ x, z }, index) => {
        const turn = (shaken * RATTLE) / 2;
        const tilt = sideOf(index) * 0.6;
        const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
        const length = Math.hypot(1, tilt, 0.4);
        return {
            position: { x, y: HAND_HEIGHT + DIE_REACH, z },
            rotation: { x: (sin * 1) / length, y: (sin * tilt) / length, z: (sin * 0.4) / length, w: cos },
        };
    });
}

/**
 * Plans how the dice fly from the hand to where they rest. The numbers are there already, and the toss cannot
 * change them. The same random numbers always give the same flight.
 */
export function planToss(
    faces: readonly [DieFace, DieFace],
    { direction, strength }: Toss,
    hand: TableSpot,
    randomInt: RandomInt,
): DiceToss {
    /** A random number from -1 to 1. */
    const either = (): number => randomInt(201) / 100 - 1;
    const { z: restZ, hitsWall } = RESTS[strength - 1];
    // A throw to the player's right goes toward -X.
    const aimed = (-direction / FARTHEST_TOSS_DIRECTION) * SIDE_ROOM * 0.9 + either() * SIDE_ROOM * 0.1;
    const roomApart = SIDE_ROOM - Math.abs(aimed);
    const from = dicePlaces(keepHandOverLane(hand));
    const dice = faces.map((face, index) => {
        const apart = HALF_GAP + (roomApart * randomInt(101)) / 100;
        const rest = {
            x: LANE.x + aimed + sideOf(index) * apart,
            z: restZ + either() * REST_SPREAD,
        };
        const plan = planDieThrow(
            {
                face,
                from: from[index],
                rest,
                size: DIE_SIZE,
                dropHeight: HAND_HEIGHT,
                ...(hitsWall && { wallZ: WALL_Z }),
            },
            randomInt,
        );
        return { ...plan, turns: plan.turns + strength * 0.4 };
    });
    return { dice, seconds: SOFTEST_SECONDS + strength * SECONDS_PER_STRENGTH };
}
