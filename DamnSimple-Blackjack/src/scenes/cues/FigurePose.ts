import { headingVector } from "../../casino/floor/FloorGeometry";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import type { CueStance, CueTable } from "./CueStance";
import { distanceToEdge, RoundThing } from "./FirstHit";
import {
    ANKLE,
    Axes,
    axesOf,
    buildFigure,
    FigureHands,
    FigurePart,
    FigureJoints,
    HandPose,
    SHOULDER,
    STANDING_HIPS,
    TORSO,
} from "../figures/Skeleton";
import { between, betweenAll, distance, lift, moved, Point, UP, wayTo } from "../figures/Space";
import { Enliven, WEIGHTLESS } from "../figures/LivingBody";
import { sketchStanding } from "../figures/Walk";

/** A cue, from its tip. */
export interface HeldCue {
    readonly tip: Point;
    /** The unit direction from the butt to the tip. */
    readonly way: Point;
    readonly length: number;
}

export interface FigurePose {
    readonly parts: readonly FigurePart[];
    readonly cue: HeldCue;
    /** The rest under the cue, from its head to the end that is held, or null for a hand on the cloth. */
    readonly rest: { readonly head: Point; readonly end: Point } | null;
    readonly eyes: Point;
}

/** The shot that somebody is getting ready for. */
export interface FigureShot {
    readonly table: CueTable;
    readonly ball: RoundThing;
    /** The unit direction that the cue points in. */
    readonly way: FlatVector;
    readonly stance: CueStance;
    readonly pull: number;
    /** How far from the middle of the ball the tip strikes, in metres. */
    readonly aside: { readonly right: number; readonly up: number };
}

export interface FigureState {
    readonly place: FlatVector;
    readonly heading: number;
    /** From 0 on their feet, over 1 with the cue laid on the table, to 2 down over the cue. */
    readonly lean: number;
    /** From 0 standing still to 1 walking. */
    readonly pace: number;
    /** Null for somebody who only carries their cue. */
    readonly shot: FigureShot | null;
    /** How high the cloth is above the floor. */
    readonly cloth: number;
}

export const CUE_LENGTH = 1.45;
/** How far the tip is from the ball before the cue is pulled back, and how far the longest pull takes it. */
export const REST_GAP = 0.02;
export const LONGEST_PULL = 0.21;

interface Sketch extends FigureJoints {
    readonly tip: Point;
    readonly butt: Point;
}

/** On their feet, with the cue upright in the right hand and its butt just off the floor. */
function sketchCarry({ place, heading, pace }: FigureState): Sketch {
    const { ahead, right } = axesOf(headingVector(heading));
    const butt = moved(lift(place, 0.03 + 0.07 * pace), [right, 0.3], [ahead, 0.2]);
    const tip = moved(butt, [wayTo(butt, moved(butt, [UP, 1], [ahead, 0.1], [right, 0.03])), CUE_LENGTH]);
    return {
        ...sketchStanding(place, heading),
        tip,
        butt,
        rightHand: between(butt, tip, 0.7),
        rightElbow: moved(right, [ahead, -0.6], [UP, -0.8]),
    };
}

/** Places on the line of the cue, by how far behind the ball they are. */
interface CueLine extends Axes {
    readonly at: (behind: number, right?: number, up?: number) => Point;
    /** The same, by how far along the cue they are. It matters once the cue points down steeply. */
    readonly along: (distance: number, right?: number) => Point;
}

function lineOf({ ball, way, stance: { slope }, aside }: FigureShot, cloth: number): CueLine {
    const axes = axesOf(way);
    const start = lift(ball.position, cloth + ball.radius + aside.up);
    const at: CueLine["at"] = (behind, right = 0, up = 0) =>
        moved(
            start,
            [axes.ahead, -behind],
            [axes.right, right + aside.right],
            [UP, up + (behind - ball.radius) * slope],
        );
    const share = 1 / Math.sqrt(1 + slope * slope);
    return { ...axes, at, along: (distance, right) => at(ball.radius + (distance - ball.radius) * share, right) };
}

/** Beside the table, with the cue over the rail and its tip as near to the ball as the arms allow. */
function sketchReady(state: FigureState, shot: FigureShot): Sketch {
    const line = lineOf(shot, state.cloth);
    const { ahead, right, at } = line;
    const { place } = state;
    const { ball, table, way } = shot;
    const behind = (ball.position.x - place.x) * way.x + (ball.position.z - place.z) * way.z;
    const tipAt = Math.max(ball.radius + 0.05, behind - 1.12);
    const rail = distanceToEdge(ball.position, { x: -way.x, z: -way.z }, table.edge.halfLength, table.edge.halfWidth);
    const hips = moved(lift(place, STANDING_HIPS - 0.02), [ahead, -0.06], [right, -0.07]);
    const grip = at(behind - 0.02);
    return {
        hips,
        chest: moved(hips, [UP, TORSO * 0.9], [ahead, TORSO * 0.42]),
        head: moved(hips, [UP, TORSO * 0.9 + 0.17], [ahead, TORSO * 0.42 + 0.12]),
        shoulders: wayTo(ahead, moved(ahead, [right, 1], [ahead, -0.35])),
        leftFoot: moved(lift(place, ANKLE), [ahead, 0.06], [right, -0.17]),
        rightFoot: moved(lift(place, ANKLE), [ahead, -0.14], [right, 0.06]),
        tip: at(tipAt),
        butt: at(tipAt + CUE_LENGTH),
        leftHand: at(Math.max(rail - 0.06, behind - 0.55), 0, -0.035),
        rightHand: grip,
        leftElbow: moved(right, [right, -2], [UP, -0.6]),
        rightElbow: moved(right, [ahead, -0.8], [UP, 0.1]),
    };
}

/** How far behind the ball the hand under the cue lies, and how far it can go to be in reach. */
const BRIDGE = { near: 0.3, far: 0.52, step: 0.02, reach: 0.57, nearerBySlope: 0.12 };

/** Down over the cue. The hips stay near the feet, and everything else goes toward the line of the cue. */
function sketchDown(state: FigureState, shot: FigureShot): Sketch {
    const { ahead, right, along } = lineOf(shot, state.cloth);
    const { stance, ball, table, pull, way } = shot;
    const feet = lift(stance.feet, 0);
    const wantedHips = { ...along(1.06, -0.06), y: 0 };
    const toHips = Math.min(0.18, Math.hypot(wantedHips.x - feet.x, wantedHips.z - feet.z));
    const hips = moved(feet, [wayTo(feet, wantedHips), toHips], [UP, 0.9]);
    const wantedChest = { ...along(0.66, -0.09), y: hips.y };
    const rise = Math.min(TORSO * 0.97, Math.max(0.15, along(0.66).y + 0.1 - hips.y));
    const forward = Math.min(
        Math.sqrt(TORSO ** 2 - rise ** 2),
        Math.hypot(wantedChest.x - hips.x, wantedChest.z - hips.z),
    );
    const chest = moved(hips, [wayTo(hips, wantedChest), forward], [UP, rise]);
    const tipAt = ball.radius + REST_GAP + pull * LONGEST_PULL;
    const shoulders = wayTo({ x: 0, y: 0, z: 0 }, moved(right, [right, -0.2], [ahead, -0.6]));
    const leftShoulder = moved(chest, [shoulders, -SHOULDER]);
    let bridgeAt = BRIDGE.near - BRIDGE.nearerBySlope * Math.min(1, stance.slope);
    while (bridgeAt < BRIDGE.far) {
        const spot = along(bridgeAt);
        if (Math.hypot(spot.x - leftShoulder.x, spot.y - leftShoulder.y, spot.z - leftShoulder.z) < BRIDGE.reach) {
            break;
        }
        bridgeAt += BRIDGE.step;
    }
    const bed = distanceToEdge(ball.position, { x: -way.x, z: -way.z }, table.bed.halfLength, table.bed.halfWidth);
    const under = state.cloth + (bridgeAt > bed ? table.railHeight : 0) + 0.028;
    const bridge = along(bridgeAt, -0.012);
    return {
        hips,
        chest,
        head: moved(chest, [ahead, 0.19], [right, 0.06], [UP, 0.11]),
        shoulders,
        leftFoot: moved(feet, [UP, ANKLE], [ahead, 0.1], [right, -0.17]),
        rightFoot: moved(feet, [UP, ANKLE], [ahead, -0.17], [right, 0.05]),
        tip: along(tipAt),
        butt: along(tipAt + CUE_LENGTH),
        leftHand: { ...bridge, y: Math.max(under, bridge.y - 0.036) },
        rightHand: along(1.02 + pull * LONGEST_PULL),
        leftElbow: moved(right, [right, -2], [UP, 0.35]),
        rightElbow: moved(UP, [right, 0.35]),
    };
}

/** On their feet beside a long cue that lies on a rest. */
function sketchWithRest(state: FigureState, shot: FigureShot): Sketch {
    const { ahead, right, at } = lineOf(shot, state.cloth);
    const { stance, ball, pull, way } = shot;
    const feet = moved(lift(stance.feet, 0), [right, -0.16]);
    const behind = (ball.position.x - stance.feet.x) * way.x + (ball.position.z - stance.feet.z) * way.z;
    const hips = moved(feet, [UP, 0.92], [ahead, -0.04]);
    const chest = moved(hips, [ahead, TORSO * 0.62], [UP, TORSO * 0.784]);
    const tipAt = ball.radius + REST_GAP + pull * LONGEST_PULL;
    return {
        hips,
        chest,
        head: moved(chest, [ahead, 0.15], [right, 0.08], [UP, 0.14]),
        shoulders: wayTo({ x: 0, y: 0, z: 0 }, moved(right, [ahead, -0.5])),
        leftFoot: moved(feet, [UP, ANKLE], [ahead, 0.1], [right, -0.1]),
        rightFoot: moved(feet, [UP, ANKLE], [ahead, -0.16], [right, 0.08]),
        tip: at(tipAt),
        butt: at(behind + 0.2 + pull * LONGEST_PULL),
        leftHand: restOf(state, shot).end,
        rightHand: at(behind - 0.02 + pull * LONGEST_PULL),
        leftElbow: moved(right, [right, -2], [UP, -0.4]),
        rightElbow: moved(UP, [right, 0.9]),
    };
}

/** The rest lies on the cloth, and its end comes up over the rail. */
function restOf({ cloth }: FigureState, { ball, stance, way, table }: FigureShot): { head: Point; end: Point } {
    const { right } = axesOf(way);
    const behind = (ball.position.x - stance.feet.x) * way.x + (ball.position.z - stance.feet.z) * way.z;
    const spot = (distance: number, y: number): Point => ({
        x: ball.position.x - way.x * distance,
        y,
        z: ball.position.z - way.z * distance,
    });
    return {
        head: spot(0.3, cloth + 0.014),
        end: moved(spot(behind - 0.42, cloth + table.railHeight + 0.03), [right, -0.12]),
    };
}

function sketch(state: FigureState): Sketch {
    const { lean, shot } = state;
    const carry = sketchCarry(state);
    if (shot === null || lean <= 0) {
        return carry;
    }
    const ready = sketchReady(state, shot);
    if (lean <= 1) {
        return betweenAll(carry, ready, lean);
    }
    const down = shot.stance.needsRest ? sketchWithRest(state, shot) : sketchDown(state, shot);
    return betweenAll(ready, down, Math.min(1, lean - 1));
}

/** From here on, the left hand lies on the table instead of hanging down. */
const HAND_DOWN = 0.7;

/** Where every part of a figure goes. The cue is where it has to be for the shot, whatever the body does. */
export function poseFigure(state: FigureState, enliven: Enliven = WEIGHTLESS): FigurePose {
    const drawn = sketch(state);
    const { tip, butt } = drawn;
    const cueWay = wayTo(butt, tip);
    const hands: FigureHands = { left: leftHandOf(state), right: { kind: "grip", along: cueWay } };
    const { place } = state;
    const body = enliven({ place, heading: state.heading, sketch: drawn, hands, isSeated: false });
    const { parts, eyes } = buildFigure(body.sketch, body.heading, hands);
    const { shot, lean } = state;
    return {
        parts,
        cue: { tip, way: cueWay, length: distance(tip, butt) },
        rest: shot !== null && shot.stance.needsRest && lean > 1.3 ? restOf(state, shot) : null,
        eyes,
    };
}

function leftHandOf({ shot, lean }: FigureState): HandPose {
    if (shot === null || lean <= HAND_DOWN) {
        return { kind: "open" };
    }
    const isOnRest = shot.stance.needsRest && lean > 1 + HAND_DOWN;
    return isOnRest ? { kind: "grip", along: axesOf(shot.way).ahead } : { kind: "flat", way: shot.way };
}
