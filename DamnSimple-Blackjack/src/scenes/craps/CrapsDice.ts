import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { DieFace } from "../../core/dice/Dice";
import { DiePose, Rotation, sampleDieThrow, TableSpot, Vector } from "../../core/dice/DiceMotion";
import { DiceVisual, RED_DICE } from "../components/DiceVisual";
import { DIE_SIZE, dicePlaces, DiceToss, heldDice, sampleToss } from "./DiceToss";

/** How fast the dice turn the way that the hand turns them. After a fifteenth of a second they are most of the way. */
const FOLLOW_RATE = 18;
/** How fast they get to their places in the hand. */
const SETTLE_RATE = 40;
/** A die leaves the hand from wherever that is, turned some way or other, and takes this long to fly as planned. */
const TAKE_OFF_SECONDS = 0.16;
/** How the dice go back to the player who throws next: pushed along the felt, and over the chips on it. */
const RETURN = { seconds: 0.7, height: 0.55 };

type Faces = readonly [DieFace, DieFace];

type Motion =
    | { readonly kind: "lying"; readonly poses: readonly DiePose[] }
    | { readonly kind: "held"; readonly middle: Vector; readonly shaken: number; readonly way: Vector }
    | { readonly kind: "flying"; readonly toss: DiceToss; readonly from: readonly DiePose[]; readonly seconds: number }
    | {
          readonly kind: "returning";
          readonly from: readonly DiePose[];
          readonly to: readonly DiePose[];
          readonly seconds: number;
      };

/** The two dice of a Craps table: lying before a player, in somebody's hand, or on their way. */
export class CrapsDice {
    private readonly visual: DiceVisual;
    private motion: Motion;
    private shown: readonly DiePose[];

    /**
     * @param home Where the dice wait for the player who throws next.
     * @param faces What they show before the first throw.
     */
    constructor(
        felt: TransformNode,
        home: TableSpot,
        private faces: Faces,
    ) {
        this.visual = new DiceVisual(felt, faces.length, { size: DIE_SIZE, ...RED_DICE });
        this.shown = lyingAt(home, faces);
        this.motion = { kind: "lying", poses: this.shown };
        this.visual.show(this.shown);
    }

    /** Whether the dice are still on their way from a hand. */
    public get isFlying(): boolean {
        return this.motion.kind === "flying";
    }

    /** Where the dice lie, or will when they stop. */
    public get restingPlaces(): readonly Vector[] {
        const { motion } = this;
        const poses =
            motion.kind === "flying"
                ? sampleToss(motion.toss, 1)
                : motion.kind === "returning"
                  ? motion.to
                  : this.shown;
        return poses.map(({ position }) => position);
    }

    /**
     * Has the dice go with a hand.
     * @param middle The point between them.
     * @param shaken How far the hand has moved in all, which rattles them.
     * @param way The unit direction from there to the first die.
     */
    public hold(middle: Vector, shaken: number, way: Vector): void {
        this.motion = { kind: "held", middle, shaken, way };
    }

    public throw(toss: DiceToss, faces: Faces): void {
        this.faces = faces;
        this.motion = { kind: "flying", toss, from: this.shown, seconds: 0 };
    }

    /** Ends a throw at once. */
    public land(): void {
        if (this.motion.kind === "flying") {
            this.lie(sampleToss(this.motion.toss, 1));
        }
    }

    /** Sends the dice to where the next player picks them up. */
    public goTo(home: TableSpot): void {
        const to = lyingAt(home, this.faces);
        const { motion } = this;
        const goal = motion.kind === "returning" ? motion.to : motion.kind === "lying" ? motion.poses : null;
        if (goal === null || !areSamePlaces(goal, to)) {
            this.motion = { kind: "returning", from: this.shown, to, seconds: 0 };
        }
    }

    /** Lays the dice before a player with these faces up, as after a throw that nobody here saw. */
    public show(home: TableSpot, faces: Faces): void {
        this.faces = faces;
        this.lie(lyingAt(home, faces));
    }

    private lie(poses: readonly DiePose[]): void {
        this.motion = { kind: "lying", poses };
        this.shown = poses;
        this.visual.show(poses);
    }

    /** @param canMove Whether the player wants motion. Without it, the dice are at once where they belong. */
    public update(seconds: number, canMove: boolean): void {
        const { motion } = this;
        switch (motion.kind) {
            case "lying":
                return;
            case "held": {
                const share = canMove ? 1 - Math.exp(-FOLLOW_RATE * seconds) : 1;
                // They lie another way on the felt, and slip into their places as the fingers close.
                const kept = canMove ? Math.exp(-SETTLE_RATE * seconds) : 0;
                const last = middleOf(this.shown);
                this.shown = heldDice(motion.middle, motion.shaken, motion.way).map(({ position, rotation }, index) => {
                    const before = this.shown[index];
                    const settle = (axis: keyof Vector): number =>
                        position[axis] +
                        (before.position[axis] - last[axis] - position[axis] + motion.middle[axis]) * kept;
                    return {
                        position: { x: settle("x"), y: settle("y"), z: settle("z") },
                        rotation: turnToward(before.rotation, rotation, share),
                    };
                });
                break;
            }
            case "flying":
                this.fly(motion, motion.seconds + seconds);
                return;
            case "returning": {
                const time = (motion.seconds + seconds) / RETURN.seconds;
                if (time >= 1 || !canMove) {
                    this.lie(motion.to);
                    return;
                }
                this.motion = { ...motion, seconds: motion.seconds + seconds };
                const share = time * time * (3 - 2 * time);
                const height = RETURN.height * Math.sin(Math.PI * share);
                this.shown = motion.from.map((from, index) => between(from, motion.to[index], share, height));
            }
        }
        this.visual.show(this.shown);
    }

    private fly(motion: Motion & { kind: "flying" }, seconds: number): void {
        const { toss, from } = motion;
        if (seconds >= toss.seconds) {
            this.land();
            return;
        }
        this.motion = { ...motion, seconds };
        const takenOff = Math.min(1, seconds / TAKE_OFF_SECONDS);
        const start = sampleToss(toss, 0);
        this.shown = sampleToss(toss, seconds / toss.seconds).map(({ position, rotation }, index) => {
            // The plan starts where hands usually let go. This one did a little beside that.
            const mix = (axis: keyof Vector): number =>
                position[axis] + (from[index].position[axis] - start[index].position[axis]) * (1 - takenOff);
            return {
                position: { x: mix("x"), y: mix("y"), z: mix("z") },
                rotation: turnToward(from[index].rotation, rotation, takenOff),
            };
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

/** The point between two dice. */
function middleOf([one, other]: readonly DiePose[]): Vector {
    const half = (axis: keyof Vector): number => (one.position[axis] + other.position[axis]) / 2;
    return { x: half("x"), y: half("y"), z: half("z") };
}

function areSamePlaces(some: readonly DiePose[], others: readonly DiePose[]): boolean {
    return some.every(({ position: { x, z } }, index) => {
        const { position } = others[index];
        return Math.hypot(x - position.x, z - position.z) < 1e-6;
    });
}

function between(from: DiePose, to: DiePose, share: number, height: number): DiePose {
    const mix = (axis: keyof Vector): number => from.position[axis] + (to.position[axis] - from.position[axis]) * share;
    return {
        position: { x: mix("x"), y: mix("y") + height, z: mix("z") },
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
