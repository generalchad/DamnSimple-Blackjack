import { headingVector, turnBetween } from "../../casino/floor/FloorGeometry";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import { Footwork, PlacedFoot, Stand } from "./Footwork";
import { axesOf, FigureBuild, FigureHands, FigureJoints, FigureSketch, hipJoints, LEG } from "./Skeleton";
import { between, lift, moved, Point, UP } from "./Space";
import { Spring } from "./Springs";

/** What somebody wants their body to do. */
export interface BodyGoal {
    /** Where they stand or sit. The sketch goes wherever this goes. */
    readonly place: FlatVector;
    /** The way that their body faces. */
    readonly heading: number;
    readonly sketch: FigureSketch;
    /** A hand that holds something or lies on something is exactly where the sketch has it. An open one hangs. */
    readonly hands: FigureHands;
    readonly isSeated: boolean;
}

/** What their body does. */
export interface BodyMoment {
    readonly heading: number;
    readonly sketch: FigureSketch;
}

/** Gives a body its weight, or leaves it without. */
export type Enliven = (goal: BodyGoal) => BodyMoment;

/** Does what somebody wants at once. */
export const WEIGHTLESS: Enliven = ({ heading, sketch }) => ({ heading, sketch });

type Side = "left" | "right";
const SIDES: readonly Side[] = ["left", "right"];
const NOWHERE: Point = { x: 0, y: 0, z: 0 };

/** The springs above work in steps no longer than this, in seconds. */
const STEP = 1 / 60;
/** After a longer pause than this, such as in a hidden tab, there is no movement to carry on. */
const LONGEST_PAUSE = 0.5;
/** Nobody goes this far in one frame on foot, in metres. */
const JUMP = 1;

const HIPS = { stiffness: 15, damping: 0.95 };
const CHEST = { stiffness: 12, damping: 0.75 };
const HEAD = { stiffness: 14, damping: 0.8 };
const TURN = { stiffness: 11, damping: 0.85 };
const ARM = { stiffness: 16, damping: 0.6 };
/** A hand that takes hold of something gets there this quickly. */
const GRASP = 20;
/** How quickly the speed that the body feels follows the speed that it has. */
const FEEL = 22;

/** How far the shoulders go with each metre a second that somebody gains in a second, and with their speed. */
const LEAN = { push: 0.013, speed: 0.02, most: 0.13 };
/** The hips stay behind a little when the shoulders lead. */
const HIPS_BACK = 0.3;
const HEAD_AHEAD = 1.35;
/** Over the foot that bears the weight. */
const SWAY = 0.028;
/** The hips cannot turn farther than this away from where the player looks, in radians. */
const MOST_TWIST = 0.7;
/** Hips turn all the way into a sidestep from this speed on, in metres a second. */
const SIDESTEP = 1.2;
/** Going back farther than this beside each metre to the side, somebody turns their back to where they go. */
const BACKWARD = 0.2;
/** The shoulders turn against the hips by this much for each metre between the feet. */
const COUNTER = 0.35;
/** How far a hand swings with the opposite foot, and how a runner holds it. */
const SWING = { walk: 0.42, run: 0.36, up: 0.2, ahead: 0.1 };
/** How much a loose hand lags behind a change of speed. */
const HEAVY_HAND = 0.9;
const BOUNCE = 0.022;

const BREATH = { seconds: 4.3, height: 0.0035 };
/** Somebody who stands rests on one leg, and then on the other. */
const SHIFT = { seconds: 11, reach: 0.02 };

/** A turn about the upright through the middle of the floor. */
function turned(point: Point, angle: number): Point {
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
    return { x: point.x * cos + point.z * sin, y: point.y, z: point.z * cos - point.x * sin };
}

/**
 * Gives somebody's body its weight. It takes what they want to do, as a sketch of somebody who has no weight, and
 * works out what a body does then: it leans into a start and away from a stop, its feet stay where they are until it
 * takes a step, its hips turn after its eyes, and its arms swing and come to rest.
 */
export class LivingBody {
    private readonly hips = new Spring(NOWHERE, HIPS.stiffness, HIPS.damping);
    private readonly chest = new Spring(NOWHERE, CHEST.stiffness, CHEST.damping);
    private readonly head = new Spring(NOWHERE, HEAD.stiffness, HEAD.damping);
    private readonly arms: Readonly<Record<Side, Spring>> = {
        left: new Spring(NOWHERE, ARM.stiffness, ARM.damping),
        right: new Spring(NOWHERE, ARM.stiffness, ARM.damping),
    };
    /** How far a hand that took hold of something still is from it. Null while it hangs. */
    private readonly grasps: Record<Side, Spring | null> = { left: null, right: null };
    /** How far the hips are turned away from the heading, as the x of a spring. */
    private readonly twist = new Spring(NOWHERE, TURN.stiffness, TURN.damping);
    private feet: Footwork | null = null;
    /** The place, the heading and the goal of the last frame. */
    private last: BodyGoal | null = null;
    private velocity: Point = NOWHERE;
    private time: number;
    private hasRested = false;
    /** Whose body it is, or null for a mannequin's. */
    public build: FigureBuild | null = null;

    /**
     * @param isInstant True for somebody who asked for less motion. Their body does what they want at once.
     * @param seed Any number. People with different ones do not breathe together.
     */
    constructor(
        private readonly isInstant: () => boolean = () => false,
        seed = 0,
    ) {
        this.time = (seed * 1.73) % SHIFT.seconds;
    }

    /** Whether nothing about them moves but their breath. */
    public get isAtRest(): boolean {
        return this.hasRested;
    }

    /** Has them begin anew where they are next, after a time when nobody saw them. */
    public forget(): void {
        this.last = null;
    }

    public step(seconds: number, goal: BodyGoal): BodyMoment {
        const { heading, sketch } = this.move(seconds, goal);
        return { heading, sketch: this.build === null ? sketch : { ...sketch, build: this.build } };
    }

    private move(seconds: number, goal: BodyGoal): BodyMoment {
        const last = this.last;
        const way = last === null ? NOWHERE : offset(last.place, goal.place);
        if (last === null || this.isInstant() || seconds > LONGEST_PAUSE || Math.hypot(way.x, way.z) > JUMP) {
            this.settle(goal);
            return { heading: goal.heading, sketch: goal.sketch };
        }
        if (seconds > 0) {
            if (last.isSeated !== goal.isSeated) {
                // On the way to a stool or off it, the feet go along with the body.
                this.feet = null;
            }
            const steps = Math.ceil(seconds / STEP);
            const turn = turnBetween(last.heading, goal.heading);
            for (let step = 1; step <= steps; step++) {
                const share = step / steps;
                this.advance(seconds / steps, goal, {
                    place: between(lift(last.place, 0), lift(goal.place, 0), share),
                    heading: goal.heading - turn * (1 - share),
                    turn: turn / steps,
                    speed: { x: way.x / seconds, y: 0, z: way.z / seconds },
                });
            }
            this.last = goal;
        }
        return this.moment(goal);
    }

    private settle(goal: BodyGoal): void {
        const { sketch, place } = goal;
        const from = lift(place, 0);
        const relative = (point: Point): Point => moved(point, [from, -1]);
        this.hips.settle(relative(sketch.hips));
        this.chest.settle(relative(sketch.chest));
        this.head.settle(relative(sketch.head));
        this.arms.left.settle(relative(sketch.leftHand));
        this.arms.right.settle(relative(sketch.rightHand));
        this.grasps.left = this.grasps.right = null;
        this.twist.settle(NOWHERE);
        this.feet = goal.isSeated ? null : new Footwork(standOf(goal.sketch, goal.heading));
        this.velocity = NOWHERE;
        this.last = goal;
        this.hasRested = false;
    }

    private advance(
        seconds: number,
        goal: BodyGoal,
        now: { readonly place: Point; readonly heading: number; readonly turn: number; readonly speed: Point },
    ): void {
        const { sketch, hands, isSeated } = goal;
        const { place, heading } = now;
        this.time += seconds;
        const goalPlace = lift(goal.place, 0);
        /** From where they are, for a sketch that was made for where they will be at the end of the frame. */
        const relative = (point: Point): Point => moved(point, [goalPlace, -1]);
        const before = this.velocity;
        this.velocity = between(before, now.speed, 1 - Math.exp(-FEEL * seconds));
        const gain = moved(NOWHERE, [this.velocity, 1 / seconds], [before, -1 / seconds]);
        const lean = shortened(moved(NOWHERE, [gain, LEAN.push], [this.velocity, LEAN.speed]), LEAN.most);
        const { right } = axesOf(headingVector(heading));

        // The hips stay where they were when the eyes turn, and come after them.
        this.twist.at = { ...this.twist.at, x: clamp(this.twist.at.x - now.turn, MOST_TWIST) };
        this.twist.step({ ...NOWHERE, x: twistInto(this.velocity, heading) }, seconds);

        const breath = Math.sin((2 * Math.PI * this.time) / BREATH.seconds) * BREATH.height;
        let sway = isSeated ? 0 : Math.tanh(3 * Math.sin((2 * Math.PI * this.time) / SHIFT.seconds)) * SHIFT.reach;
        let highest = Number.POSITIVE_INFINITY;
        let bounce = 0;
        if (!isSeated) {
            const placed = (point: Point): Point => moved(relative(point), [place, 1]);
            const stand = standOf(
                { leftFoot: placed(sketch.leftFoot), rightFoot: placed(sketch.rightFoot) },
                heading + this.twist.at.x,
            );
            this.feet ??= new Footwork(stand);
            this.feet.step(seconds, stand, this.velocity);
            const speed = Math.hypot(this.velocity.x, this.velocity.z);
            sway = this.feet.bearing * SWAY * (1 - 0.5 * this.feet.running) + sway * Math.max(0, 1 - 3 * speed);
            highest = this.feet.highest(
                hipJoints(moved(place, [this.hips.at, 1]), heading + this.twist.at.x),
                LEG,
                this.velocity,
            );
            bounce = this.feet.bounce * BOUNCE;
        }
        const wantedHips = relative(sketch.hips);
        const hips = moved(wantedHips, [right, sway], [lean, -HIPS_BACK], [UP, bounce]);
        this.hips.step({ ...hips, y: Math.min(hips.y, highest) }, seconds);
        const sunk = this.hips.at.y - wantedHips.y;
        const over = moved(NOWHERE, [right, sway * 0.4], [UP, sunk]);
        this.chest.step(moved(relative(sketch.chest), [over, 1], [lean, 1], [UP, breath]), seconds);
        this.head.step(moved(relative(sketch.head), [over, 1], [lean, HEAD_AHEAD], [UP, breath]), seconds);

        const shoulders = moved(this.chest.at, [relative(sketch.chest), -1]);
        for (const side of SIDES) {
            const wanted = relative(side === "left" ? sketch.leftHand : sketch.rightHand);
            if (hands[side].kind === "open") {
                const swing = isSeated ? NOWHERE : this.swingOf(side, place, heading);
                const hanging = moved(turned(wanted, this.twist.at.x), [shoulders, 0.8], [swing, 1]);
                this.grasps[side] = null;
                this.arms[side].step(hanging, seconds, moved(NOWHERE, [gain, -HEAVY_HAND]));
            } else {
                const grasp = (this.grasps[side] ??= new Spring(moved(this.arms[side].at, [wanted, -1]), GRASP, 1));
                // When it lets go, it swings down from there.
                this.arms[side].settle(moved(wanted, [grasp.step(NOWHERE, seconds), 1]));
            }
        }
        this.hasRested =
            (isSeated || this.feet!.isStill) &&
            Math.hypot(this.velocity.x, this.velocity.z) < 0.01 &&
            this.twist.isAtRest(NOWHERE) &&
            SIDES.every((side) => this.grasps[side]?.isAtRest(NOWHERE) ?? true);
    }

    /** How far a hand is ahead of where it hangs, with the foot on the other side. */
    private swingOf(side: Side, place: Point, heading: number): Point {
        const { ahead } = axesOf(headingVector(heading));
        const { running } = this.feet!;
        const [left, right] = this.feet!.draw(
            hipJoints(moved(place, [this.hips.at, 1]), heading + this.twist.at.x),
            LEG,
        );
        const opposite = side === "left" ? right.ankle : left.ankle;
        const other = side === "left" ? left.ankle : right.ankle;
        const along = ((opposite.x - other.x) * ahead.x + (opposite.z - other.z) * ahead.z) / 2;
        const share = SWING.walk + (SWING.run - SWING.walk) * running;
        const forward = along * share;
        return moved(
            NOWHERE,
            [ahead, forward + SWING.ahead * running],
            [UP, SWING.up * running + 0.4 * Math.max(0, forward)],
        );
    }

    private moment({ place, heading, sketch, isSeated }: BodyGoal): BodyMoment {
        const from = lift(place, 0);
        const at = (spring: Spring): Point => moved(from, [spring.at, 1]);
        const facing = heading + this.twist.at.x;
        const hips = at(this.hips);
        const handAt = (side: Side, wanted: Point): Point => {
            const grasp = this.grasps[side];
            return grasp === null ? at(this.arms[side]) : moved(wanted, [grasp.at, 1]);
        };
        const joints = {
            ...sketch,
            hips,
            chest: at(this.chest),
            head: at(this.head),
            leftHand: handAt("left", sketch.leftHand),
            rightHand: handAt("right", sketch.rightHand),
            gaze: sketch.gaze ?? headingVector(heading),
        };
        if (isSeated) {
            return { heading: facing, sketch: joints };
        }
        const [left, right] = this.feet!.draw(hipJoints(hips, facing), LEG);
        const { ahead } = axesOf(headingVector(heading));
        const between = (left.ankle.x - right.ankle.x) * ahead.x + (left.ankle.z - right.ankle.z) * ahead.z;
        return {
            heading: facing,
            sketch: {
                ...joints,
                // The shoulders turn half as far behind the eyes as the hips, and against the legs.
                shoulders: turned(sketch.shoulders, this.twist.at.x / 2 - between * COUNTER),
                leftFoot: left.ankle,
                rightFoot: right.ankle,
                leftSole: soleOf(left),
                rightSole: soleOf(right),
            },
        };
    }
}

/** How far the hips turn away from the heading for a walk that way, because legs step ahead better than aside. */
function twistInto(velocity: Point, heading: number): number {
    const speed = Math.hypot(velocity.x, velocity.z);
    if (speed < 0.01) {
        return 0;
    }
    const { ahead, right } = axesOf(headingVector(heading));
    const along = velocity.x * ahead.x + velocity.z * ahead.z;
    const aside = velocity.x * right.x + velocity.z * right.z;
    const turn =
        along < -BACKWARD * Math.abs(aside) ? Math.atan2(-aside, -along) : Math.atan2(aside, Math.max(0, along));
    return clamp(turn, MOST_TWIST) * Math.min(1, speed / SIDESTEP);
}

function offset(from: FlatVector, to: FlatVector): Point {
    return { x: to.x - from.x, y: 0, z: to.z - from.z };
}

function standOf({ leftFoot, rightFoot }: Pick<FigureJoints, "leftFoot" | "rightFoot">, heading: number): Stand {
    return { left: leftFoot, right: rightFoot, heading };
}

/** The way from the heel to the toes. */
function soleOf({ yaw, pitch }: PlacedFoot): Point {
    const { ahead } = axesOf(headingVector(yaw));
    return moved(NOWHERE, [ahead, Math.cos(pitch)], [UP, -Math.sin(pitch)]);
}

function clamp(value: number, most: number): number {
    return Math.min(most, Math.max(-most, value));
}

/** A move that goes no farther than this, and gets there softly. */
function shortened(move: Point, most: number): Point {
    const size = Math.hypot(move.x, move.z);
    return size < 1e-9 ? NOWHERE : moved(NOWHERE, [move, (most * Math.tanh(size / most)) / size]);
}
