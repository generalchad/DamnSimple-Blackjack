import type { FigureHands } from "../figures/Skeleton";
import { between, Point, wayTo } from "../figures/Space";
import { buttonTop, LEVER, leverTip, OUT_OF_CONSOLE, PUSH_BUTTON } from "./CabinetLayout";
import { PUSH_SECONDS, TapHands } from "./TapHands";

/** How long a hand takes to close round the knob, and to go away from it. */
const GRASP_SECONDS = 0.14;
const LEAVE_SECONDS = 0.45;

function ease(share: number): number {
    return share * share * (3 - 2 * share);
}

/** The hands of somebody at a mechanical slot machine. They push its buttons and pull its handle. */
export class SlotArms {
    private readonly hands: TapHands;
    /** How long each button still stays in, in seconds. */
    private readonly pushed: number[] = Array.from({ length: PUSH_BUTTON.count }, () => 0);
    /** From 0 for a right hand that has nothing to do with the handle to 1 for one that holds it. */
    private share = 0;
    private knob = leverTip(0);

    /** @param isInstant Whether the player asked for less motion. Their hands then stay at rest. */
    constructor(private readonly isInstant: () => boolean = () => false) {
        this.hands = new TapHands(isInstant);
    }

    /** Pushes a button with the hand that is nearer to it. */
    public push(button: number): void {
        this.pushed[button] = PUSH_SECONDS;
        const side = button < PUSH_BUTTON.count / 2 ? "left" : "right";
        this.hands.tap(side, { at: buttonTop(button, 1), out: OUT_OF_CONSOLE });
    }

    /** How far in a button is, from 0 to 1. */
    public depthOf(button: number): number {
        return this.pushed[button] > 0 ? 1 : 0;
    }

    /**
     * @param lever How far down the handle is, from 0 to 1.
     * @param isHolding Whether the right hand has it.
     */
    public step(seconds: number, lever: number, isHolding: boolean): void {
        this.hands.step(seconds);
        this.pushed.forEach((left, button) => (this.pushed[button] = Math.max(0, left - seconds)));
        if (isHolding) {
            this.knob = leverTip(lever);
            this.share = this.isInstant() ? 0 : Math.min(1, this.share + seconds / GRASP_SECONDS);
        } else {
            // The hand goes home from where it let go, while the handle springs back without it.
            this.share = Math.max(0, this.share - seconds / LEAVE_SECONDS);
        }
    }

    public get places(): { readonly left: Point; readonly right: Point } {
        const { left, right } = this.hands.places;
        return { left, right: between(right, this.knob, ease(this.share)) };
    }

    public get poses(): FigureHands {
        const { left, right } = this.hands.poses;
        const rod = wayTo(LEVER.hub, this.knob);
        return { left, right: this.share > 0.35 ? { kind: "grip", along: rod } : right };
    }
}
