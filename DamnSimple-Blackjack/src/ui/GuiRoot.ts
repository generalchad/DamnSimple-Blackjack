import { Scene } from "@babylonjs/core/scene";
import { AdvancedDynamicTexture } from "@babylonjs/gui/2D/advancedDynamicTexture";
import { UI_IDEAL_WIDTH, UI_IDEAL_HEIGHT } from "../Constants";

/**
 * Creates the one screen-sized texture that a scene's panels share. Each such texture costs a canvas
 * and a GPU copy as large as the screen, so panels add a layer to it rather than making their own.
 */
export function createGuiRoot(scene: Scene, name: string): AdvancedDynamicTexture {
    const root = AdvancedDynamicTexture.CreateFullscreenUI(name, true, scene);
    // Sizes are scaled from the ideal dimensions; the texture itself keeps the screen's resolution.
    root.renderAtIdealSize = false;
    setGuiRootScale(root, 1);
    return root;
}

/** Makes everything on the root larger or smaller: a smaller ideal space makes each control fill more of it. */
export function setGuiRootScale(root: AdvancedDynamicTexture, scaleFactor: number): void {
    root.idealWidth = UI_IDEAL_WIDTH / scaleFactor;
    root.idealHeight = UI_IDEAL_HEIGHT / scaleFactor;
}

/**
 * Redraws the whole root on the next frame. Babylon redraws only around the controls that changed,
 * and leaves behind the glow of a control that was hidden.
 */
export function redrawGuiRoot(root: AdvancedDynamicTexture): void {
    const { width, height } = root.getSize();
    root.invalidateRect(0, 0, width - 1, height - 1);
    root.markAsDirty();
}
