import type { FlatVector } from "../../casino/motion/FlatSurface";
import { headingVector } from "../../casino/floor/FloorGeometry";
import { between, crossed, distance, moved, Point, reach, squareTo, UP, wayTo } from "./Space";

/** The shapes that a figure is put together from. Each is one unit long and one unit thick before it is stretched. */
export type FigureShape = "limb" | "finger" | "ball" | "chest" | "head";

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
    /** Whether it belongs to a hand. A character has hands like these, and a body of its own. */
    readonly isHand: boolean;
}

/** How a body differs from a mannequin's. */
export interface FigureBuild {
    /** How tall somebody is, as a share of a mannequin's height. */
    readonly size: number;
    /** How much farther from their middle a broad body holds its arms, in metres. */
    readonly girth: number;
}

export const MANNEQUIN: FigureBuild = { size: 1, girth: 0 };

/** Where the joints of an arm or a leg are, from the body outward. */
export interface Limb {
    readonly root: Point;
    readonly middle: Point;
    readonly end: Point;
}

/** Where a body is, for something that is drawn round its bones. */
export interface BodyFrame {
    readonly size: number;
    readonly hips: Point;
    readonly chest: Point;
    /** From the left hip to the right one, and from the left shoulder to the right one. */
    readonly pelvis: Point;
    readonly shoulders: Point;
    readonly head: { readonly at: Point; readonly up: Point; readonly right: Point };
    readonly arms: Readonly<Record<"left" | "right", Limb & { readonly isNearEyes: boolean }>>;
    readonly legs: Readonly<Record<"left" | "right", Limb & { readonly sole: Point }>>;
}

/** A figure that is ready to be drawn. */
export interface Figure {
    readonly parts: readonly FigurePart[];
    readonly frame: BodyFrame;
    readonly eyes: Point;
}

export const TORSO = 0.47;
const UPPER_ARM = 0.29;
/** To the middle of the hand. */
const LOWER_ARM = 0.33;
const WRIST = 0.25 / LOWER_ARM;
const THIGH = 0.45;
const SHIN = 0.43;
/** From the hip to the ankle, with the knee as good as straight. */
export const LEG = (THIGH + SHIN) * 0.995;
export const SHOULDER = 0.19;
const HIP = 0.095;
export const ANKLE = 0.085;
export const STANDING_HIPS = 0.94;
/** From the hips to the feet of somebody on a stool and of somebody on their feet, as shares of the length of a leg. */
const SITTING = 0.82;
const UPRIGHT = 0.88;
/** An upper arm is in the way of the figure's own eyes while its elbow is this near to them. */
const NEAR_EYES = 0.42;

export interface Axes {
    readonly ahead: Point;
    readonly right: Point;
}

export function axesOf({ x, z }: FlatVector): Axes {
    return { ahead: { x, y: 0, z }, right: { x: z, y: 0, z: -x } };
}

/** Where the joints of a figure go that are free to choose. The others follow from them. */
export interface FigureJoints {
    readonly hips: Point;
    readonly chest: Point;
    readonly head: Point;
    /** From the left shoulder to the right one. */
    readonly shoulders: Point;
    readonly leftFoot: Point;
    readonly rightFoot: Point;
    readonly leftHand: Point;
    readonly rightHand: Point;
    /** The ways that the elbows point, roughly. */
    readonly leftElbow: Point;
    readonly rightElbow: Point;
}

export interface FigureSketch extends FigureJoints {
    /** The way that the face looks, for somebody whose body is turned another way. */
    readonly gaze?: FlatVector;
    /** The ways from the heels to the toes. Without them the feet lie flat and point where the body does. */
    readonly leftSole?: Point;
    readonly rightSole?: Point;
    /** The ways that the knees point, roughly. Without them they point where the hips and the feet do. */
    readonly leftKnee?: Point;
    readonly rightKnee?: Point;
    /** Whether somebody who looks out of its head sees its upper arms, however near they are. */
    readonly hasArmsInSight?: boolean;
    /** A mannequin's without it, or when it is null. */
    readonly build?: FigureBuild | null;
}

/** Where the legs of somebody begin, the left one first. */
export function hipJoints(hips: Point, heading: number, size = 1): readonly [Point, Point] {
    const { right } = axesOf(headingVector(heading));
    return [moved(hips, [right, -HIP * size]), moved(hips, [right, HIP * size])];
}

/**
 * What a hand does: hang open, close round something, lie flat with the fingers pointing one way, hold something
 * thin between the thumb and two fingers, such as a dart, point with one finger, or bend round something small, such
 * as dice, that lies on the inside of it.
 */
export type HandPose =
    | { readonly kind: "open" }
    | { readonly kind: "grip"; readonly along: Point }
    | { readonly kind: "flat"; readonly way: FlatVector }
    | { readonly kind: "pinch"; readonly along: Point }
    | { readonly kind: "point"; readonly way: Point }
    /**
     * `back` is the way from what it holds to the hand, and `along` is roughly where the fingers point. They are
     * spread at a `closed` of 0, and clasp what lies in the hand at 1.
     */
    | { readonly kind: "cup"; readonly back: Point; readonly along: Point; readonly closed: number };

/**
 * The bones of a finger that clasps something as large as two dice, from the knuckle on. Each turns this far from
 * straight ahead toward the palm, in radians, in an open hand and in a closed one.
 */
const FINGER = [
    { length: 0.042, width: 0.018, open: 0.09, shut: 1.25 },
    { length: 0.03, width: 0.017, open: 0.2, shut: 1.85 },
    { length: 0.024, width: 0.015, open: 0.38, shut: 2.9 },
];

/** How far above the middle of the hand is what it holds between its fingertips. */
const PINCH = 0.066;

/** Where the middle of a hand has to be to hold something between its fingertips. */
export function handUnder(held: Point, along: Point): Point {
    return moved(held, [squareTo(along, UP), -PINCH]);
}

/** Where a hand holds what it has between its fingertips. */
export function heldAbove(hand: Point, along: Point): Point {
    return moved(hand, [squareTo(along, UP), PINCH]);
}

/** From the middle of a pointing hand to the tip of its finger. */
const POINTING = 0.105;

/** Where the middle of a hand has to be to touch something with one finger. */
export function handBehind(tip: Point, way: Point): Point {
    return moved(tip, [way, -POINTING]);
}

export interface FigureHands {
    readonly left: HandPose;
    readonly right: HandPose;
}

type Look = Partial<Pick<FigurePart, "side" | "isJoint" | "isNearEyes" | "depth" | "isHand">>;

/** Puts a figure together from its sketch. */
class Assembly {
    public readonly parts: FigurePart[] = [];
    /** Whether the parts that come next belong to a hand. */
    private isAtHand = false;

    constructor(
        private readonly side: Point,
        private readonly hasFingers: boolean,
        private readonly size: number,
    ) {}

    public part(shape: FigureShape, from: Point, to: Point, width: number, look: Look = {}): void {
        const { side = this.side, depth = width, isJoint = false, isNearEyes = false, isHand = this.isAtHand } = look;
        this.parts.push({ shape, from, to, width, depth, side, isJoint, isNearEyes, isHand });
    }

    public joint(at: Point, size: number, isNearEyes = false): void {
        this.part("ball", moved(at, [UP, -size / 2]), moved(at, [UP, size / 2]), size, { isJoint: true, isNearEyes });
    }

    public leg(hip: Point, wanted: Point, ahead: Point, sole: Point): Limb & { readonly sole: Point } {
        const ankle = moved(wanted, [UP, (this.size - 1) * ANKLE]);
        const { middle, end } = reach(hip, ankle, THIGH * this.size, SHIN * this.size, ahead);
        this.joint(hip, 0.135);
        this.part("limb", hip, middle, 0.145);
        this.joint(middle, 0.105);
        this.part("limb", middle, end, 0.108);
        this.joint(end, 0.07);
        const heel = moved(end, [squareTo(sole, UP), -0.045], [sole, -0.07]);
        this.part("ball", heel, moved(heel, [sole, 0.26]), 0.09, { side: crossed(UP, sole), depth: 0.075 });
        return { root: hip, middle, end, sole };
    }

    /**
     * Where an arm goes, from the shoulder to the middle of the hand.
     * @param isFree Whether the hand is only where the arm lets it hang. Otherwise a short arm gets there as well as
     * a mannequin's does, so that nobody holds things in the air beside their hand.
     */
    public arm(
        shoulder: Point,
        target: Point,
        elbow: Point,
        eyes: Point | null,
        isFree: boolean,
    ): Limb & { readonly isNearEyes: boolean } {
        const needed = Math.min(1, distance(shoulder, target) / (UPPER_ARM + LOWER_ARM));
        const size = isFree ? this.size : Math.max(this.size, needed);
        const { middle, end } = reach(shoulder, target, UPPER_ARM * size, LOWER_ARM * size, elbow);
        const wrist = between(middle, end, WRIST);
        const isNearEyes = eyes !== null && distance(eyes, middle) < NEAR_EYES;
        this.joint(shoulder, 0.108, true);
        this.part("limb", shoulder, middle, 0.088, { isNearEyes });
        this.joint(middle, 0.076);
        this.part("limb", middle, wrist, 0.07);
        this.isAtHand = true;
        this.joint(wrist, 0.046);
        this.isAtHand = false;
        return { root: shoulder, middle, end, isNearEyes };
    }

    public hand({ middle, end: hand }: Limb, pose: HandPose, { ahead }: Axes): void {
        const way = wayTo(middle, hand);
        this.isAtHand = true;
        switch (pose.kind) {
            case "open":
                this.openHand(hand, way, ahead);
                break;
            case "grip":
                this.grip(hand, pose.along, way);
                break;
            case "flat":
                this.flatHand(hand, axesOf(pose.way));
                break;
            case "pinch":
                this.pinch(hand, pose.along);
                break;
            case "point":
                this.point(hand, pose.way);
                break;
            case "cup":
                this.cup(hand, pose.back, squareTo(pose.back, pose.along), pose.closed);
        }
        this.isAtHand = false;
    }

    private finger(from: Point, way: Point, bend: Point, size: number): void {
        if (!this.hasFingers) {
            return;
        }
        const knuckle = moved(from, [way, size]);
        this.part("finger", from, knuckle, 0.017);
        this.part("finger", knuckle, moved(knuckle, [bend, size * 0.8]), 0.015);
    }

    /** A hand that is closed round something, such as a cue. */
    private grip(hand: Point, held: Point, way: Point): void {
        const across = wayTo({ x: 0, y: 0, z: 0 }, crossed(held, way));
        this.part("ball", moved(hand, [way, -0.045]), moved(hand, [way, 0.03]), 0.075, { side: held, depth: 0.045 });
        for (const along of [-0.027, -0.009, 0.009, 0.027]) {
            this.finger(
                moved(hand, [held, along], [across, 0.012]),
                wayTo(hand, moved(hand, [way, 1], [across, 0.6])),
                wayTo(hand, moved(hand, [across, -1], [way, 0.1])),
                0.034,
            );
        }
        this.finger(
            moved(hand, [held, 0.02], [across, -0.012]),
            wayTo(hand, moved(hand, [held, 1], [way, 0.7])),
            way,
            0.032,
        );
    }

    /** A right hand under something thin, with the thumb on one side of it and two fingers on the other. */
    private pinch(hand: Point, held: Point): void {
        const up = squareTo(held, UP);
        const right = crossed(up, held);
        const at = (rise: number, aside: number, along: number): Point =>
            moved(hand, [up, rise], [right, aside], [held, along]);
        this.part("ball", at(-0.045, 0.008, -0.012), at(0.035, 0.008, -0.012), 0.075, { side: held, depth: 0.036 });
        if (!this.hasFingers) {
            return;
        }
        const fingers = [
            { along: 0.014, tip: at(PINCH, 0.009, 0.012) },
            { along: -0.004, tip: at(PINCH, 0.009, -0.006) },
            // The other two are curled up below it.
            { along: -0.022, tip: at(0.042, 0.004, -0.022) },
            { along: -0.038, tip: at(0.034, 0.004, -0.036) },
        ];
        for (const { along, tip } of fingers) {
            const knuckle = at(0.052 + Math.min(0, along) * 0.3, 0.032, along);
            this.part("limb", at(0.02, 0.02, along * 0.85), knuckle, 0.017);
            this.part("limb", knuckle, tip, 0.015);
        }
        const joint = at(0.036, -0.022, 0.006);
        this.part("limb", at(0, -0.008, -0.004), joint, 0.02);
        this.part("limb", joint, at(PINCH, -0.009, 0.003), 0.017);
    }

    /** A right hand with one finger out, and the others curled up. */
    private point(hand: Point, way: Point): void {
        const across = squareTo(way, UP);
        const right = crossed(across, way);
        this.part("ball", moved(hand, [way, -0.05]), moved(hand, [way, 0.036]), 0.072, { side: right, depth: 0.04 });
        if (!this.hasFingers) {
            return;
        }
        const knuckle = moved(hand, [way, 0.03], [right, -0.022], [across, 0.004]);
        const joint = moved(knuckle, [way, 0.04], [across, 0.004]);
        this.part("limb", knuckle, joint, 0.018);
        this.part("limb", joint, moved(hand, [way, POINTING]), 0.015);
        for (const aside of [-0.005, 0.012, 0.028]) {
            const root = moved(hand, [way, 0.03], [right, aside]);
            const bent = moved(root, [way, 0.022], [across, -0.012]);
            this.part("limb", root, bent, 0.018);
            this.part("limb", bent, moved(root, [way, -0.004], [across, -0.034]), 0.016);
        }
        const thumb = moved(hand, [right, -0.034], [across, -0.014]);
        this.part("limb", thumb, moved(thumb, [way, 0.036], [right, 0.022], [across, -0.012]), 0.018);
    }

    /** A right hand round what lies on its palm, with its fingers spread to take it or closed over it. */
    private cup(hand: Point, back: Point, along: Point, closed: number): void {
        // Toward the thumb, whichever way the palm is turned.
        const thumbward = crossed(along, back);
        const at = (ahead: number, aside: number, inward: number): Point =>
            moved(hand, [along, ahead], [thumbward, aside], [back, -inward]);
        this.part("ball", at(-0.05, 0, 0), at(0.045, 0, 0), 0.09, { side: thumbward, depth: 0.036 });
        if (!this.hasFingers) {
            return;
        }
        const mix = (open: number, shut: number): number => open + (shut - open) * closed;
        for (const aside of [-0.034, -0.012, 0.011, 0.033]) {
            const spread = aside * mix(1.3, 1.15);
            let [ahead, inward] = [0.034, 0];
            for (const { length, width, open, shut } of FINGER) {
                const turn = mix(open, shut);
                const from = at(ahead, spread, inward);
                ahead += length * Math.cos(turn);
                inward += length * Math.sin(turn);
                this.part("limb", from, at(ahead, spread, inward), width);
            }
        }
        const joint = at(mix(0.02, 0.014), mix(0.064, 0.085), mix(0.008, 0.02));
        this.part("limb", at(-0.02, 0.034, 0.004), joint, 0.021);
        this.part("limb", joint, at(mix(0.052, 0.01), mix(0.076, 0.062), mix(0.014, 0.08)), 0.018);
    }

    /** A hand that lies flat with the fingers spread, and the thumb up beside the cue. */
    private flatHand(hand: Point, { ahead, right }: Axes): void {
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

    private openHand(hand: Point, way: Point, side: Point): void {
        this.part("ball", moved(hand, [way, -0.045]), moved(hand, [way, 0.045]), 0.075, { side, depth: 0.035 });
        for (const along of [-0.025, -0.008, 0.009, 0.026]) {
            this.finger(moved(hand, [side, along], [way, 0.03]), way, way, 0.034);
        }
    }
}

/** A knee points between where the hips face and where the foot does. */
function kneeWay(ahead: Point, sole: Point): Point {
    return { x: ahead.x + sole.x, y: 0, z: ahead.z + sole.z };
}

/**
 * Where every part of a figure goes. It is the same whoever looks at it.
 * @param hasFingers False for somebody so far away that nobody could tell.
 */
export function buildFigure(
    {
        hips: wantedHips,
        chest: wantedChest,
        shoulders: wanted,
        head: wantedHead,
        gaze,
        hasArmsInSight = false,
        build,
        ...drawn
    }: FigureSketch,
    heading: number,
    hands: FigureHands,
    hasFingers = true,
): Figure {
    const { size, girth } = build ?? MANNEQUIN;
    const body = axesOf(headingVector(heading));
    const hips = moved(wantedHips, [UP, (size - 1) * wantedHips.y * onLegs(wantedHips, drawn)]);
    const spine = wayTo(hips, wantedChest);
    const chest = moved(hips, [spine, TORSO * size]);
    const shoulders = wayTo({ x: 0, y: 0, z: 0 }, wanted);
    const figure = new Assembly(shoulders, hasFingers, size);

    const [leftHip, rightHip] = hipJoints(hips, heading, size);
    const { leftSole = body.ahead, rightSole = body.ahead } = drawn;
    const leftLeg = figure.leg(leftHip, drawn.leftFoot, drawn.leftKnee ?? kneeWay(body.ahead, leftSole), leftSole);
    const rightLeg = figure.leg(
        rightHip,
        drawn.rightFoot,
        drawn.rightKnee ?? kneeWay(body.ahead, rightSole),
        rightSole,
    );
    figure.part("ball", moved(hips, [spine, -0.09]), moved(hips, [spine, 0.12]), 0.29, {
        side: body.right,
        depth: 0.2,
    });
    figure.joint(moved(hips, [spine, 0.14]), 0.19, true);
    figure.part("chest", moved(hips, [spine, 0.14]), moved(chest, [spine, 0.05]), 0.35, {
        depth: 0.22,
        isNearEyes: true,
    });
    const headWay = wayTo(chest, wantedHead);
    const head = moved(chest, [headWay, 0.2 * size]);
    figure.part("limb", moved(chest, [spine, 0.02]), head, 0.085, { isNearEyes: true, isJoint: true });
    const { ahead, right: headSide } = gaze === undefined ? body : axesOf(gaze);
    // The head stays upright, whatever the back does.
    const crown = wayTo(head, moved(head, [UP, 1], [ahead, 0.12]));
    figure.part("head", moved(head, [crown, -0.09]), moved(head, [crown, 0.15]), 0.16, {
        side: headSide,
        depth: 0.2,
        isNearEyes: true,
    });

    const eyes = moved(head, [ahead, 0.09 * size], [UP, 0.03 * size]);
    const inTheWayOf = hasArmsInSight ? null : eyes;
    const armAt = (side: 1 | -1, target: Point, elbow: Point, pose: HandPose): BodyFrame["arms"]["left"] => {
        const shoulder = moved(chest, [shoulders, side * (SHOULDER * size + girth / 3)]);
        const isFree = pose.kind === "open";
        // A free hand hangs from its own shoulder as a mannequin's would from its.
        const from = moved(wantedHips, [wayTo(wantedHips, wantedChest), TORSO], [shoulders, side * SHOULDER]);
        const hanging = moved(shoulder, [target, size], [from, -size], [body.right, (side * (girth * 2)) / 3]);
        const arm = figure.arm(shoulder, isFree ? hanging : target, elbow, inTheWayOf, isFree);
        figure.hand(arm, pose, body);
        return arm;
    };
    const rightArm = armAt(1, drawn.rightHand, drawn.rightElbow, hands.right);
    const leftArm = armAt(-1, drawn.leftHand, drawn.leftElbow, hands.left);
    const frame: BodyFrame = {
        size,
        hips,
        chest,
        pelvis: body.right,
        shoulders,
        head: { at: head, up: wayTo(head, moved(head, [UP, 1], [ahead, 0.04])), right: headSide },
        arms: { left: leftArm, right: rightArm },
        legs: { left: leftLeg, right: rightLeg },
    };
    return { parts: figure.parts, frame, eyes };
}

/** From 0 for somebody who sits to 1 for somebody whose legs hold them up as high as they are long. */
function onLegs(hips: Point, { leftFoot, rightFoot }: Pick<FigureSketch, "leftFoot" | "rightFoot">): number {
    const longest = Math.max(distance(hips, leftFoot), distance(hips, rightFoot)) / LEG;
    return Math.min(1, Math.max(0, (longest - SITTING) / (UPRIGHT - SITTING)));
}
