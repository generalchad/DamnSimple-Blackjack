import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import type { FloorKit } from "../floor/FloorKit";
import type { CueBody } from "./CueBody";
import { CueMaterials, CueStick } from "./CueStick";
import { FigureActor, ShotReader } from "./FigureActor";
import { FigureState, poseFigure } from "./FigurePose";
import { Mannequins } from "../figures/Mannequins";

/** How somebody at the table is drawn: whole, without their head for their own eyes, or not at all. */
export type FigureShown = "whole" | "from-inside" | "hidden";

/** Somebody at the table, with their cue. */
export class CueFigure {
    public readonly meshes: readonly Mesh[];
    private readonly mannequin: Mannequins;
    private readonly cue: CueStick;
    private readonly actor: FigureActor;
    private state: FigureState | null = null;

    /** @param cloth How high the cloth is above the floor, in metres. */
    constructor(
        kit: FloorKit,
        private readonly seat: number,
        materials: CueMaterials,
        cloth: number,
        isInstant: () => boolean,
    ) {
        this.mannequin = new Mannequins(kit, "fine");
        this.cue = new CueStick(kit, materials);
        this.actor = new FigureActor(cloth, isInstant);
        this.meshes = [...this.mannequin.meshes, ...this.cue.meshes];
    }

    public get isDown(): boolean {
        return this.actor.isDown;
    }

    /** Where the figure is drawn, or null before it is. */
    public get place(): FlatVector | null {
        return this.state?.place ?? null;
    }

    /** @param ball The ball that they are about to hit, or null while it is not their shot. */
    public step(seconds: number, body: CueBody, ball: FlatVector | null, readShot: ShotReader): void {
        this.state = this.actor.step(seconds, body, ball, readShot);
    }

    public show(shown: FigureShown): void {
        if (shown === "hidden" || this.state === null) {
            this.mannequin.draw([]);
            this.cue.setShown(false);
            return;
        }
        const { parts, cue, rest } = poseFigure(this.state);
        this.mannequin.draw([{ parts, look: this.seat, isSeenFromInside: shown === "from-inside" }]);
        this.cue.setShown(true);
        this.cue.hold(cue, rest);
    }
}
