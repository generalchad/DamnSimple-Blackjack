import type { DieFace } from "../../core/dice/Dice";
import {
    DiePose,
    DieThrow,
    planDieThrow,
    Rotation,
    sampleDieThrow,
    TableSpot,
    thenTurn,
    Vector,
} from "../../core/dice/DiceMotion";
import type { Toss } from "../../core/dice/Toss";
import { FARTHEST_TOSS_DIRECTION } from "../../core/dice/Toss";
import type { RandomInt } from "../../core/RandomInt";
import { wallAtEnd } from "./CrapsShape";

/**
 * How two dice fly from a hand to the left end of the table, for any hand and any numbers. Lengths are in scene units
 * on the felt.
 */

export const DIE_SIZE = 0.22;
/** A die never reaches further from its middle than this, however it is turned. */
export const DIE_REACH = (DIE_SIZE * Math.sqrt(3)) / 2;
/** Each die keeps to its own side of the pair, so that they can never touch. */
const HALF_GAP = DIE_REACH + 0.005;
/** The farthest that the middle of a die comes to rest from the line down the middle of the table. */
const SIDE_ROOM = 1.85;
/** How far a die turns in the hand for each unit that the hand moves, in radians. */
const RATTLE = 2.6;

/** How far along the table throws of each strength come to rest, softest first, and whether they hit the wall. */
const RESTS = [
    { x: 5.1, hitsWall: false },
    { x: 6.3, hitsWall: false },
    { x: 7.3, hitsWall: true },
    { x: 6.5, hitsWall: true },
    { x: 5.6, hitsWall: true },
];
/** How far a resting die can be from there, either way. */
const REST_SPREAD = 0.3;
/** The dice fly over the bets, and touch the felt first about here. */
const FIRST_TOUCH = 4.7;

const SOFTEST_SECONDS = 1.1;
const SECONDS_PER_STRENGTH = 0.14;

/** A throw is planned as if it went straight away from the player, and then turned to go to their left. */
const TO_THE_LEFT: Rotation = { x: 0, y: -Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };

export interface DiceToss {
    /** In the plan's own frame. See `sampleToss`. */
    readonly dice: readonly DieThrow[];
    readonly seconds: number;
}

/** The side of the pair that a die keeps to. */
function sideOf(index: number): 1 | -1 {
    return index === 0 ? 1 : -1;
}

/** Where the dice lie side by side, the first on the player's left. */
export function dicePlaces({ x, z }: TableSpot): readonly TableSpot[] {
    return [0, 1].map((index) => ({ x: x + sideOf(index) * HALF_GAP, z }));
}

function offMiddle({ x, y, z }: Vector, way: Vector, distance: number): Vector {
    return { x: x + way.x * distance, y: y + way.y * distance, z: z + way.z * distance };
}

/**
 * The dice in a hand that has moved this far in all. They turn as the hand moves, so shaking rattles them.
 * @param middle The point between them.
 * @param shaken The length of the hand's whole way, which only grows.
 * @param way The unit direction from there to the first die, across the palm.
 */
export function heldDice(middle: Vector, shaken: number, way: Vector): readonly DiePose[] {
    return [0, 1].map((index) => {
        const turn = (shaken * RATTLE) / 2;
        const tilt = sideOf(index) * 0.6;
        const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
        const length = Math.hypot(1, tilt, 0.4);
        return {
            position: offMiddle(middle, way, sideOf(index) * HALF_GAP),
            rotation: { x: sin / length, y: (sin * tilt) / length, z: (sin * 0.4) / length, w: cos },
        };
    });
}

/**
 * Plans how the dice fly from the hand to where they rest. The numbers are there already, and the toss cannot
 * change them. The same random numbers always give the same flight.
 * @param hand The point between the dice when it lets go.
 */
export function planToss(
    faces: readonly [DieFace, DieFace],
    { direction, strength }: Toss,
    hand: Vector,
    randomInt: RandomInt,
): DiceToss {
    /** A random number from -1 to 1. */
    const either = (): number => randomInt(201) / 100 - 1;
    const { x: restX, hitsWall } = RESTS[strength - 1];
    const sideRoom = SIDE_ROOM - HALF_GAP;
    // To the right of somebody who looks down the table is away from the player.
    const aimed = (-direction / FARTHEST_TOSS_DIRECTION) * sideRoom * 0.9 + either() * sideRoom * 0.1;
    const roomApart = sideRoom - Math.abs(aimed);
    const dice = faces.map((face, index) => {
        const from = { x: hand.x, z: hand.z + sideOf(index) * HALF_GAP };
        const apart = HALF_GAP + (Math.min(1, roomApart) * randomInt(101)) / 100;
        const rest = { x: restX + either() * REST_SPREAD, z: aimed + sideOf(index) * apart };
        const wall = hitsWall ? turningPoint(from, rest) : null;
        const way = wall === null ? rest.x - from.x : 2 * wall - rest.x - from.x;
        const plan = planDieThrow(
            {
                face,
                from: { x: from.z, z: -from.x },
                rest: { x: rest.z, z: -rest.x },
                size: DIE_SIZE,
                dropHeight: Math.max(0, hand.y - DIE_REACH),
                firstTouch: Math.min(0.85, Math.max(0.2, (FIRST_TOUCH - from.x) / way)),
                ...(wall !== null && { wallZ: -wall }),
            },
            randomInt,
        );
        return { ...plan, turns: plan.turns + strength * 0.4 };
    });
    return { dice, seconds: SOFTEST_SECONDS + strength * SECONDS_PER_STRENGTH };
}

/**
 * How far along the table the middle of a die turns back. The end of the table is round, so that depends on how far
 * the die is from the middle when it gets there, which depends on the way it has gone.
 */
function turningPoint(from: TableSpot, rest: TableSpot): number {
    let wall = wallAtEnd(rest.z) - DIE_REACH;
    for (let round = 0; round < 3; round++) {
        const share = (wall - from.x) / (2 * wall - rest.x - from.x);
        const there = from.z + (rest.z - from.z) * share;
        wall = wallAtEnd(Math.max(Math.abs(there), Math.abs(rest.z)) + DIE_REACH) - DIE_REACH;
    }
    return wall;
}

/** Where the dice are after a share of the throw's time, from 0 to 1. */
export function sampleToss({ dice }: DiceToss, share: number): readonly DiePose[] {
    return dice.map((die) => {
        const { position, rotation } = sampleDieThrow(die, share);
        return {
            position: { x: -position.z, y: position.y, z: position.x },
            rotation: thenTurn(rotation, TO_THE_LEFT),
        };
    });
}
