import type { FigureHands, HandPose } from "../figures/Skeleton";
import { handBehind } from "../figures/Skeleton";
import { between, moved, Point, wayTo } from "../figures/Space";
import { buttonTop, FRONT, leverTip, LEVER, OUT_OF_CONSOLE, PUSH_BUTTON } from "./CabinetLayout";

/** Where somebody sits at a slot machine, from the middle of its cabinet. In metres. */
export const SLOT_SEAT = { place: { x: 0, z: FRONT - 0.5 }, heading: 0 };

const LAP = { aside: 0.15, height: 0.86, ahead: 0.27 };
/** A finger comes down on a button from a little nearer to the player. */
const FINGER_WAY = wayTo({ x: 0, y: 0, z: 0 }, moved({ x: 0, y: 0, z: 0.62 }, [OUT_OF_CONSOLE, -1]));
/** How long a finger pushes a button, and how long the hand then waits over the buttons, in seconds. */
const PUSH_SECONDS = 0.18;
const WAIT_SECONDS = 0.9;
const HOVER = 0.045;
/** How quickly a free hand gets where it wants to be, as a share of the way each second. */
const QUICK = 17;
const CALM = 6;
/** How long a hand takes to close round the knob, and to go away from it. */
const GRASP_SECONDS = 0.14;
const LEAVE_SECONDS = 0.45;

type Side = "left" | "right";

interface FreeHand {
    at: Point;
    button: number;
    /** Since it pushed a button, or null for a hand that lies in the lap. */
    seconds: number | null;
}

const inLap = (side: Side): Point => ({
    x: side === "left" ? -LAP.aside : LAP.aside,
    y: LAP.height,
    z: SLOT_SEAT.place.z + LAP.ahead,
});

function ease(share: number): number {
    return share * share * (3 - 2 * share);
}

/** The hands of somebody at a slot machine. They lie in the lap, push buttons, and pull the handle. */
export class SlotArms {
    private readonly free: Record<Side, FreeHand> = {
        left: { at: inLap("left"), button: 0, seconds: null },
        right: { at: inLap("right"), button: 0, seconds: null },
    };
    /** From 0 for a right hand that has nothing to do with the handle to 1 for one that holds it. */
    private share = 0;
    private knob = leverTip(0);

    /** @param isInstant Whether the player asked for less motion. Their hands then stay at rest. */
    constructor(private readonly isInstant: () => boolean = () => false) {}

    /** Pushes a button with the hand that is nearer to it. */
    public push(button: number): void {
        if (!this.isInstant()) {
            Object.assign(this.free[button < PUSH_BUTTON.count / 2 ? "left" : "right"], { button, seconds: 0 });
        }
    }

    /** How far in a button is, from 0 to 1. */
    public depthOf(button: number): number {
        const isIn = Object.values(this.free).some(
            (hand) => hand.button === button && hand.seconds !== null && hand.seconds < PUSH_SECONDS,
        );
        return isIn ? 1 : 0;
    }

    /**
     * @param lever How far down the handle is, from 0 to 1.
     * @param isHolding Whether the right hand has it.
     */
    public step(seconds: number, lever: number, isHolding: boolean): void {
        for (const side of ["left", "right"] as const) {
            const hand = this.free[side];
            if (hand.seconds !== null) {
                hand.seconds += seconds;
                if (hand.seconds > PUSH_SECONDS + WAIT_SECONDS) {
                    hand.seconds = null;
                }
            }
            const goal = this.goalOf(side);
            const rate = hand.seconds === null ? CALM : QUICK;
            hand.at = between(hand.at, goal, 1 - Math.exp(-rate * seconds));
        }
        if (isHolding) {
            this.knob = leverTip(lever);
            this.share = this.isInstant() ? 0 : Math.min(1, this.share + seconds / GRASP_SECONDS);
        } else {
            // The hand goes home from where it let go, while the handle springs back without it.
            this.share = Math.max(0, this.share - seconds / LEAVE_SECONDS);
        }
    }

    private goalOf(side: Side): Point {
        const { button, seconds } = this.free[side];
        if (seconds === null) {
            return inLap(side);
        }
        const isIn = seconds < PUSH_SECONDS;
        const tip = isIn ? buttonTop(button, 1) : moved(buttonTop(button), [OUT_OF_CONSOLE, HOVER]);
        return handBehind(tip, FINGER_WAY);
    }

    public get places(): { readonly left: Point; readonly right: Point } {
        const { left, right } = this.free;
        return { left: left.at, right: between(right.at, this.knob, ease(this.share)) };
    }

    public get poses(): FigureHands {
        const pose = (side: Side): HandPose =>
            this.free[side].seconds === null
                ? { kind: "flat", way: { x: 0, z: 1 } }
                : { kind: "point", way: FINGER_WAY };
        const rod = wayTo(LEVER.hub, this.knob);
        return { left: pose("left"), right: this.share > 0.35 ? { kind: "grip", along: rod } : pose("right") };
    }
}
