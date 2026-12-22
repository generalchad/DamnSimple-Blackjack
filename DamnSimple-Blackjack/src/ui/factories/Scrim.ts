import { Scene } from "@babylonjs/core/scene";
import { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import { Theme } from "../Theme";

const FADE_IN_MS = 140;
const SETTLE_FROM_SCALE = 0.96;

/** A full-screen shade that dims the table and takes every click meant for what is under it. */
export function createScrim(name: string): Rectangle {
    const scrim = new Rectangle(name);
    scrim.width = 1.0;
    scrim.height = 1.0;
    scrim.thickness = 0;
    scrim.background = Theme.color.scrim;
    // Keeps clicks from the 3D table as well as from the panels below.
    scrim.isPointerBlocker = true;
    return scrim;
}

/** Fades the scrim in and lets its panel settle from slightly small, so it does not pop. */
export function fadeInOnScrim(scene: Scene, scrim: Rectangle, panel: Rectangle): void {
    const startedAt = performance.now();
    scrim.alpha = 0;
    const observer = scene.onBeforeRenderObservable.add(() => {
        const progress = Math.min(1, (performance.now() - startedAt) / FADE_IN_MS);
        const eased = 1 - (1 - progress) ** 3;
        scrim.alpha = eased;
        panel.scaleX = panel.scaleY = SETTLE_FROM_SCALE + (1 - SETTLE_FROM_SCALE) * eased;
        if (progress === 1) {
            scene.onBeforeRenderObservable.remove(observer);
        }
    });
    scrim.onDisposeObservable.addOnce(() => scene.onBeforeRenderObservable.remove(observer));
}
