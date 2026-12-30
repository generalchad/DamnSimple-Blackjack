import { headingVector } from "../../casino/floor/FloorGeometry";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import { axesOf, FigureHands, HandPose } from "../figures/Skeleton";
import { between, lift, moved, Point, UP } from "../figures/Space";

/** What a player does with their right hand: put chips down, take them, knock for a card, or wave for no more. */
export type HandAct = "place" | "take" | "knock" | "wave";

/** Where somebody sits, on the plan of their table, and how high its felt is above the floor. All in metres. */
export interface SeatPlace {
    readonly place: FlatVector;
    readonly heading: number;
    readonly felt: number;
}

/** Where somebody's hands lie: ahead of their hips and to each side, and up from the felt. In metres. */
export interface HandRest {
    readonly ahead: number;
    readonly aside: number;
    readonly up: number;
}

interface Stop {
    /** In seconds from the start. */
    readonly at: number;
    /** How far from what the hand is for. */
    readonly up: number;
    readonly right?: number;
}

interface Motion {
    readonly stops: readonly Stop[];
    readonly pose: "grip" | "flat";
    /** How long the hand takes to go back. */
    readonly back: number;
}

const MOTIONS: Readonly<Record<HandAct, Motion>> = {
    place: {
        stops: [
            { at: 0.2, up: 0.1 },
            { at: 0.32, up: 0.035 },
            { at: 0.4, up: 0.035 },
        ],
        pose: "grip",
        back: 0.3,
    },
    take: {
        stops: [
            { at: 0.2, up: 0.08 },
            { at: 0.3, up: 0.03 },
            { at: 0.4, up: 0.09 },
        ],
        pose: "grip",
        back: 0.3,
    },
    knock: {
        stops: [
            { at: 0.18, up: 0.08 },
            { at: 0.26, up: 0.025 },
            { at: 0.36, up: 0.075 },
            { at: 0.44, up: 0.025 },
            { at: 0.52, up: 0.07 },
        ],
        pose: "flat",
        back: 0.28,
    },
    wave: {
        stops: [
            { at: 0.2, up: 0.06, right: 0.1 },
            { at: 0.36, up: 0.05, right: -0.12 },
            { at: 0.52, up: 0.05, right: 0.12 },
            { at: 0.64, up: 0.06 },
        ],
        pose: "flat",
        back: 0.28,
    },
};
/** Where the hands lie while they do nothing, from the hips of their owner. */
const REST: HandRest = { ahead: 0.27, aside: 0.19, up: 0.075 };

function ease(share: number): number {
    return share * share * (3 - 2 * share);
}

/** The hands of somebody at a table. They rest on its edge, and the right one does what is asked and comes back. */
export class SeatHands {
    private readonly resting: { readonly left: Point; readonly right: Point };
    private readonly ahead: FlatVector;
    private at: Point;
    private act: { readonly kind: HandAct; readonly from: Point; readonly target: Point; seconds: number } | null =
        null;

    /** @param isInstant Whether the player asked for less motion. Their hands then stay at rest. */
    constructor(
        { place, heading, felt }: SeatPlace,
        private readonly isInstant: () => boolean = () => false,
        { ahead: restAhead, aside, up }: HandRest = REST,
    ) {
        this.ahead = headingVector(heading);
        const { ahead, right } = axesOf(this.ahead);
        const rest = (side: number): Point =>
            moved(lift(place, felt), [ahead, restAhead], [right, side * aside], [UP, up]);
        this.resting = { left: rest(-1), right: rest(1) };
        this.at = this.resting.right;
    }

    /**
     * Starts something, in place of whatever the hand was doing.
     * @param target What it is for, on the felt.
     */
    public start(kind: HandAct, target: Point): void {
        if (!this.isInstant()) {
            this.act = { kind, from: this.at, target, seconds: 0 };
        }
    }

    public get isBusy(): boolean {
        return this.act !== null;
    }

    public step(seconds: number): void {
        const { act } = this;
        if (act === null) {
            return;
        }
        act.seconds += seconds;
        const { stops, back } = MOTIONS[act.kind];
        const { right } = axesOf(this.ahead);
        const places = [
            { at: 0, point: act.from },
            ...stops.map(({ at, up, right: aside = 0 }) => ({
                at,
                point: moved(act.target, [UP, up], [right, aside]),
            })),
            { at: stops.at(-1)!.at + back, point: this.resting.right },
        ];
        const next = places.findIndex(({ at }) => at > act.seconds);
        if (next < 0) {
            this.at = this.resting.right;
            this.act = null;
            return;
        }
        const [from, to] = [places[next - 1], places[next]];
        this.at = between(from.point, to.point, ease((act.seconds - from.at) / (to.at - from.at)));
    }

    public get places(): { readonly left: Point; readonly right: Point } {
        return { left: this.resting.left, right: this.at };
    }

    public get poses(): FigureHands {
        const flat: HandPose = { kind: "flat", way: this.ahead };
        const isGripping = this.act !== null && MOTIONS[this.act.kind].pose === "grip";
        return { left: flat, right: isGripping ? { kind: "grip", along: UP } : flat };
    }
}
