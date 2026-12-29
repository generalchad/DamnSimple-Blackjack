import { headingVector } from "../../casino/floor/FloorGeometry";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import type { CueStance, CueTable } from "./CueStance";
import { distanceToEdge, RoundThing } from "./FirstHit";
import { between, lift, moved, Point, reach, UP, wayTo } from "./Space";

/** The shapes that a figure is put together from. Each is one unit long and one unit thick before it is stretched. */
export type FigureShape = "limb" | "ball" | "chest" | "head";

export interface FigurePart {
    readonly shape: FigureShape;
    readonly from: Point;
    readonly to: Point;
    readonly width: number;
    readonly depth: number;
    /** Roughly the way that its width goes. */
    readonly side: Point;
    /** Joints are darker than what they join. */
    readonly isJoint: boolean;
    /** Whether it would be in the way of the figure's own eyes. */
    readonly isNearEyes: boolean;
}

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
    readonly stride: { readonly phase: number; readonly share: number; readonly way: FlatVector };
    /** Null for somebody who only carries their cue. */
    readonly shot: FigureShot | null;
    /** How high the cloth is above the floor. */
    readonly cloth: number;
}

export const CUE_LENGTH = 1.45;
/** How far the tip is from the ball before the cue is pulled back, and how far the longest pull takes it. */
export const REST_GAP = 0.02;
export const LONGEST_PULL = 0.21;

const TORSO = 0.47;
const UPPER_ARM = 0.29;
/** To the middle of the hand. */
const LOWER_ARM = 0.33;
const WRIST = 0.25 / LOWER_ARM;
const THIGH = 0.45;
const SHIN = 0.43;
const SHOULDER = 0.19;
const HIP = 0.095;
const ANKLE = 0.085;
const STANDING_HIPS = 0.94;

/** Everything about a pose that is free to choose. The bones follow from it. */
interface Sketch {
    readonly hips: Point;
    readonly chest: Point;
    readonly head: Point;
    /** From the left shoulder to the right one. */
    readonly shoulders: Point;
    readonly leftFoot: Point;
    readonly rightFoot: Point;
    readonly tip: Point;
    readonly butt: Point;
    readonly leftHand: Point;
    readonly rightHand: Point;
    readonly leftElbow: Point;
    readonly rightElbow: Point;
}

interface Axes {
    readonly ahead: Point;
    readonly right: Point;
}

function axesOf({ x, z }: FlatVector): Axes {
    return { ahead: { x, y: 0, z }, right: { x: z, y: 0, z: -x } };
}

/** On their feet, with the cue upright in the right hand and its butt just off the floor. */
function sketchCarry({ place, heading, stride }: FigureState): Sketch {
    const { ahead, right } = axesOf(headingVector(heading));
    const { ahead: walking } = axesOf(stride.way);
    const foot = (side: number, phase: number): Point =>
        moved(
            lift(place, ANKLE + Math.max(0, Math.cos(phase)) * 0.07 * stride.share),
            [right, side * 0.1],
            [walking, Math.sin(phase) * 0.23 * stride.share],
        );
    const bob = Math.abs(Math.sin(stride.phase)) * 0.022 * stride.share;
    const hips = moved(lift(place, STANDING_HIPS - 0.012 - bob), [ahead, -0.01]);
    const swing = Math.sin(stride.phase) * 0.13 * stride.share;
    const butt = moved(lift(place, 0.03 + 0.07 * stride.share), [right, 0.3], [ahead, 0.2]);
    const tip = moved(butt, [wayTo(butt, moved(butt, [UP, 1], [ahead, 0.1], [right, 0.03])), CUE_LENGTH]);
    return {
        hips,
        chest: moved(hips, [UP, TORSO], [ahead, 0.02]),
        head: moved(hips, [UP, TORSO + 0.21], [ahead, 0.05]),
        shoulders: right,
        leftFoot: foot(-1, stride.phase),
        rightFoot: foot(1, stride.phase + Math.PI),
        tip,
        butt,
        leftHand: moved(hips, [right, -0.27], [UP, -0.1], [ahead, 0.08 - swing]),
        rightHand: between(butt, tip, 0.7),
        leftElbow: moved(ahead, [ahead, -2], [right, -0.5]),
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

function blend(from: Sketch, to: Sketch, share: number): Sketch {
    const keys = Object.keys(from) as (keyof Sketch)[];
    return Object.fromEntries(keys.map((key) => [key, between(from[key], to[key], share)])) as unknown as Sketch;
}

function sketch(state: FigureState): Sketch {
    const { lean, shot } = state;
    const carry = sketchCarry(state);
    if (shot === null || lean <= 0) {
        return carry;
    }
    const ready = sketchReady(state, shot);
    if (lean <= 1) {
        return blend(carry, ready, lean);
    }
    const down = shot.stance.needsRest ? sketchWithRest(state, shot) : sketchDown(state, shot);
    return blend(ready, down, Math.min(1, lean - 1));
}

type Look = Partial<Pick<FigurePart, "side" | "isJoint" | "isNearEyes" | "depth">>;

/** Puts a figure together from its sketch. */
class Assembly {
    public readonly parts: FigurePart[] = [];

    constructor(private readonly side: Point) {}

    public part(shape: FigureShape, from: Point, to: Point, width: number, look: Look = {}): void {
        const { side = this.side, depth = width, isJoint = false, isNearEyes = false } = look;
        this.parts.push({ shape, from, to, width, depth, side, isJoint, isNearEyes });
    }

    public joint(at: Point, size: number, isNearEyes = false): void {
        this.part("ball", moved(at, [UP, -size / 2]), moved(at, [UP, size / 2]), size, { isJoint: true, isNearEyes });
    }

    public leg(hip: Point, ankle: Point, ahead: Point): void {
        const { middle, end } = reach(hip, ankle, THIGH, SHIN, ahead);
        this.joint(hip, 0.135);
        this.part("limb", hip, middle, 0.145);
        this.joint(middle, 0.105);
        this.part("limb", middle, end, 0.108);
        this.joint(end, 0.07);
        const heel = moved({ ...end, y: end.y - 0.045 }, [ahead, -0.07]);
        this.part("ball", heel, moved(heel, [ahead, 0.26]), 0.09, { depth: 0.075 });
    }

    /** Returns the middle of the hand and the way that the lower arm points. */
    public arm(shoulder: Point, target: Point, elbow: Point): { hand: Point; way: Point } {
        const { middle, end } = reach(shoulder, target, UPPER_ARM, LOWER_ARM, elbow);
        const wrist = between(middle, end, WRIST);
        this.joint(shoulder, 0.108, true);
        this.part("limb", shoulder, middle, 0.088, { isNearEyes: true });
        this.joint(middle, 0.076);
        this.part("limb", middle, wrist, 0.07);
        this.joint(wrist, 0.046);
        return { hand: end, way: wayTo(middle, end) };
    }

    private finger(from: Point, way: Point, bend: Point, size: number): void {
        const knuckle = moved(from, [way, size]);
        this.part("limb", from, knuckle, 0.017);
        this.part("limb", knuckle, moved(knuckle, [bend, size * 0.8]), 0.015);
    }

    /** A hand that is closed round the cue. */
    public grip(hand: Point, cue: Point, way: Point): void {
        const across = wayTo({ x: 0, y: 0, z: 0 }, crossed(cue, way));
        this.part("ball", moved(hand, [way, -0.045]), moved(hand, [way, 0.03]), 0.075, { side: cue, depth: 0.045 });
        for (const along of [-0.027, -0.009, 0.009, 0.027]) {
            this.finger(
                moved(hand, [cue, along], [across, 0.012]),
                wayTo(hand, moved(hand, [way, 1], [across, 0.6])),
                wayTo(hand, moved(hand, [across, -1], [way, 0.1])),
                0.034,
            );
        }
        this.finger(
            moved(hand, [cue, 0.02], [across, -0.012]),
            wayTo(hand, moved(hand, [cue, 1], [way, 0.7])),
            way,
            0.032,
        );
    }

    /** A hand that lies flat with the fingers spread, and the thumb up beside the cue. */
    public bridge(hand: Point, { ahead, right }: Axes): void {
        this.part("ball", moved(hand, [ahead, -0.05]), moved(hand, [ahead, 0.045]), 0.085, {
            side: right,
            depth: 0.04,
        });
        for (const [turn, along, size] of [
            [-0.5, 0.012, 0.036],
            [-0.24, 0.03, 0.043],
            [0, 0.034, 0.046],
            [0.22, 0.03, 0.042],
        ]) {
            const way = wayTo({ x: 0, y: 0, z: 0 }, moved(ahead, [right, turn]));
            const root = moved(hand, [ahead, along], [right, turn * 0.07]);
            this.finger(root, moved(way, [UP, 0.12]), moved(way, [UP, -0.3]), size);
        }
        const thumb = moved(hand, [right, 0.03], [ahead, 0.005]);
        this.finger(
            thumb,
            wayTo(thumb, moved(thumb, [ahead, 0.8], [UP, 0.75], [right, 0.2])),
            wayTo(thumb, moved(thumb, [ahead, 1], [UP, 0.35])),
            0.032,
        );
    }

    public openHand(hand: Point, way: Point, side: Point): void {
        this.part("ball", moved(hand, [way, -0.045]), moved(hand, [way, 0.045]), 0.075, { side, depth: 0.035 });
        for (const along of [-0.025, -0.008, 0.009, 0.026]) {
            this.finger(moved(hand, [side, along], [way, 0.03]), way, way, 0.034);
        }
    }
}

function crossed(a: Point, b: Point): Point {
    return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

/** From here on, the left hand lies on the table instead of hanging down. */
const HAND_DOWN = 0.7;

/** Where every part of a figure goes. It is the same for everyone at the table, whoever they look at. */
export function poseFigure(state: FigureState): FigurePose {
    const drawn = sketch(state);
    const { hips, shoulders: wanted, tip, butt } = drawn;
    const body = axesOf(headingVector(state.heading));
    const spine = wayTo(hips, drawn.chest);
    const chest = moved(hips, [spine, TORSO]);
    const shoulders = wayTo({ x: 0, y: 0, z: 0 }, wanted);
    const figure = new Assembly(shoulders);

    figure.leg(moved(hips, [body.right, -HIP]), drawn.leftFoot, body.ahead);
    figure.leg(moved(hips, [body.right, HIP]), drawn.rightFoot, body.ahead);
    figure.part("ball", moved(hips, [spine, -0.09]), moved(hips, [spine, 0.12]), 0.29, {
        side: body.right,
        depth: 0.2,
    });
    figure.joint(moved(hips, [spine, 0.14]), 0.19, true);
    figure.part("chest", moved(hips, [spine, 0.14]), moved(chest, [spine, 0.05]), 0.35, {
        depth: 0.22,
        isNearEyes: true,
    });
    const headWay = wayTo(chest, drawn.head);
    const head = moved(chest, [headWay, 0.2]);
    figure.part("limb", moved(chest, [spine, 0.02]), head, 0.085, { isNearEyes: true, isJoint: true });
    const { ahead } = axesOf(headingVector(state.heading));
    // The head stays upright, whatever the back does.
    const crown = wayTo(head, moved(head, [UP, 1], [ahead, 0.12]));
    figure.part("head", moved(head, [crown, -0.09]), moved(head, [crown, 0.15]), 0.16, {
        side: body.right,
        depth: 0.2,
        isNearEyes: true,
    });

    const cueWay = wayTo(butt, tip);
    const right = figure.arm(moved(chest, [shoulders, SHOULDER]), drawn.rightHand, drawn.rightElbow);
    figure.grip(right.hand, cueWay, right.way);
    const left = figure.arm(moved(chest, [shoulders, -SHOULDER]), drawn.leftHand, drawn.leftElbow);
    const { shot, lean } = state;
    if (shot !== null && lean > HAND_DOWN) {
        if (shot.stance.needsRest && lean > 1 + HAND_DOWN) {
            figure.grip(left.hand, axesOf(shot.way).ahead, left.way);
        } else {
            figure.bridge(left.hand, axesOf(shot.way));
        }
    } else {
        figure.openHand(left.hand, left.way, body.ahead);
    }
    return {
        parts: figure.parts,
        cue: { tip, way: cueWay, length: Math.hypot(tip.x - butt.x, tip.y - butt.y, tip.z - butt.z) },
        rest: shot !== null && shot.stance.needsRest && lean > 1.3 ? restOf(state, shot) : null,
        eyes: moved(head, [ahead, 0.09], [UP, 0.03]),
    };
}
