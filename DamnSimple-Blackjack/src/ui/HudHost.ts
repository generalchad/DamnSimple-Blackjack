import { Scene } from "@babylonjs/core/scene";
import { AdvancedDynamicTexture } from "@babylonjs/gui/2D/advancedDynamicTexture";
import { ConfirmDialog } from "./factories/DialogFactory";
import { createGuiRoot, redrawGuiRoot, setGuiRootScale } from "./GuiRoot";
import { SettingsOptions, SettingsUI } from "./SettingsUI";
import { belongsToFocused, isShortcutPress, KeyPress } from "./Shortcuts";
import { TableMessage } from "./StatusStrip";

/** The panels of the table a player is at. */
export interface HudStation {
    /** Returns true if the key did something. */
    handleKey(press: KeyPress): boolean;
    /** What Settings repeats above its panel, or null when there is nothing to show. */
    getTableMessage(): TableMessage | null;
    applyUIScale(scaleFactor: number): void;
}

/**
 * Holds everything drawn over the 3D view, for as long as the game runs. Tables come and go on its one
 * screen-sized texture; Settings and confirmations open above whichever table is there.
 */
export class HudHost {
    public readonly root: AdvancedDynamicTexture;
    private station: HudStation | null = null;
    /** Null while Settings is closed. */
    private settingsUI: SettingsUI | null = null;
    private scaleFactor = 1;
    private isVisible = true;

    constructor(scene: Scene) {
        this.root = createGuiRoot(scene, "HUD");
        // On the window, so shortcuts work before the player has clicked the table.
        window.addEventListener("keydown", this.onKeyDown);
    }

    /** Gives a table's panels the keyboard and the UI scale. Create the panels on `root` first. */
    public attach(station: HudStation): void {
        this.station = station;
        station.applyUIScale(this.scaleFactor);
    }

    /** Lets go of a table that is about to remove its panels, and closes what was open above it. */
    public detach(): void {
        this.closeSettings();
        ConfirmDialog.dismissAll();
        this.station = null;
        this.setVisible(true);
        redrawGuiRoot(this.root);
    }

    /** Offers a key to Settings or else the table, unless a dialog or a focused field should have it. */
    private readonly onKeyDown = (event: KeyboardEvent): void => {
        if (
            !this.isVisible ||
            event.defaultPrevented ||
            !isShortcutPress(event) ||
            belongsToFocused(event, document.activeElement as HTMLElement | null) ||
            // Settings takes its own keys below.
            ConfirmDialog.isOpen() ||
            document.querySelector('[aria-modal="true"]') !== null
        ) {
            return;
        }
        // Settings covers the table, so the table's keys wait until it closes.
        if ((this.settingsUI ?? this.station)?.handleKey(event)) {
            event.preventDefault();
        }
    };

    /** Opens Settings over the table, which carries on underneath. */
    public openSettings(options: SettingsOptions): void {
        if (this.settingsUI !== null) {
            return;
        }
        this.settingsUI = new SettingsUI(
            this.root,
            options,
            () => this.station?.getTableMessage() ?? null,
            () => this.closeSettings(),
        );
    }

    private closeSettings(): void {
        this.settingsUI?.dispose();
        this.settingsUI = null;
    }

    /** Shows the table's latest message in Settings, if it is open. */
    public update(): void {
        this.settingsUI?.update();
    }

    public applyUIScale(scaleFactor: number): void {
        this.scaleFactor = scaleFactor;
        setGuiRootScale(this.root, scaleFactor);
        this.station?.applyUIScale(scaleFactor);
    }

    /** Hides everything, keys included, or shows it again. */
    public setVisible(visible: boolean): void {
        this.isVisible = visible;
        this.root.rootContainer.isVisible = visible;
    }
}
