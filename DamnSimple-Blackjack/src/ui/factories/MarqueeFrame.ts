import { ICanvasRenderingContext } from "@babylonjs/core/Engines/ICanvas";
import { Observer } from "@babylonjs/core/Misc/observable";
import { Scene } from "@babylonjs/core/scene";
import { Nullable } from "@babylonjs/core/types";
import { Control } from "@babylonjs/gui/2D/controls/control";
import { prefersReducedMotion } from "../../utils/ReducedMotion";
import { paintLitBulbs, paintMarqueeBand } from "../MarqueeArt";
import { MARQUEE_FRAME, frameBulbCenters } from "../MarqueeFrameLayout";
import { WELCOME_SIGN, isBulbSetLit, marqueePhase } from "../WelcomeSignLayout";

/**
 * A chasing bulb border that fills its parent. It paints itself at whatever size the layout
 * gives it, because a dialog's height is only known once its text has wrapped.
 */
export class MarqueeFrame extends Control {
    private readonly startedAt = performance.now();
    private readonly isStill = prefersReducedMotion();
    private readonly frameObserver: Nullable<Observer<Scene>>;
    private paintedPhase = -1;

    constructor(
        name: string,
        private readonly scene: Nullable<Scene>,
    ) {
        super(name);
        this.isHitTestVisible = false;
        this.frameObserver = this.isStill
            ? null
            : (scene?.onBeforeRenderObservable.add(() => this.repaintOnStep()) ?? null);
    }

    public override _draw(context: ICanvasRenderingContext): void {
        // Babylon types only the calls it makes itself; in a browser this is the real 2D context.
        const ctx = context as unknown as CanvasRenderingContext2D;
        const scale = this.host.idealRatio;
        const { left, top } = this._currentMeasure;
        const width = this._currentMeasure.width / scale;
        const height = this._currentMeasure.height / scale;
        const elapsedMs = performance.now() - this.startedAt;
        this.paintedPhase = marqueePhase(elapsedMs);

        ctx.save();
        this._applyStates(context);
        ctx.translate(left, top);
        ctx.scale(scale, scale);
        paintMarqueeBand(ctx, width, height);
        const bulbs = frameBulbCenters(width, height);
        for (let phase = 0; phase < WELCOME_SIGN.marquee.phases; phase++) {
            if (isBulbSetLit(phase, elapsedMs, this.isStill)) {
                paintLitBulbs(ctx, bulbs, MARQUEE_FRAME.bulb.radius, phase);
            }
        }
        ctx.restore();
    }

    public override dispose(): void {
        this.scene?.onBeforeRenderObservable.remove(this.frameObserver);
        super.dispose();
    }

    private repaintOnStep(): void {
        if (marqueePhase(performance.now() - this.startedAt) !== this.paintedPhase) {
            this.markAsDirty();
        }
    }
}
