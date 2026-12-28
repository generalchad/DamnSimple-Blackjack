import type { DieFace } from "../../core/dice/Dice";
import { DiePose, Rotation, sampleDieThrow, TableSpot, Vector } from "../../core/dice/DiceMotion";
import { DIE_SIZE, DICE_HOME, dicePlaces, DiceToss, heldDice } from "./DiceToss";
import { DiceVisual, RED_DICE } from "../components/DiceVisual";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";

/** How fast the dice catch up with the hand. After a fifteenth of a second they are most of the way. */
const FOLLOW_RATE = 18;
/** A die leaves the hand turned some way or other, and takes this long to take up its own tumble. */
const TAKE_OFF_SECONDS = 0.16;

type Faces = readonly [DieFace, DieFace];

type Motion =
    | { readonly kind: "lying"; readonly poses: readonly DiePose[] }
    | { readonly kind: "held"; readonly hand: TableSpot; readonly shaken: number; readonly before: readonly DiePose[] }
    | { readonly kind: "flying"; readonly toss: DiceToss; readonly from: readonly DiePose[]; readonly seconds: number };

/** The two dice of a Craps table: lying in their lane, in the player's hand, or on their way. */
export class CrapsDice {
    private readonly visual: DiceVisual;
    private motion: Motion;
    private shown: readonly DiePose[];

    /** @param faces What the dice show before the first throw. */
    constructor(felt: TransformNode, faces: Faces) {
        this.visual = new DiceVisual(felt, faces.length, { size: DIE_SIZE, ...RED_DICE });
        this.shown = lyingAt(DICE_HOME, faces);
        this.motion = { kind: "lying", poses: this.shown };
        this.visual.show(this.shown);
    }

    /** Whether the dice are still on their way. */
    public get isFlying(): boolean {
        return this.motion.kind === "flying";
    }

    public pickUp(hand: TableSpot): void {
        this.motion = { kind: "held", hand, shaken: 0, before: this.restingPoses() };
    }

    /** Moves the hand that holds the dice, which rattles them. */
    public shake(hand: TableSpot, distance: number): void {
        if (this.motion.kind === "held") {
            this.motion = { ...this.motion, hand, shaken: this.motion.shaken + distance };
        }
    }

    /** Puts the dice back where they lay. */
    public putBack(): void {
        this.motion = { kind: "lying", poses: this.restingPoses() };
    }

    public throw(toss: DiceToss): void {
        this.motion = { kind: "flying", toss, from: this.shown, seconds: 0 };
    }

    /** Slides dice that lie where they were thrown back to where a hand picks them up. */
    public comeHome(faces: Faces): void {
        if (this.motion.kind === "lying" && this.motion.poses[0].position.z !== DICE_HOME.z) {
            this.motion = { kind: "lying", poses: lyingAt(DICE_HOME, faces) };
        }
    }

    /** Lays the dice in their lane with other faces up, as after a throw that nobody here saw. */
    public show(faces: Faces): void {
        this.motion = { kind: "lying", poses: lyingAt(DICE_HOME, faces) };
        this.shown = this.motion.poses;
        this.visual.show(this.shown);
    }

    /** Ends a throw at once. */
    public land(): void {
        this.motion = { kind: "lying", poses: this.restingPoses() };
        this.shown = this.motion.poses;
        this.visual.show(this.shown);
    }

    /** Where the dice lie, or will, if the hand leaves them alone. */
    private restingPoses(): readonly DiePose[] {
        switch (this.motion.kind) {
            case "lying":
                return this.motion.poses;
            case "held":
                return this.motion.before;
            case "flying":
                return this.motion.toss.dice.map((die) => sampleDieThrow(die, 1));
        }
    }

    /** @param canMove Whether the player wants motion. Without it, the dice are at once where they belong. */
    public update(seconds: number, canMove: boolean): void {
        if (this.motion.kind === "flying") {
            this.fly(this.motion, seconds);
            return;
        }
        const wanted =
            this.motion.kind === "lying" ? this.motion.poses : heldDice(this.motion.hand, this.motion.shaken);
        if (wanted !== this.shown) {
            const share = canMove ? 1 - Math.exp(-FOLLOW_RATE * seconds) : 1;
            this.shown = share === 1 ? wanted : this.shown.map((pose, index) => between(pose, wanted[index], share));
            this.visual.show(this.shown);
        }
    }

    private fly(motion: Motion & { kind: "flying" }, step: number): void {
        const { toss, from } = motion;
        const seconds = motion.seconds + step;
        if (seconds >= toss.seconds) {
            this.land();
            return;
        }
        this.motion = { ...motion, seconds };
        const takenOff = Math.min(1, seconds / TAKE_OFF_SECONDS);
        this.shown = toss.dice.map((die, index) => {
            const pose = sampleDieThrow(die, seconds / toss.seconds);
            return { ...pose, rotation: turnToward(from[index].rotation, pose.rotation, takenOff) };
        });
        this.visual.show(this.shown);
    }

    public dispose(): void {
        this.visual.dispose();
    }
}

/** Dice that lie side by side, turned a little so that they look dropped there. */
function lyingAt(spot: TableSpot, faces: Faces): readonly DiePose[] {
    return dicePlaces(spot).map((place, index) =>
        sampleDieThrow(
            {
                face: faces[index],
                from: place,
                rest: place,
                size: DIE_SIZE,
                dropHeight: 0,
                turns: 0,
                restYaw: index === 0 ? 0.2 : -0.35,
            },
            1,
        ),
    );
}

function between(from: DiePose, to: DiePose, share: number): DiePose {
    const mix = (axis: keyof Vector): number => from.position[axis] + (to.position[axis] - from.position[axis]) * share;
    return {
        position: { x: mix("x"), y: mix("y"), z: mix("z") },
        rotation: turnToward(from.rotation, to.rotation, share),
    };
}

/** Turns part of the way from one rotation to another, the short way round. */
function turnToward(from: Rotation, to: Rotation, share: number): Rotation {
    if (share >= 1) {
        return to;
    }
    const isFar = from.x * to.x + from.y * to.y + from.z * to.z + from.w * to.w < 0;
    const mix = (axis: keyof Rotation): number => from[axis] * (1 - share) + (isFar ? -to[axis] : to[axis]) * share;
    const [x, y, z, w] = [mix("x"), mix("y"), mix("z"), mix("w")];
    const length = Math.hypot(x, y, z, w) || 1;
    return { x: x / length, y: y / length, z: z / length, w: w / length };
}
