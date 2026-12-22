import { Observer } from "@babylonjs/core/Misc/observable";
import { Scene } from "@babylonjs/core/scene";
import { Nullable } from "@babylonjs/core/types";
import { AdvancedDynamicTexture } from "@babylonjs/gui/2D/advancedDynamicTexture";
import { Button } from "@babylonjs/gui/2D/controls/button";
import { Control } from "@babylonjs/gui/2D/controls/control";
import { Grid } from "@babylonjs/gui/2D/controls/grid";
import { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import { TextBlock } from "@babylonjs/gui/2D/controls/textBlock";
import { BaseUI } from "./BaseUI";
import { ActionTone, CasinoStationSession, StationActionDescriptor } from "../core/CasinoStationSession";
import { UI_IDEAL_HEIGHT, UI_IDEAL_WIDTH } from "../Constants";
import { Logger } from "../utils/Logger";
import { ActionButtonLayout, computeActionButtonLayout } from "./ActionButtonLayout";
import { Theme } from "./Theme";
import { KeyPress } from "./Shortcuts";

const ACTION_CONTENT_WIDTH = "88%";

const DISABLED_ALPHA = 0.5;

interface ActionButtonLook {
    background: string;
    text: string;
    border: string;
    borderThickness: number;
    glow: string;
    glowBlur: number;
}

/** How each tone is painted. */
const TONE_LOOKS: Record<ActionTone, ActionButtonLook> = {
    primary: {
        background: Theme.color.accent,
        text: Theme.color.onAccent,
        border: Theme.color.accent,
        borderThickness: 0,
        glow: Theme.color.glowAccent,
        glowBlur: 14,
    },
    danger: {
        background: Theme.color.danger,
        text: Theme.color.onDanger,
        border: Theme.color.danger,
        borderThickness: 0,
        glow: Theme.color.shadow,
        glowBlur: 8,
    },
    caution: {
        background: Theme.color.mustard,
        text: Theme.color.onAccent,
        border: Theme.color.mustard,
        borderThickness: 0,
        glow: Theme.color.shadow,
        glowBlur: 8,
    },
    special: {
        background: Theme.color.neon,
        text: Theme.color.onNeon,
        border: Theme.color.neon,
        borderThickness: 0,
        glow: Theme.color.glowNeon,
        glowBlur: 14,
    },
    neutral: {
        background: Theme.color.surfaceRaised,
        text: Theme.color.text,
        border: Theme.color.border,
        borderThickness: 2,
        glow: "transparent",
        glowBlur: 0,
    },
    quiet: {
        background: Theme.color.surfaceRaised,
        text: Theme.color.textMuted,
        border: Theme.color.border,
        borderThickness: 2,
        glow: "transparent",
        glowBlur: 0,
    },
};

/** A button on screen and the action it stood for when it was last drawn. */
interface ActionButtonView<Command extends string> {
    action: StationActionDescriptor<Command>;
    button: Button;
    content: Grid;
    keyContainer: Rectangle;
    keyText: TextBlock;
    buttonText: TextBlock;
}

/**
 * The column of action buttons on the right. The station describes the buttons, so any game
 * can use it. The control for an action is named after its id, such as `hitButton`.
 */
export class ActionColumnUI<Command extends string> extends BaseUI {
    private readonly station: CasinoStationSession<Command>;
    private readonly onAction: (command: Command) => void;
    private readonly isAnimating: () => boolean;
    private views: ActionButtonView<Command>[] = [];
    private layoutObserver: Nullable<Observer<Scene>> = null;
    private lastLayoutSignature = "";

    /**
     * @param guiRoot - The shared texture to draw on.
     * @param station - Describes the buttons.
     * @param onAction - Called with a button's command when it is pressed.
     * @param isAnimating - Whether cards or chips are still moving on the table.
     */
    constructor(
        guiRoot: AdvancedDynamicTexture,
        station: CasinoStationSession<Command>,
        onAction: (command: Command) => void,
        isAnimating: () => boolean = () => false,
    ) {
        super(guiRoot, "ActionColumnUI");
        this.station = station;
        this.onAction = onAction;
        this.isAnimating = isAnimating;

        this.update();
        this.layoutObserver = this.scene.onBeforeRenderObservable.add(() => this.syncLayout());
    }

    /**
     * Runs a button's command if the station still allows it. The table can move on between
     * drawing a button and pressing it, and a press must not turn into a different action.
     */
    private press(view: ActionButtonView<Command>): boolean {
        const { id, command } = view.action;
        const current = this.station.getActions(this.isAnimating()).find((action) => action.id === id);
        if (current?.command !== command || !current.isVisible || !current.isEnabled) {
            Logger.debug(`[ActionColumnUI] ${command} ignored: the table is busy or has moved on.`);
            return false;
        }
        this.onAction(command);
        return true;
    }

    private createActionButton(action: StationActionDescriptor<Command>): ActionButtonView<Command> {
        const name = `${action.id}Button`;
        const look = TONE_LOOKS[action.tone];
        const button = Button.CreateSimpleButton(name, "");
        button.background = look.background;
        button.disabledColor = look.background;
        button.color = look.border;
        button.thickness = look.borderThickness;
        button.fontFamily = Theme.fontFamily;
        button.shadowColor = look.glow;
        button.shadowBlur = look.glowBlur;
        button.shadowOffsetX = 0;
        button.shadowOffsetY = 0;
        button.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_RIGHT;
        button.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
        button.isVisible = false;

        const content = new Grid(`${name}ContentStack`);
        content.width = ACTION_CONTENT_WIDTH;
        content.height = "100%";
        content.addColumnDefinition(22, true);
        content.addColumnDefinition(8, true);
        content.addColumnDefinition(1);

        const keyContainer = new Rectangle(`${name}KeyRect`);
        keyContainer.background = Theme.color.text;
        keyContainer.color = Theme.color.text;
        keyContainer.thickness = 0;
        keyContainer.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        keyContainer.verticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
        content.addControl(keyContainer, 0, 0);

        const keyText = new TextBlock(`${name}KeyText`, action.key);
        keyText.color = Theme.color.page;
        keyText.fontFamily = Theme.fontFamily;
        keyText.fontWeight = "700";
        keyText.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        keyText.verticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
        keyContainer.addControl(keyText);

        const buttonText = new TextBlock(`${name}ActionText`, action.label);
        buttonText.color = look.text;
        buttonText.fontFamily = Theme.displayFontFamily;
        buttonText.textWrapping = true;
        buttonText.height = "100%";
        buttonText.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        buttonText.textVerticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
        buttonText.verticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
        content.addControl(buttonText, 0, 2);

        button.addControl(content);
        this.layer.addControl(button);
        const view = { action, button, content, keyContainer, keyText, buttonText };
        button.onPointerUpObservable.add(() => this.press(view));
        return view;
    }

    /** Replaces every button when the station offers a different set of them. */
    private rebuildButtons(actions: readonly StationActionDescriptor<Command>[]): void {
        this.views.forEach((view) => view.button.dispose());
        this.views = actions.map((action) => this.createActionButton(action));
        this.lastLayoutSignature = "";
        this.syncLayout();
    }

    private getViewportCssSize(): { width: number; height: number } {
        const canvas = this.engine.getRenderingCanvas();
        if (canvas && canvas.clientWidth > 0 && canvas.clientHeight > 0) {
            return { width: canvas.clientWidth, height: canvas.clientHeight };
        }
        const scaling = this.engine.getHardwareScalingLevel();
        const width = this.engine.getRenderWidth() * scaling;
        const height = this.engine.getRenderHeight() * scaling;
        if (width > 0 && height > 0) {
            return { width, height };
        }
        return { width: UI_IDEAL_WIDTH, height: UI_IDEAL_HEIGHT };
    }

    private syncLayout(): void {
        if (this.views.length === 0) {
            return;
        }
        const { width, height } = this.getViewportCssSize();
        const signature = `${Math.round(width)}x${Math.round(height)}@${Math.round(this.guiRoot.idealWidth)}`;
        if (signature === this.lastLayoutSignature) {
            return;
        }
        this.lastLayoutSignature = signature;

        const layout: ActionButtonLayout = computeActionButtonLayout({
            viewportWidthCss: width,
            viewportHeightCss: height,
            idealWidth: this.guiRoot.idealWidth,
            buttonCount: this.views.length,
        });

        const keyCornerRadius = Math.round(layout.keyBadgeSize / 2);
        this.views.forEach((view, index) => {
            view.button.width = `${layout.buttonWidth}px`;
            view.button.height = `${layout.buttonHeight}px`;
            view.button.cornerRadius = layout.cornerRadius;
            // Right-aligned controls move left for a negative offset; a positive one pushed the buttons off-screen.
            view.button.left = `-${layout.rightMargin}px`;
            view.button.top = `${layout.tops[index]}px`;
            view.content.setColumnDefinition(0, layout.keyBadgeSize, true);
            view.content.setColumnDefinition(1, layout.keyBadgeGap, true);
            view.keyContainer.width = `${layout.keyBadgeSize}px`;
            view.keyContainer.height = `${layout.keyBadgeSize}px`;
            view.keyContainer.cornerRadius = keyCornerRadius;
            view.keyText.fontSize = layout.keyFontSize;
            view.buttonText.fontSize = layout.actionFontSize;
        });
    }

    public override dispose(): void {
        if (this.layoutObserver !== null) {
            this.scene.onBeforeRenderObservable.remove(this.layoutObserver);
            this.layoutObserver = null;
        }
        super.dispose();
    }

    /** Presses the button whose shortcut this key is. Returns false when that button cannot be used now. */
    public handleKey(press: KeyPress): boolean {
        const key = press.key.toUpperCase();
        const view = this.views.find(({ action }) => action.isVisible && action.key === key);
        return view !== undefined && view.action.isEnabled && this.press(view);
    }

    /**
     * Shows the buttons as the station describes them now.
     * @param isAnimating Whether cards or chips are still moving on the table.
     */
    public update(isAnimating: boolean = false): void {
        const actions = this.station.getActions(isAnimating);
        const isSameSet =
            actions.length === this.views.length &&
            actions.every(({ id }, index) => id === this.views[index].action.id);
        if (!isSameSet) {
            this.rebuildButtons(actions);
        }
        this.views.forEach((view, index) => {
            const action = actions[index];
            view.action = action;
            view.buttonText.text = action.label;
            view.button.isVisible = action.isVisible;
            view.button.isEnabled = action.isEnabled;
            view.button.alpha = action.isEnabled ? 1 : DISABLED_ALPHA;
        });
    }
}
