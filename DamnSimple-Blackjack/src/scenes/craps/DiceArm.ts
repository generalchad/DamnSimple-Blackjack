import type { FigureHands, HandPose } from "../figures/Skeleton";
import { axesOf } from "../figures/Skeleton";
import { between, dot, moved, Point, UP } from "../figures/Space";
import { HandAct, SeatHands } from "../seats/SeatHands";
import { CrapsPlace, onFelt, TOSS_WAY } from "./CrapsPlaces";
import { roomToWall } from "./CrapsShape";

/** From the point between the dice to the middle of the hand that holds them, in metres. */
const PALM = 0.045;
/** How long the hand takes to get to the dice, to lift them off the felt, and to go back to the rail, in seconds. */
const REACH_SECONDS = 0.17;
const LIFT_SECONDS = 0.2;
const BACK_SECONDS = 0.4;
/** After the dice have left it, the hand goes on this far in this time, and then stays there for a moment. */
const FOLLOW_THROUGH = { ahead: 0.2, up: 0.05, seconds: 0.13, stay: 0.3 };
/** The hand takes the dice from above, turns over with them on its palm, and turns back this fast after a throw. */
const PALM_DOWN_SECONDS = 0.22;
/** The fingers close round the dice as the hand gets to them, and fly open when it lets them go. */
const CLASP_SECONDS = 0.13;
const OPEN_SECONDS = 0.06;
/** Hands rest on the rail. */
const ON_RAIL = { ahead: 0.2, aside: 0.21, up: 0.285 };
/** How near the wall the point between the dice can be, in scene units. */
const NEAREST_WALL = 0.5;

/** A hand's way from where it usually holds the dice, in metres, as somebody who looks down the table sees it. */
export interface HandOffset {
    readonly right: number;
    /** Toward the end that the dice fly to. */
    readonly away: number;
}

const NO_OFFSET: HandOffset = { right: 0, away: 0 };

type Grip =
    | { readonly kind: "free" }
    | { readonly kind: "holding"; readonly seconds: number }
    | { readonly kind: "thrown"; readonly seconds: number; readonly from: Point }
    /** On its way back to the rail. */
    | { readonly kind: "leaving"; readonly seconds: number; readonly from: Point };

function ease(share: number): number {
    const inside = Math.min(1, Math.max(0, share));
    return inside * inside * (3 - 2 * inside);
}

/** The hands of somebody at a Craps table. They rest on the rail, move chips, and take the dice and throw them. */
export class DiceArm {
    private readonly hands: SeatHands;
    private grip: Grip = { kind: "free" };
    private offset = NO_OFFSET;

    /** @param isInstant Whether the player asked for less motion. */
    constructor(
        private readonly place: CrapsPlace,
        private readonly isInstant: () => boolean = () => false,
    ) {
        this.hands = new SeatHands(place, isInstant, ON_RAIL);
    }

    /** How long a hand that has just started takes until the dice are up and it can throw them, in seconds. */
    public static readonly READY_SECONDS = REACH_SECONDS + LIFT_SECONDS;

    /** Moves chips. A hand that has the dice does not. */
    public act(act: HandAct, target: Point): void {
        if (this.grip.kind !== "holding") {
            this.hands.start(act, target);
        }
    }

    public pickUp(): void {
        this.grip = { kind: "holding", seconds: this.isInstant() ? DiceArm.READY_SECONDS : 0 };
        this.offset = NO_OFFSET;
    }

    /** Moves the hand that has the dice. */
    public move(offset: HandOffset): void {
        this.offset = offset;
    }

    public throw(): void {
        this.grip = this.isInstant() ? { kind: "free" } : { kind: "thrown", seconds: 0, from: this.dicePoint };
    }

    public putBack(): void {
        if (this.grip.kind === "holding") {
            this.grip = this.isInstant() ? { kind: "free" } : { kind: "leaving", seconds: 0, from: this.dicePoint };
        }
    }

    public get isHolding(): boolean {
        return this.grip.kind === "holding";
    }

    /** Whether the dice are in the hand, which first has to get to them. */
    public get hasDice(): boolean {
        return this.grip.kind === "holding" && this.grip.seconds >= REACH_SECONDS;
    }

    /** Whether the hand is up and ready to throw. */
    public get isReady(): boolean {
        return this.grip.kind === "holding" && this.grip.seconds >= DiceArm.READY_SECONDS;
    }

    /** Whether they face the end that the dice fly to. */
    public get isTurned(): boolean {
        return this.grip.kind === "holding" || this.grip.kind === "thrown";
    }

    /** The point between the dice, for a hand that has them or has just let them go. */
    public get dicePoint(): Point {
        const { grip, place } = this;
        switch (grip.kind) {
            case "free":
                return place.grasp;
            case "holding":
                return between(place.grasp, this.shakenPoint, ease((grip.seconds - REACH_SECONDS) / LIFT_SECONDS));
            case "leaving":
                return grip.from;
            default: {
                const share = 1 - (1 - Math.min(1, grip.seconds / FOLLOW_THROUGH.seconds)) ** 2;
                return moved(grip.from, [TOSS_WAY, FOLLOW_THROUGH.ahead * share], [UP, FOLLOW_THROUGH.up * share]);
            }
        }
    }

    /** Where the hand shakes the dice. It stays over the felt. */
    private get shakenPoint(): Point {
        const { hold } = this.place;
        const { right, away } = this.offset;
        for (let share = 1; share > 0; share -= 0.1) {
            // To the right of somebody who looks to the left end is away from the player.
            const wanted = moved(hold, [TOSS_WAY, away * share], [{ x: 0, y: 0, z: -1 }, right * share]);
            if (roomToWall(onFelt(wanted)) > NEAREST_WALL) {
                return wanted;
            }
        }
        return hold;
    }

    /** How much of the way the right hand is from what it does with chips to what it does with dice. */
    private get share(): number {
        const { grip } = this;
        switch (grip.kind) {
            case "free":
                return 0;
            case "holding":
                return ease(grip.seconds / REACH_SECONDS);
            case "leaving":
                return 1 - ease(grip.seconds / BACK_SECONDS);
            default:
                return 1 - ease((grip.seconds - FOLLOW_THROUGH.stay) / BACK_SECONDS);
        }
    }

    /** The way from the dice to the back of the hand that has them: up from the felt, and below them in the air. */
    private get back(): Point {
        const { grip } = this;
        const over = (): number => {
            switch (grip.kind) {
                case "free":
                    return 0;
                case "holding":
                    return ease((grip.seconds - REACH_SECONDS) / LIFT_SECONDS);
                default:
                    return 1 - ease(grip.seconds / PALM_DOWN_SECONDS);
            }
        };
        const angle = over() * Math.PI;
        // It goes round the outside of the dice, as a right arm turns.
        const { right } = axesOf(TOSS_WAY);
        return moved({ x: 0, y: 0, z: 0 }, [UP, Math.cos(angle)], [right, Math.sin(angle)]);
    }

    /** The way from the dice point to the first die, which lies across the palm and turns over with the hand. */
    public get acrossPalm(): Point {
        const { right } = axesOf(TOSS_WAY);
        return moved({ x: 0, y: 0, z: 0 }, [right, this.back.y], [UP, -dot(this.back, right)]);
    }

    /** How far the fingers are closed round the dice, from 0 to 1. */
    private get clasp(): number {
        const { grip } = this;
        switch (grip.kind) {
            case "free":
                return 0;
            case "holding":
                return ease((grip.seconds - REACH_SECONDS) / CLASP_SECONDS);
            default:
                return 1 - ease(grip.seconds / OPEN_SECONDS);
        }
    }

    public step(seconds: number): void {
        this.hands.step(seconds);
        if (this.grip.kind === "free") {
            return;
        }
        this.grip = { ...this.grip, seconds: this.grip.seconds + seconds };
        if (this.grip.kind !== "holding" && this.share <= 0) {
            this.grip = { kind: "free" };
        }
    }

    public get places(): { readonly left: Point; readonly right: Point } {
        const { left, right } = this.hands.places;
        return { left, right: between(right, moved(this.dicePoint, [this.back, PALM]), this.share) };
    }

    public get poses(): FigureHands {
        const { grip } = this;
        const { left, right } = this.hands.poses;
        const pose = (): HandPose => {
            const isRound = grip.kind === "holding" || (grip.kind !== "free" && grip.seconds < PALM_DOWN_SECONDS);
            if (isRound) {
                return { kind: "cup", back: this.back, along: TOSS_WAY, closed: this.clasp };
            }
            return grip.kind === "thrown" ? { kind: "flat", way: TOSS_WAY } : right;
        };
        return { left, right: pose() };
    }
}
