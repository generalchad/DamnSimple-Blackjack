import { turnBetween } from "../../casino/floor/FloorGeometry";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import type { BoardSpot } from "../../games/darts/rules/DartBoard";

/** Everything about a darts player that the others can see. Places are in metres on the plan of `DartPlan`. */
export interface DartBody {
    /** Whether they stand at the line, ready to throw. */
    readonly isAtLine: boolean;
    readonly place: FlatVector;
    /** The way they look, in radians. */
    readonly heading: number;
    /** Where on the board they aim. */
    readonly aim: BoardSpot;
    /** How far the hand with the dart is drawn back, from 0 to 1. */
    readonly draw: number;
}

const STEPS_PER_METRE = 1000;
const STEPS_PER_RADIAN = 10_000;
const STEPS_PER_DRAW = 100;
const FARTHEST_METRES = 10;
const FARTHEST_AIM = 600;
const LENGTH = 7;

/** A body as whole numbers, to send to the others. */
export function writeDartBody({ isAtLine, place, heading, aim, draw }: DartBody): readonly number[] {
    const whole = (value: number, steps: number): number => Math.round(value * steps) + 0;
    return [
        isAtLine ? 1 : 0,
        whole(place.x, STEPS_PER_METRE),
        whole(place.z, STEPS_PER_METRE),
        whole(turnBetween(0, heading), STEPS_PER_RADIAN),
        whole(aim.right, 1),
        whole(aim.up, 1),
        whole(draw, STEPS_PER_DRAW),
    ];
}

/** Reads what somebody else sent, or returns null for what cannot be a body. */
export function readDartBody(numbers: readonly number[]): DartBody | null {
    if (numbers.length !== LENGTH) {
        return null;
    }
    const [atLine, x, z, heading, right, up, draw] = numbers;
    const place = { x: x / STEPS_PER_METRE, z: z / STEPS_PER_METRE };
    const isSound =
        (atLine === 0 || atLine === 1) &&
        Math.hypot(place.x, place.z) <= FARTHEST_METRES &&
        Math.max(Math.abs(right), Math.abs(up)) <= FARTHEST_AIM &&
        draw >= 0 &&
        draw <= STEPS_PER_DRAW;
    return isSound
        ? {
              isAtLine: atLine === 1,
              place,
              heading: heading / STEPS_PER_RADIAN,
              aim: { right, up },
              draw: draw / STEPS_PER_DRAW,
          }
        : null;
}

/** A body on its way from one to another. */
export function blendDartBodies(from: DartBody, to: DartBody, share: number): DartBody {
    const mix = (a: number, b: number): number => a + (b - a) * share;
    return {
        isAtLine: share < 0.5 ? from.isAtLine : to.isAtLine,
        place: { x: mix(from.place.x, to.place.x), z: mix(from.place.z, to.place.z) },
        heading: from.heading + turnBetween(from.heading, to.heading) * share,
        aim: { right: mix(from.aim.right, to.aim.right), up: mix(from.aim.up, to.aim.up) },
        draw: mix(from.draw, to.draw),
    };
}
