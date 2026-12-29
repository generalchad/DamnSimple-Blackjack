import { Control } from "@babylonjs/gui/2D/controls/control";
import { Ellipse } from "@babylonjs/gui/2D/controls/ellipse";
import { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import type { BoardCommand } from "./MatchView";
import { Theme } from "./Theme";

/** The parts of the strip, as shares of its height: the ball on top, the cue under it, and how far a whole pull goes. */
const BALL_SPACE = 0.17;
const CUE_LENGTH = 0.5;
const WHOLE_PULL = 0.32;
const CUE_THICKNESS = 0.3;

/** A small cue under a ball at the side of the screen. Pull it down and push it up through the ball to shoot. */
export class StrokeStrip {
    public readonly root = new Rectangle("strokeStrip");
    private readonly ball = new Ellipse("strokeBall");
    private readonly cue = new Rectangle("strokeCue");
    private isHeld = false;
    private heightPx = 1;
    private pulled = 0;

    constructor(run: (command: BoardCommand) => void) {
        const { root, ball, cue } = this;
        root.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_RIGHT;
        root.background = Theme.color.surface;
        root.color = Theme.color.brass;
        root.thickness = 3;
        root.isPointerBlocker = true;
        root.isVisible = false;
        ball.background = Theme.color.text;
        ball.thickness = 0;
        cue.background = "#E3C48F";
        cue.color = Theme.color.signRed;
        cue.thickness = 2;
        for (const part of [ball, cue]) {
            part.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
            part.isHitTestVisible = false;
            root.addControl(part);
        }

        // As shares of the strip's height, whatever the size of the screen.
        const heightAt = (y: number): number => y / Math.max(1, root.heightInPixels);
        root.onPointerDownObservable.add(({ y }) => {
            this.isHeld = true;
            run({ action: "grip", y: heightAt(y), wholePull: WHOLE_PULL, timeMs: performance.now() });
        });
        root.onPointerMoveObservable.add(({ y }) => {
            if (this.isHeld) {
                run({ action: "stroke", y: heightAt(y), timeMs: performance.now() });
            }
        });
        root.onPointerUpObservable.add(() => {
            if (this.isHeld) {
                this.isHeld = false;
                run({ action: "ungrip" });
            }
        });
    }

    public fit(widthPx: number, heightPx: number, rightPx: number): void {
        const { root, ball, cue } = this;
        this.heightPx = heightPx;
        root.width = `${widthPx}px`;
        root.height = `${heightPx}px`;
        root.left = `${-rightPx}px`;
        root.cornerRadius = widthPx / 3;
        const size = Math.min(widthPx * 0.6, heightPx * (BALL_SPACE - 0.04));
        ball.width = ball.height = `${size}px`;
        ball.top = `${heightPx * BALL_SPACE - size}px`;
        cue.width = `${widthPx * CUE_THICKNESS}px`;
        cue.height = `${heightPx * CUE_LENGTH}px`;
        cue.cornerRadius = widthPx * CUE_THICKNESS * 0.4;
        this.place();
    }

    /** @param pull How far the cue is pulled back, from 0 to 1, or null when there is nothing to shoot. */
    public show(pull: number | null): void {
        this.root.isVisible = pull !== null;
        if (pull === null) {
            this.isHeld = false;
        }
        this.pulled = pull ?? 0;
        this.place();
    }

    private place(): void {
        this.cue.top = `${this.heightPx * (BALL_SPACE + 0.01 + this.pulled * WHOLE_PULL)}px`;
    }
}
