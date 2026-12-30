import { headingVector } from "../../casino/floor/FloorGeometry";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import type { BoardSpot } from "../../games/darts/rules/DartBoard";
import {
    ANKLE,
    axesOf,
    buildFigure,
    FigureHands,
    FigureJoints,
    FigurePart,
    handUnder,
    heldAbove,
    STANDING_HIPS,
    TORSO,
} from "../figures/Skeleton";
import { betweenAll, lift, moved, Point, UP, wayTo } from "../figures/Space";
import { Enliven, WEIGHTLESS } from "../figures/LivingBody";
import { sketchStanding } from "../figures/Walk";
import type { ArmState } from "./DartArm";
import { pointOnBoard } from "./DartPlan";

export interface DartFigureState {
    readonly place: FlatVector;
    /** The way they look, or the way to the board while they stand at the line. */
    readonly heading: number;
    /** From 0 on their feet to 1 with one foot at the line, ready to throw. */
    readonly stand: number;
    readonly aim: BoardSpot;
    readonly arm: ArmState;
    /** How many darts they have in their hands. */
    readonly darts: number;
    /** Whether the dart that was in the throwing hand has just left it. */
    readonly hasLetGo: boolean;
}

/** A dart in the room: where its point is, and the unit direction that it points in. */
export interface PlacedDart {
    readonly point: Point;
    readonly way: Point;
}

export interface DartPose {
    readonly parts: readonly FigurePart[];
    /** The dart that they are about to throw, or null. */
    readonly ready: PlacedDart | null;
    /** The others, in the left hand. */
    readonly spare: readonly PlacedDart[];
}

/** Where the eyes of somebody at the line are, from their hips. */
const EYES = { ahead: 0.24, up: 1.61 };
/** A thrower with the right hand turns their left side away from the board, in radians. */
const TURNED = 0.95;
/** Where the dart is held, from the eyes and along the line to what they aim at. */
const HAND = {
    aiming: { along: 0.4, right: 0.075, up: -0.065 },
    drawn: { along: 0.19, right: 0.1, up: -0.06 },
    straight: { along: 0.56, right: 0.05, up: -0.02 },
};
/** From the point of a dart to where it is held. */
const GRIP = 0.056;
/** From here on, the dart is in the hand that throws it. */
const IN_HAND = 0.5;

/** Where a player at the line looks from. */
export function eyesAtLine(place: FlatVector, heading: number): Point {
    return moved(lift(place, EYES.up), [axesOf(headingVector(heading)).ahead, EYES.ahead]);
}

function gripAt(eyes: Point, target: Point, { draw, reach }: ArmState): { grip: Point; way: Point } {
    const way = wayTo(eyes, target);
    const { right } = axesOf({ x: way.x, z: way.z });
    const mix = (key: keyof typeof HAND.aiming): number =>
        HAND.aiming[key] +
        (HAND.drawn[key] - HAND.aiming[key]) * draw +
        (HAND.straight[key] - HAND.aiming[key]) * reach;
    const grip = moved(eyes, [way, mix("along")], [right, mix("right")], [UP, mix("up")]);
    return { grip, way: wayTo(grip, target) };
}

function sketchThrowing({ place, heading, aim, arm }: DartFigureState): FigureJoints {
    const { ahead, right } = axesOf(headingVector(heading));
    const body = axesOf(headingVector(heading - TURNED));
    const hips = lift(place, STANDING_HIPS - 0.02);
    const chest = moved(hips, [UP, TORSO * 0.98], [ahead, 0.1]);
    const { grip, way } = gripAt(eyesAtLine(place, heading), pointOnBoard(aim), arm);
    return {
        hips,
        chest,
        head: moved(chest, [UP, 0.2], [ahead, 0.055], [right, 0.02]),
        shoulders: body.right,
        leftFoot: moved(lift(place, ANKLE), [ahead, -0.2], [right, -0.1]),
        rightFoot: moved(lift(place, ANKLE), [ahead, 0.14], [right, 0.02]),
        leftHand: moved(hips, [UP, 0.16], [body.ahead, 0.27], [body.right, -0.1]),
        rightHand: handUnder(grip, way),
        leftElbow: moved(body.right, [body.right, -1.7], [UP, -0.8], [body.ahead, -0.5]),
        rightElbow: moved(ahead, [UP, -1.3], [right, 0.2]),
    };
}

/** Where every part of a darts player goes, and the darts in their hands. The hands have weight too, and the darts in them. */
export function poseDartPlayer(state: DartFigureState, enliven: Enliven = WEIGHTLESS): DartPose {
    const { place, heading, stand, aim, arm, darts, hasLetGo } = state;
    const looks = headingVector(heading);
    const { ahead, right } = axesOf(looks);
    const wanted = betweenAll(sketchStanding(place, heading), sketchThrowing(state), stand);
    const isReady = darts > 0 && stand >= IN_HAND && !hasLetGo;
    const { way } = gripAt(eyesAtLine(place, heading), pointOnBoard(aim), arm);
    const inLeft = darts - (isReady ? 1 : 0);
    const spareWay = wayTo(ahead, moved(ahead, [ahead, 1], [UP, 0.35], [right, 0.25]));
    const hands: FigureHands = {
        left: inLeft > 0 ? { kind: "grip", along: spareWay } : { kind: "open" },
        right: isReady ? { kind: "pinch", along: way } : { kind: "open" },
    };
    const body = enliven({
        place,
        heading: heading - TURNED * stand,
        sketch: { ...wanted, gaze: looks },
        hands,
        isSeated: false,
    });
    const { sketch } = body;
    const { parts } = buildFigure(sketch, body.heading, hands);
    return {
        parts,
        ready: isReady ? { point: moved(heldAbove(sketch.rightHand, way), [way, GRIP]), way } : null,
        spare: Array.from({ length: Math.max(0, inLeft) }, (_, index) => ({
            point: moved(sketch.leftHand, [spareWay, GRIP], [right, (index - 0.5) * 0.012], [UP, index * 0.008]),
            way: spareWay,
        })),
    };
}
