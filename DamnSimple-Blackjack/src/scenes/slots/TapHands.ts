import { FigureHands, handBehind, HandPose } from "../figures/Skeleton";
import { between, moved, Point, wayTo } from "../figures/Space";
import { FRONT } from "./CabinetLayout";

/** Where somebody sits at a slot machine, from the middle of its place on the floor. In metres. */
export const SLOT_SEAT = { place: { x: 0, z: FRONT - 0.78 }, heading: 0 };

/** Something to press: its middle, and the way that it faces. */
export interface TapSpot {
    readonly at: Point;
    readonly out: Point;
}

const LAP = { aside: 0.15, height: 0.86, ahead: 0.27 };
/** How long a finger presses, and how long the hand then waits there, in seconds. */
export const PUSH_SECONDS = 0.18;
const WAIT_SECONDS = 0.9;
const HOVER = 0.045;
/** How quickly a hand gets where it wants to be, as a share of the way each second. */
const QUICK = 17;
const CALM = 6;
const NOWHERE: Point = { x: 0, y: 0, z: 0 };

export type Side = "left" | "right";
const SIDES: readonly Side[] = ["left", "right"];

interface Hand {
    at: Point;
    spot: TapSpot | null;
    /** Since it pressed the spot, in seconds. */
    seconds: number;
}

const inLap = (side: Side): Point => ({
    x: side === "left" ? -LAP.aside : LAP.aside,
    y: LAP.height,
    z: SLOT_SEAT.place.z + LAP.ahead,
});

/** A finger comes down on something from a little nearer to the player. */
function fingerWay({ out }: TapSpot): Point {
    return wayTo(NOWHERE, moved({ x: 0, y: 0, z: 0.62 }, [out, -1]));
}

/** The hands of somebody who sits at a machine and presses things on it. They lie in the lap until then. */
export class TapHands {
    private readonly hands: Record<Side, Hand> = {
        left: { at: inLap("left"), spot: null, seconds: 0 },
        right: { at: inLap("right"), spot: null, seconds: 0 },
    };

    /** @param isInstant Whether the player asked for less motion. Their hands then stay at rest. */
    constructor(private readonly isInstant: () => boolean = () => false) {}

    public tap(side: Side, spot: TapSpot): void {
        if (!this.isInstant()) {
            Object.assign(this.hands[side], { spot, seconds: 0 });
        }
    }

    public step(seconds: number): void {
        for (const side of SIDES) {
            const hand = this.hands[side];
            hand.seconds += seconds;
            if (hand.seconds > PUSH_SECONDS + WAIT_SECONDS) {
                hand.spot = null;
            }
            const rate = hand.spot === null ? CALM : QUICK;
            hand.at = between(hand.at, this.goalOf(side), 1 - Math.exp(-rate * seconds));
        }
    }

    private goalOf(side: Side): Point {
        const { spot, seconds } = this.hands[side];
        if (spot === null) {
            return inLap(side);
        }
        const tip = moved(spot.at, [spot.out, seconds < PUSH_SECONDS ? 0 : HOVER]);
        return handBehind(tip, fingerWay(spot));
    }

    public get places(): { readonly left: Point; readonly right: Point } {
        return { left: this.hands.left.at, right: this.hands.right.at };
    }

    public get poses(): FigureHands {
        const pose = (side: Side): HandPose => {
            const { spot } = this.hands[side];
            return spot === null ? { kind: "flat", way: { x: 0, z: 1 } } : { kind: "point", way: fingerWay(spot) };
        };
        return { left: pose("left"), right: pose("right") };
    }
}
