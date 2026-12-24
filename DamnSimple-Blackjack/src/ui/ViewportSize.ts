import { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { UI_IDEAL_HEIGHT, UI_IDEAL_WIDTH } from "../Constants";

/** The size of the game's canvas in CSS pixels, which is what a finger or a mouse measures by. */
export function viewportCssSize(engine: AbstractEngine): { width: number; height: number } {
    const canvas = engine.getRenderingCanvas();
    if (canvas && canvas.clientWidth > 0 && canvas.clientHeight > 0) {
        return { width: canvas.clientWidth, height: canvas.clientHeight };
    }
    const scaling = engine.getHardwareScalingLevel();
    const width = engine.getRenderWidth() * scaling;
    const height = engine.getRenderHeight() * scaling;
    if (width > 0 && height > 0) {
        return { width, height };
    }
    return { width: UI_IDEAL_WIDTH, height: UI_IDEAL_HEIGHT };
}
