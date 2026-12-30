import { headingVector } from "../../casino/floor/FloorGeometry";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import { CueStance, CueTable, footingOf } from "./CueStance";
import { distanceToEdge, RoundThing } from "./FirstHit";
import { awayFrom, standNear } from "./TableWalk";
import {
    ANKLE,
    Axes,
    axesOf,
    buildFigure,
    FigureBuild,
    FigureHands,
    Figure,
    FigureJoints,
    FigureSketch,
    HandPose,
    SHOULDER,
    STANDING_HIPS,
    TORSO,
} from "../figures/Skeleton";
import { between, betweenAll, distance, dot, lift, moved, Point, UP, wayTo } from "../figures/Space";
import { Enliven, WEIGHTLESS } from "../figures/LivingBody";
import { sketchStanding } from "../figures/Walk";

/** A cue, from its tip. */
export interface HeldCue {
    readonly tip: Point;
    /** The unit direction from the butt to the tip. */
    readonly way: Point;
    readonly length: number;
}

export interface FigurePose extends Figure {
    readonly cue: HeldCue;
    /** The rest under the cue, from its head to the end that is held, or null for a hand on the cloth. */
    readonly rest: { readonly head: Point; readonly end: Point } | null;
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
    readonly build: FigureBuild;
}

export const CUE_LENGTH = 1.45;
/** How far the tip is from the ball before the cue is pulled back, and how far the longest pull takes it. */
export const REST_GAP = 0.02;
export const LONGEST_PULL = 0.21;

interface Sketch extends FigureJoints {
    readonly tip: Point;
    readonly butt: Point;
}

/** Down over the cue, perhaps with a leg on the rail, whose knee points where it has to. */
type DownSketch = Sketch & Pick<FigureSketch, "leftKnee" | "rightKnee">;

/** Half as wide as somebody is at the hips, and from the middle of their body to its front. */
function breadthOf({ build: { girth } }: FigureState): { readonly aside: number; readonly front: number } {
    return { aside: 0.17 + girth, front: 0.125 + 1.6 * girth };
}

/** A cue is this far clear of the body that it passes. */
const FREE = 0.035;

/** The side of the cue that the body is on: -1 for its left, where a right hand holds it, or 1 for its right. */
function sideOf({ ball, stance, way }: FigureShot): 1 | -1 {
    return footingOf(stance.feet, ball.position, way).aside < 0 ? -1 : 1;
}

/** Somebody's place on the floor, moved off the line of the cue if it would go through them there. */
function clearOfCue(state: FigureState, shot: FigureShot, place: FlatVector): Point {
    const side = sideOf(shot);
    const { aside } = footingOf(place, shot.ball.position, shot.way);
    const wanted = side * Math.max(breadthOf(state).aside + FREE, side * aside);
    return moved(lift(place, 0), [axesOf(shot.way).right, wanted - aside]);
}

/** How far ahead of the feet the right hand holds a cue. It comes round the front of a body on the cue's right. */
function gripAhead(state: FigureState, shot: FigureShot): number {
    return sideOf(shot) < 0 ? 0.02 : breadthOf(state).front + 0.26;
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
    const { ball, table, way } = shot;
    const { front } = breadthOf(state);
    const place = clearOfCue(state, shot, state.place);
    const behind = (ball.position.x - place.x) * way.x + (ball.position.z - place.z) * way.z;
    const tipAt = Math.max(ball.radius + 0.05, behind - 1.12);
    const rail = distanceToEdge(ball.position, { x: -way.x, z: -way.z }, table.edge.halfLength, table.edge.halfWidth);
    const hips = moved(lift(place, STANDING_HIPS - 0.02), [ahead, -0.06]);
    const grip = at(behind - gripAhead(state, shot));
    return {
        hips,
        chest: moved(hips, [UP, TORSO * 0.9], [ahead, TORSO * 0.42]),
        head: moved(hips, [UP, TORSO * 0.9 + 0.17], [ahead, TORSO * 0.42 + 0.12]),
        shoulders: wayTo(ahead, moved(ahead, [right, 1], [ahead, sideOf(shot) * 0.35])),
        leftFoot: moved(lift(place, ANKLE), [ahead, 0.06], [right, -0.17]),
        rightFoot: moved(lift(place, ANKLE), [ahead, -0.14], [right, 0.06]),
        tip: at(tipAt),
        butt: at(tipAt + CUE_LENGTH),
        leftHand: at(Math.min(Math.max(rail - 0.06, behind - 0.48), behind - front - 0.22), 0, -0.035),
        rightHand: grip,
        leftElbow: moved(right, [right, -2], [UP, -0.6]),
        rightElbow: sideOf(shot) < 0 ? moved(right, [ahead, -0.8], [UP, 0.1]) : moved(right, [ahead, 0.9], [UP, 0.3]),
    };
}

/** How far behind the ball the hand under the cue lies, and how far it can go to be in reach. */
const BRIDGE = { near: 0.3, far: 0.66, step: 0.02, reach: 0.57, nearerBySlope: 0.12 };

/** How near to the outside of the table the hips of somebody can be, for one who is not broad. */
const HIPS_GAP = { floor: 0.14, rail: 0.07 };
/** How far the hips go ahead of the feet. */
const HIPS_AHEAD = 0.18;

/** Down over the cue, with the body beside it and the chest over the shot. */
function sketchDown(state: FigureState, shot: FigureShot): DownSketch {
    const { ahead, right, along } = lineOf(shot, state.cloth);
    const { stance, ball, table, pull, way } = shot;
    const breadth = breadthOf(state);
    const feet = lift(stance.feet, 0);
    const isOnRail = stance.support === "rail";
    /** The side of the cue that the body is on. */
    const side = sideOf(shot);
    const railTop = state.cloth + table.railHeight;

    const wantedHips = { ...along(1.06, side * (breadth.aside + FREE)), y: 0 };
    const toHips = Math.min(HIPS_AHEAD, Math.hypot(wantedHips.x - feet.x, wantedHips.z - feet.z));
    const nearest = (isOnRail ? HIPS_GAP.rail : HIPS_GAP.floor) + state.build.girth;
    const overFeet = standNear(table.edge, moved(feet, [wayTo(feet, wantedHips), toHips]), Infinity, nearest);
    const hips = lift(overFeet, isOnRail ? 0.95 : 0.9);

    const wantedChest = { ...along(0.66, side * (breadth.aside + (side < 0 ? 0 : 0.06))), y: hips.y };
    const lowest = Math.max(along(0.66).y + 0.06, railTop + breadth.front + 0.01);
    const rise = Math.min(TORSO * 0.97, Math.max(0.15, lowest - hips.y));
    const forward = Math.min(
        Math.sqrt(TORSO ** 2 - rise ** 2),
        Math.hypot(wantedChest.x - hips.x, wantedChest.z - hips.z),
    );
    const chest = moved(hips, [wayTo(hips, wantedChest), forward], [UP, rise]);
    const tipAt = ball.radius + REST_GAP + pull * LONGEST_PULL;
    const shoulders = wayTo({ x: 0, y: 0, z: 0 }, moved(right, [right, -0.2], [ahead, side < 0 ? -0.6 : -0.15]));
    const { size } = state.build;
    const leftShoulder = moved(between(hips, chest, size), [shoulders, -SHOULDER * size]);
    let bridgeAt = BRIDGE.near - BRIDGE.nearerBySlope * Math.min(1, stance.slope);
    while (bridgeAt < BRIDGE.far && distance(along(bridgeAt), leftShoulder) >= BRIDGE.reach * size) {
        bridgeAt += BRIDGE.step;
    }
    const bed = distanceToEdge(ball.position, { x: -way.x, z: -way.z }, table.bed.halfLength, table.bed.halfWidth);
    const under = state.cloth + (bridgeAt > bed ? table.railHeight : 0) + 0.028;
    const bridge = along(bridgeAt, -0.012);
    // A body on the right of the cue is in the way of a hand behind the chest.
    const grip = side < 0 ? 1.02 : Math.max(bridgeAt + 0.2, footingOf(chest, ball.position, way).behind - 0.2);
    const rightHand = along(grip + pull * LONGEST_PULL);
    // The forearm hangs from the elbow, which goes out to the side for a hand as high as the shoulder.
    const raised = Math.min(1, Math.max(0, (rightHand.y - chest.y + 0.2) / 0.2));
    return {
        hips,
        chest,
        head: moved(chest, [ahead, 0.19], [right, -side * 0.08], [UP, 0.11]),
        shoulders,
        leftFoot: moved(feet, [UP, ANKLE], [ahead, 0.1], [right, -0.14]),
        rightFoot: moved(feet, [UP, ANKLE], [ahead, -0.17], [right, 0.08]),
        ...(isOnRail && legsOnRail(hips, side, railTop, shot)),
        tip: along(tipAt),
        butt: along(tipAt + CUE_LENGTH),
        leftHand: { ...bridge, y: Math.max(under, bridge.y - 0.036) },
        rightHand,
        leftElbow: moved(right, [right, -2], [UP, 0.35]),
        rightElbow: side < 0 ? moved(UP, [right, 0.35 + 2 * raised]) : moved(UP, [right, 1], [ahead, 0.5]),
    };
}

/** A thigh on the rail: how far along the rail its foot is, how far outside the table, and how far below the rail. */
const PERCH = { along: 0.5, out: 0.09, below: 0.3 };

/**
 * One leg up on the table and the other foot on the floor. The thigh lies along the rail and the shin hangs down
 * outside, so that the leg never touches a ball.
 */
function legsOnRail(hips: Point, side: 1 | -1, railTop: number, { table, way }: FigureShot): Partial<DownSketch> {
    const { ahead, right } = axesOf(way);
    const out = lift(awayFrom(table.edge, hips), 0);
    const toTable = -dot(right, out);
    // The leg that is nearer to the table, or for somebody who faces it, the one away from the cue.
    const leg = Math.abs(toTable) > 0.5 ? Math.sign(toTable) : side;
    const rail = { x: -out.z, y: 0, z: out.x };
    const isBack = dot(rail, moved(ahead, [ahead, -0.4], [right, leg])) < 0;
    const edge = standNear(table.edge, hips, 0, 0);
    const foot = moved(
        lift(edge, railTop - PERCH.below),
        [rail, isBack ? -PERCH.along : PERCH.along],
        [out, PERCH.out],
    );
    const knee = moved(UP, [rail, isBack ? -1 : 1], [out, -0.2]);
    const floor = moved(lift(hips, ANKLE), [out, 0.12]);
    return leg < 0
        ? { leftFoot: foot, leftKnee: knee, rightFoot: floor }
        : { rightFoot: foot, rightKnee: knee, leftFoot: floor };
}

/** On their feet beside a long cue that lies on a rest. */
function sketchWithRest(state: FigureState, shot: FigureShot): Sketch {
    const { ahead, right, at } = lineOf(shot, state.cloth);
    const { stance, ball, pull, way } = shot;
    const { behind } = footingOf(stance.feet, ball.position, way);
    const feet = clearOfCue(state, shot, stance.feet);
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
        rightHand: at(behind - gripAhead(state, shot) + pull * LONGEST_PULL),
        leftElbow: moved(right, [right, -2], [UP, -0.4]),
        rightElbow: moved(UP, [right, 0.9], [ahead, sideOf(shot) < 0 ? 0 : 0.9]),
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

function sketch(state: FigureState): DownSketch {
    const { lean, shot } = state;
    const carry = sketchCarry(state);
    if (shot === null || lean <= 0) {
        return carry;
    }
    const ready = sketchReady(state, shot);
    if (lean <= 1) {
        const blend = betweenAll<Sketch>(carry, ready, lean);
        // The left hand, and a cue on its way to the left of the body, come round the front of it and not through it.
        const { ahead } = axesOf(shot.way);
        const round = Math.sin(Math.PI * lean);
        const cueRound = sideOf(shot) < 0 ? 0 : round * (breadthOf(state).front + 0.15);
        return {
            ...blend,
            leftHand: moved(blend.leftHand, [ahead, 0.3 * round]),
            rightHand: moved(blend.rightHand, [ahead, cueRound]),
            tip: moved(blend.tip, [ahead, cueRound]),
            butt: moved(blend.butt, [ahead, cueRound]),
        };
    }
    const down: DownSketch = shot.stance.support === "rest" ? sketchWithRest(state, shot) : sketchDown(state, shot);
    const share = Math.min(1, lean - 1);
    const { ahead } = axesOf(shot.way);
    const knee = (way: Point | undefined): Point => between(ahead, way ?? ahead, share);
    return {
        ...betweenAll<Sketch>(ready, down, share),
        leftKnee: knee(down.leftKnee),
        rightKnee: knee(down.rightKnee),
    };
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
    const figure = buildFigure(body.sketch, body.heading, hands);
    const { shot, lean } = state;
    return {
        ...figure,
        cue: { tip, way: cueWay, length: distance(tip, butt) },
        rest: shot !== null && shot.stance.support === "rest" && lean > 1.3 ? restOf(state, shot) : null,
    };
}

function leftHandOf({ shot, lean }: FigureState): HandPose {
    if (shot === null || lean <= HAND_DOWN) {
        return { kind: "open" };
    }
    const isOnRest = shot.stance.support === "rest" && lean > 1 + HAND_DOWN;
    return isOnRest ? { kind: "grip", along: axesOf(shot.way).ahead } : { kind: "flat", way: shot.way };
}
