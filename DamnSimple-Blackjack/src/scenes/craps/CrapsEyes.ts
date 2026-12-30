import type { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import type { Vector } from "../../core/dice/DiceMotion";
import { EYE_HEIGHT, frameFelt } from "../components/FeltFraming";
import { sightFromAbove } from "../components/FeltView";
import { betweenSights, lookAtAll, lookFrom, ScreenEdges, Sight } from "../seats/Sight";
import { TableEyes } from "../seats/TableEyes";
import { ViewChoice } from "../seats/ViewChoice";
import { CRAPS_SIGHTS, CRAPS_VIEW, LANDING, LAYOUT_MIDDLE } from "./CrapsLayout";

/** What the player follows: the bets, the end of the table that somebody throws to, or the dice where they stop. */
export type CrapsFocus =
    { readonly on: "bets" } | { readonly on: "throw" } | { readonly on: "dice"; readonly dice: readonly Vector[] };

export interface CrapsLook {
    readonly focus: CrapsFocus;
    /** Whether the player has the dice or has just thrown them. They then look with their own eyes. */
    readonly isMine: boolean;
    /** Where the player's eyes are, facing the table and facing the end that the dice fly to. */
    readonly eyes: { readonly atTable: Vector; readonly atEnd: Vector };
    /** Where the player's hand shakes the dice. */
    readonly hand: Vector;
    readonly aspect: number;
    /** How much of the screen's height the buttons cover, from the bottom. */
    readonly coveredShare: number;
}

/** How long it takes to leave the view from above for the dice, or to go back, in seconds. */
const CHANGE_SECONDS = 0.5;
/** How quickly the eyes go from one thing to the next, as a share of the way each second. */
const FOLLOW = 6;
/** How much of the way to the dice a player leans to read them, and never sees less than this round them. */
const LEAN = 0.3;
const ROUND_DICE = 1;
/** How much of what is round the hand that holds the dice a player sees at least. */
const ROUND_HAND = 0.45;
/** How far above the dice somebody looks who sees the table from above. */
const OVER_DICE = 7;

const corners = ({ x, z, width, depth }: typeof LANDING, share: number): Vector[] =>
    [-1, 1].flatMap((side) =>
        [-1, 1].map((end) => ({ x: x + (end * width * share) / 2, y: 0, z: z + (side * depth * share) / 2 })),
    );

/** The eyes of a player at a Craps table: their own or the ones above it, and where they go while dice fly. */
export class CrapsEyes {
    public readonly table: TableEyes;
    /** How far somebody who looks from above has gone to the dice, from 0 to 1. */
    private share = 0;
    private special: Sight | null = null;
    private isOwnHeadSpecial = false;

    constructor(
        camera: UniversalCamera,
        private readonly isInstant: () => boolean,
    ) {
        this.table = new TableEyes(camera, new ViewChoice(), isInstant);
    }

    /** Whether the camera is so near the player's own head that it must not be drawn. */
    public get isInOwnHead(): boolean {
        return this.table.isInOwnHead || (this.isOwnHeadSpecial && this.share > 0.85);
    }

    public step(seconds: number, look: CrapsLook): void {
        const { focus, isMine, aspect, coveredShare } = look;
        const edges = { left: 0.02, right: 0.02, top: 0.13, bottom: coveredShare };
        const own = ownSight(look, edges);
        const above = sightFromAbove(frameFelt(CRAPS_VIEW, aspect, coveredShare));
        const base: Sight = { ...above, eye: { ...above.eye, x: LAYOUT_MIDDLE } };

        const isAway = focus.on !== "bets";
        const most = this.isInstant() ? 1 : seconds / CHANGE_SECONDS;
        this.share += Math.min(most, Math.max(-most, (isAway ? 1 : 0) - this.share));
        if (isAway) {
            const wanted = isMine ? own : overDice(focus);
            const follow = this.isInstant() || this.special === null ? 1 : 1 - Math.exp(-FOLLOW * seconds);
            this.special = this.special === null ? wanted : betweenSights(this.special, wanted, follow);
            this.isOwnHeadSpecial = isMine;
        } else if (this.share === 0) {
            this.special = null;
        }
        const eased = this.share * this.share * (3 - 2 * this.share);
        this.table.step(seconds, this.special === null ? base : betweenSights(base, this.special, eased), own);
    }

    public dispose(): void {
        this.table.dispose();
    }
}

function ownSight({ focus, eyes, hand, aspect, isMine }: CrapsLook, edges: ScreenEdges): Sight {
    switch (focus.on) {
        case "bets":
            return lookAtAll(eyes.atTable, CRAPS_SIGHTS, aspect, edges);
        case "throw":
            return isMine
                ? lookAtAll(eyes.atEnd, [...corners(LANDING, 0.8), ...roundHand(hand)], aspect, edges)
                : lookAtAll(eyes.atTable, corners(LANDING, 1), aspect, edges);
        case "dice": {
            const middle = middleOf(focus.dice);
            const from = isMine ? eyes.atEnd : eyes.atTable;
            const eye = {
                x: from.x + (middle.x - from.x) * LEAN,
                y: from.y,
                z: from.z + (middle.z - from.z) * LEAN,
            };
            const round = focus.dice.flatMap(({ x, z }) =>
                [-ROUND_DICE, ROUND_DICE].flatMap((side) => [
                    { x: x + side, y: 0, z },
                    { x, y: 0, z: z + side },
                ]),
            );
            return lookAtAll(eye, round, aspect, edges);
        }
    }
}

/** What a player sees of their own hand while it shakes the dice. */
function roundHand({ x, y, z }: Vector): Vector[] {
    return [-ROUND_HAND, ROUND_HAND].flatMap((side) => [
        { x: x + side, y, z },
        { x, y, z: z + side },
    ]);
}

function overDice(focus: CrapsFocus): Sight {
    const middle = focus.on === "dice" ? middleOf(focus.dice) : { x: LANDING.x, y: 0, z: LANDING.z };
    const height = focus.on === "dice" ? OVER_DICE : EYE_HEIGHT * 0.7;
    // Never straight down, or left and right would swap.
    return lookFrom({ x: middle.x, y: height, z: middle.z + 0.6 }, middle, 0.62);
}

function middleOf(dice: readonly Vector[]): Vector {
    const mean = (axis: "x" | "z"): number => dice.reduce((sum, die) => sum + die[axis], 0) / dice.length;
    return { x: mean("x"), y: 0, z: mean("z") };
}
