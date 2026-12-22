// src/ui/baseui-ts
import { Engine } from "@babylonjs/core/Engines/engine";
import { Scene } from "@babylonjs/core/scene";
import { AdvancedDynamicTexture } from "@babylonjs/gui/2D/advancedDynamicTexture";
import { Container } from "@babylonjs/gui/2D/controls/container";
import { Logger } from "../utils/Logger";

/** A panel, or a group of them, on its own layer of the shared GUI root. Later layers draw over earlier ones. */
export abstract class BaseUI {
    protected readonly scene: Scene;
    protected readonly engine: Engine;
    protected readonly guiRoot: AdvancedDynamicTexture;
    /** Covers the whole screen and holds this UI's controls. */
    protected readonly layer: Container;
    protected readonly name: string;

    /**
     * @param guiRoot - The shared texture to add this UI's layer to. Its owner scales and disposes it.
     * @param name - The name for the UI, used for its layer and in logs.
     */
    protected constructor(guiRoot: AdvancedDynamicTexture, name: string) {
        const scene = guiRoot.getScene();
        if (scene === null) {
            throw new Error(`[${name}] The GUI root has no scene.`);
        }
        this.scene = scene;
        this.engine = scene.getEngine() as Engine;
        this.guiRoot = guiRoot;
        this.name = name;

        this.layer = new Container(`${name}_layer`);
        // Only the controls take clicks. The gaps between them belong to the layers and the table below.
        this.layer.isHitTestVisible = false;
        guiRoot.addControl(this.layer);
        Logger.debug(`Initialized ${this.name}.`);
    }

    /**
     * Abstract method to update the UI state, optionally indicating if an animation is in progress.
     * Implementing classes should override this method to update the UI state based on the game state
     * and the animation status.
     * @param isAnimating When true, the UI should consider that a visual animation is in progress.
     * @returns void
     */
    public abstract update(isAnimating?: boolean): void;

    /** Removes this UI's layer and its controls. The shared root stays. */
    public dispose(): void {
        Logger.debug(`Disposing ${this.name}`);
        this.layer.dispose();
    }
}
