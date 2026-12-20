import { Scene, KeyboardEventTypes, Nullable, Observer, Vector2 } from "@babylonjs/core";
import { Button, TextBlock, Control, Grid, Rectangle, Vector2WithInfo } from "@babylonjs/gui";
import { BaseUI } from "./BaseUI";
import { TableSession } from "../game/TableSession";
import { GameState } from "../game/GameState";
import { UI_IDEAL_HEIGHT, UI_IDEAL_WIDTH } from "../Constants";
import { Logger } from "../utils/Logger";
import { ActionButtonLayout, computeActionButtonLayout } from "./ActionButtonLayout";
import { Theme } from "./Theme";
import { ConfirmDialog, ConfirmDialogOptions } from "./factories/DialogFactory";

const ACTION_CONTENT_WIDTH = "88%";

interface ActionButtonView {
    button: Button;
    content: Grid;
    keyContainer: Rectangle;
    keyText: TextBlock;
    buttonText: TextBlock;
}

interface ActionButtonDescriptor {
    id:
        | "hitButton"
        | "standButton"
        | "doubleButton"
        | "splitButton"
        | "insuranceButton"
        | "declineInsuranceButton"
        | "leaveTableButton";
    name: string;
    initialText: string;
    key: string;
    background: string;
    textColor: string;
    borderColor: string;
    borderThickness: number;
    glowColor: string;
    glowBlur: number;
    action: () => void;
    instanceRef: (button: Button) => void;
}

export class GameActionUI extends BaseUI {
    private session: TableSession;
    private hitButton!: Button;
    private standButton!: Button;
    private doubleButton!: Button;
    private splitButton!: Button;
    private insuranceButton!: Button;
    private declineInsuranceButton!: Button;
    private leaveTableButton!: Button;
    private buttonViews: ActionButtonView[] = [];
    private layoutObserver: Nullable<Observer<Scene>> = null;
    private lastLayoutSignature = "";

    private onNewGameRequest: () => void;
    private originalHitAction: () => void;
    private originalStandAction: () => void;
    private originalDoubleAction: () => void;
    private originalSplitAction: () => void;
    private originalInsuranceAction: () => void;
    private originalDeclineInsuranceAction: () => void;
    private onChangeBetRequest: () => void;
    private onRequiresGlobalUpdate: () => void;
    private onLeaveTableRequest: () => void;
    private isAnimating: () => boolean;

    /**
     * Initializes a new instance of the GameActionUI class.
     *
     * @param scene - The Babylon.js scene object.
     * @param session - The table session providing game logic and state.
     * @param onNewGameRequest - Callback for starting a new game.
     * @param onRequiresGlobalUpdate - Callback for requesting a global update (e.g., UI refresh).
     * @param onLeaveTableRequest - Callback for leaving the table.
     * @param isAnimating - Callback returning whether a visual animation is in progress.
     * @remarks
     * This class manages the game action buttons
     * (Hit, Stand, Double, Split, Insurance, Decline Insurance, Leave).
     */
    constructor(
        scene: Scene,
        session: TableSession,
        onNewGameRequest: () => void,
        onRequiresGlobalUpdate: () => void,
        onLeaveTableRequest: () => void,
        isAnimating: () => boolean = () => false,
    ) {
        super(scene, "GameActionUI");
        this.session = session;
        this.onNewGameRequest = onNewGameRequest;
        this.onRequiresGlobalUpdate = onRequiresGlobalUpdate;
        this.onLeaveTableRequest = onLeaveTableRequest;
        this.isAnimating = isAnimating;

        this.originalHitAction = () => {
            if (!this.isGameBusy()) this.session.hit();
        };
        this.originalStandAction = () => {
            if (!this.isGameBusy()) this.session.stand();
        };
        this.originalDoubleAction = () => {
            if (!this.isGameBusy()) this.session.doubleDown();
        };
        this.originalSplitAction = () => {
            if (!this.isGameBusy()) this.session.split();
        };
        this.originalInsuranceAction = () => {
            if (!this.isGameBusy()) this.session.takeInsurance();
        };
        this.originalDeclineInsuranceAction = () => {
            if (!this.isGameBusy()) this.session.declineInsurance();
        };
        this.onChangeBetRequest = () => {
            Logger.debug("UI: 'Change Bet' action triggered");
            this.session.changeBet();
            setTimeout(() => this.onRequiresGlobalUpdate(), 0);
        };

        this.createVerticalActionButtons();
        this.setupKeyboardControls();
        this.update();
    }

    /**
     * Determines if the game is currently busy, meaning that the player cannot
     * perform any game actions (Hit, Stand, Double, Split, Insurance, Leave).
     * The game is considered busy if there is an animation in progress and the
     * game state is not GameOver, or if the game state is not PlayerTurn or
     * GameOver.
     *
     * @returns True if the game is busy, false otherwise.
     */
    private isGameBusy(): boolean {
        if (this.session.mode === "online" && this.session.isActionInProgress()) {
            Logger.debug("UI Action blocked: Server request in flight.");
            return true;
        }
        const isAnimating = this.isAnimating();

        const gameState = this.session.getGameState();
        // Allow actions during PlayerTurn, or specific actions during GameOver
        const canActPlayerTurn = gameState === GameState.PlayerTurn;
        const canActGameOver = gameState === GameState.GameOver;

        if (isAnimating && !canActGameOver) {
            // Animations block actions unless it's game over options
            Logger.debug("UI Action blocked: Animation in progress.");
            return true;
        }
        if (!canActPlayerTurn && !canActGameOver) {
            if (gameState !== GameState.Betting) {
                // Don't log for betting as no action buttons are shown
                Logger.debug(`UI Action blocked: Invalid state (${GameState[gameState]})`);
            }
            return true;
        }
        return false;
    }

    private createActionButton(descriptor: ActionButtonDescriptor): ActionButtonView {
        const { name, initialText, key, action } = descriptor;
        const button = Button.CreateSimpleButton(name, "");
        button.background = descriptor.background;
        button.disabledColor = descriptor.background;
        button.color = descriptor.borderColor;
        button.thickness = descriptor.borderThickness;
        button.fontFamily = Theme.fontFamily;
        button.shadowColor = descriptor.glowColor;
        button.shadowBlur = descriptor.glowBlur;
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

        const keyText = new TextBlock(`${name}KeyText`, key);
        keyText.color = Theme.color.page;
        keyText.fontFamily = Theme.fontFamily;
        keyText.fontWeight = "700";
        keyText.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        keyText.verticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
        keyContainer.addControl(keyText);

        const buttonText = new TextBlock(`${name}ActionText`, initialText);
        buttonText.color = descriptor.textColor;
        buttonText.fontFamily = Theme.displayFontFamily;
        buttonText.textWrapping = true;
        buttonText.height = "100%";
        buttonText.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        buttonText.textVerticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
        buttonText.verticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
        content.addControl(buttonText, 0, 2);

        button.addControl(content);
        button.onPointerUpObservable.add(action);
        this.guiTexture.addControl(button);
        return { button, content, keyContainer, keyText, buttonText };
    }

    /**
     * Creates and configures the vertical action menu for the game.
     */
    private createVerticalActionButtons(): void {
        const allButtons: ActionButtonDescriptor[] = [
            {
                id: "hitButton",
                name: "hitButton",
                initialText: "Hit",
                key: "W",
                background: Theme.color.accent,
                textColor: Theme.color.onAccent,
                borderColor: Theme.color.accent,
                borderThickness: 0,
                glowColor: Theme.color.glowAccent,
                glowBlur: 14,
                action: this.originalHitAction,
                instanceRef: (btn) => (this.hitButton = btn),
            },
            {
                id: "standButton",
                name: "standButton",
                initialText: "Stand",
                key: "S",
                background: Theme.color.danger,
                textColor: Theme.color.onDanger,
                borderColor: Theme.color.danger,
                borderThickness: 0,
                glowColor: Theme.color.shadow,
                glowBlur: 8,
                action: this.originalStandAction,
                instanceRef: (btn) => (this.standButton = btn),
            },
            {
                id: "doubleButton",
                name: "doubleButton",
                initialText: "Double",
                key: "A",
                background: Theme.color.mustard,
                textColor: Theme.color.onAccent,
                borderColor: Theme.color.mustard,
                borderThickness: 0,
                glowColor: Theme.color.shadow,
                glowBlur: 8,
                action: this.originalDoubleAction,
                instanceRef: (btn) => (this.doubleButton = btn),
            },
            {
                id: "splitButton",
                name: "splitButton",
                initialText: "Split",
                key: "E",
                background: Theme.color.neon,
                textColor: Theme.color.onNeon,
                borderColor: Theme.color.neon,
                borderThickness: 0,
                glowColor: Theme.color.glowNeon,
                glowBlur: 14,
                action: this.originalSplitAction,
                instanceRef: (btn) => (this.splitButton = btn),
            },
            {
                id: "insuranceButton",
                name: "insuranceButton",
                initialText: "Insurance",
                key: "F",
                background: Theme.color.surfaceRaised,
                textColor: Theme.color.text,
                borderColor: Theme.color.border,
                borderThickness: 2,
                glowColor: "transparent",
                glowBlur: 0,
                action: this.originalInsuranceAction,
                instanceRef: (btn) => (this.insuranceButton = btn),
            },
            {
                id: "declineInsuranceButton",
                name: "declineInsuranceButton",
                initialText: "Decline Ins.",
                key: "D",
                background: Theme.color.surfaceRaised,
                textColor: Theme.color.text,
                borderColor: Theme.color.border,
                borderThickness: 2,
                glowColor: "transparent",
                glowBlur: 0,
                action: this.originalDeclineInsuranceAction,
                instanceRef: (btn) => (this.declineInsuranceButton = btn),
            },
            {
                id: "leaveTableButton",
                name: "leaveButton",
                initialText: "Leave",
                key: "Q",
                background: Theme.color.surfaceRaised,
                textColor: Theme.color.textMuted,
                borderColor: Theme.color.border,
                borderThickness: 2,
                glowColor: "transparent",
                glowBlur: 0,
                action: this.onLeaveTableRequest,
                instanceRef: (btn) => (this.leaveTableButton = btn),
            },
        ];

        this.buttonViews = allButtons.map((desc) => {
            const view = this.createActionButton(desc);
            desc.instanceRef(view.button);
            return view;
        });

        this.syncLayout(true);
        this.layoutObserver = this.scene.onBeforeRenderObservable.add(() => this.syncLayout());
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

    private syncLayout(force = false): void {
        if (this.buttonViews.length === 0) {
            return;
        }
        const { width, height } = this.getViewportCssSize();
        const signature = `${Math.round(width)}x${Math.round(height)}@${Math.round(this.guiTexture.idealWidth)}`;
        if (!force && signature === this.lastLayoutSignature) {
            return;
        }
        this.lastLayoutSignature = signature;

        const layout: ActionButtonLayout = computeActionButtonLayout({
            viewportWidthCss: width,
            viewportHeightCss: height,
            idealWidth: this.guiTexture.idealWidth,
            buttonCount: this.buttonViews.length,
        });

        const keyCornerRadius = Math.round(layout.keyBadgeSize / 2);
        this.buttonViews.forEach((view, index) => {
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

    public override applyUIScale(scaleFactor: number): void {
        super.applyUIScale(scaleFactor);
        this.syncLayout(true);
    }

    public override dispose(): void {
        if (this.layoutObserver !== null) {
            this.scene.onBeforeRenderObservable.remove(this.layoutObserver);
            this.layoutObserver = null;
        }
        super.dispose();
    }

    /**
     * Listens for keyboard input and triggers the corresponding action button.
     *
     * Handles keydown events and checks if the game is busy and the game state is not GameOver.
     * If the game is not busy, it checks if the pressed key matches a keybind for an action button,
     * and if that button is visible and enabled, it simulates a pointer up event on the button.
     * Prevents the default browser behavior for the key press.
     *
     * Keybinds:
     * W: Hit
     * S: Stand
     * A: Double
     * E: Split
     * F: Insurance
     * D: Decline Insurance
     * Q: Leave Table
     */
    private setupKeyboardControls(): void {
        this.scene.onKeyboardObservable.add((kbInfo) => {
            if (kbInfo.type === KeyboardEventTypes.KEYDOWN) {
                const key = kbInfo.event.key.toLowerCase();
                if (this.session.mode === "online" && key === "q") {
                    if (this.leaveTableButton.isVisible && this.leaveTableButton.isEnabled) {
                        const dummyPointerInfo = new Vector2WithInfo(Vector2.Zero(), 0);
                        this.leaveTableButton.onPointerUpObservable.notifyObservers(dummyPointerInfo);
                        kbInfo.event.preventDefault();
                    }
                    return;
                }
                if (this.isGameBusy() && this.session.getGameState() !== GameState.GameOver) return;

                const dummyPointerInfo = new Vector2WithInfo(Vector2.Zero(), 0);

                switch (key) {
                    case "w":
                        if (this.hitButton.isVisible && this.hitButton.isEnabled) {
                            this.hitButton.onPointerUpObservable.notifyObservers(dummyPointerInfo);
                            kbInfo.event.preventDefault();
                        }
                        break;
                    case "s":
                        if (this.standButton.isVisible && this.standButton.isEnabled) {
                            this.standButton.onPointerUpObservable.notifyObservers(dummyPointerInfo);
                            kbInfo.event.preventDefault();
                        }
                        break;
                    case "a":
                        if (this.doubleButton.isVisible && this.doubleButton.isEnabled) {
                            this.doubleButton.onPointerUpObservable.notifyObservers(dummyPointerInfo);
                            kbInfo.event.preventDefault();
                        }
                        break;
                    case "e": // Split
                        if (this.splitButton.isVisible && this.splitButton.isEnabled) {
                            this.splitButton.onPointerUpObservable.notifyObservers(dummyPointerInfo);
                            kbInfo.event.preventDefault();
                        }
                        break;
                    case "f": // Insurance
                        if (this.insuranceButton.isVisible && this.insuranceButton.isEnabled) {
                            this.insuranceButton.onPointerUpObservable.notifyObservers(dummyPointerInfo);
                            kbInfo.event.preventDefault();
                        }
                        break;
                    case "d": // Decline Insurance
                        if (this.declineInsuranceButton.isVisible && this.declineInsuranceButton.isEnabled) {
                            this.declineInsuranceButton.onPointerUpObservable.notifyObservers(dummyPointerInfo);
                            kbInfo.event.preventDefault();
                        }
                        break;
                    case "q":
                        if (this.leaveTableButton.isVisible && this.leaveTableButton.isEnabled) {
                            this.leaveTableButton.onPointerUpObservable.notifyObservers(dummyPointerInfo);
                            kbInfo.event.preventDefault();
                        }
                        break;
                }
            }
        });
    }

    /**
     * Updates the visibility and enabled state of game action buttons based on the current game state.
     * @param isAnimating Flag indicating if a visual animation (deal, flip) is in progress.
     */
    public update(isAnimating: boolean = false): void {
        const gameState = this.session.getGameState();
        const activeHandInfo = this.session.getActivePlayerHandInfo();
        const isOnline = this.session.mode === "online";
        const onlineView = isOnline ? this.session.getOnlineTableView() : null;
        const onlineCanLeave = isOnline && onlineView !== null && onlineView.localSeatIndex !== null;
        const actionInProgress = isOnline && this.session.isActionInProgress();

        let showHit = false,
            showStand = false,
            showDouble = false,
            showSplit = false,
            showInsurance = false,
            showLeave = false;
        let hitText = "Hit";
        let standText = "Stand";
        const doubleText = "Double";
        const splitText = "Split";
        const insuranceText = "Insurance";
        let hitAction = this.originalHitAction;
        let standAction = this.originalStandAction;
        const doubleAction = this.originalDoubleAction;
        const splitAction = this.originalSplitAction;
        const insuranceAction = this.originalInsuranceAction;

        if (this.session.canHit()) {
            showHit = true;
            showStand = true;
            showDouble = this.session.canDoubleDown();
            showSplit = this.session.canSplit(); // Uses session.canSplit which checks active hand
            showInsurance = this.session.isInsuranceOfferOpen(); // Driven directly from open insurance offer state
            showLeave = true;
        } else if (isOnline && this.session.isInsuranceOfferOpen()) {
            // Online insurance decisions arrive before any active hand is assigned.
            showInsurance = true;
        } else if (gameState === GameState.GameOver) {
            if (!isOnline) {
                showHit = true; // "Same Bet"
                showStand = true; // "Change Bet"
                showDouble = false;
                showSplit = false;
                showInsurance = false;

                hitText = "Same Bet";
                standText = "Change Bet";
                hitAction = this.onNewGameRequest;
                standAction = this.onChangeBetRequest;
            }
            showLeave = true;
        } else if (gameState === GameState.Betting) {
            showLeave = true;
        }
        if (isOnline) {
            showLeave = onlineCanLeave;
        }

        this.hitButton.isVisible = showHit;
        this.standButton.isVisible = showStand;
        this.doubleButton.isVisible = showDouble;
        this.splitButton.isVisible = showSplit;
        this.insuranceButton.isVisible = showInsurance;
        this.declineInsuranceButton.isVisible = showInsurance;
        this.leaveTableButton.isVisible = showLeave;

        if (showHit) {
            this.updateButtonLabel(this.hitButton, hitText);
            this.updateButtonAction(this.hitButton, hitAction);
        }
        if (showStand) {
            this.updateButtonLabel(this.standButton, standText);
            this.updateButtonAction(this.standButton, standAction);
        }
        if (showDouble) {
            this.updateButtonLabel(this.doubleButton, doubleText);
            this.updateButtonAction(this.doubleButton, doubleAction);
        }
        if (showSplit) {
            this.updateButtonLabel(this.splitButton, splitText);
            this.updateButtonAction(this.splitButton, splitAction);
        }
        if (showInsurance) {
            this.updateButtonLabel(this.insuranceButton, insuranceText);
            this.updateButtonAction(this.insuranceButton, insuranceAction);
            this.updateButtonLabel(this.declineInsuranceButton, "Decline Ins.");
            this.updateButtonAction(this.declineInsuranceButton, this.originalDeclineInsuranceAction);
        }

        const enableActions =
            (!isAnimating || gameState === GameState.GameOver) &&
            (gameState === GameState.PlayerTurn || gameState === GameState.GameOver) &&
            !actionInProgress;

        if (gameState === GameState.PlayerTurn) {
            this.hitButton.isEnabled = enableActions && showHit && this.session.canHit();
            this.standButton.isEnabled = enableActions && showStand && this.session.canStand();

            this.doubleButton.isEnabled = !!(
                enableActions &&
                showDouble &&
                this.session.canDoubleDown() &&
                activeHandInfo &&
                activeHandInfo.canHit
            );
            this.splitButton.isEnabled = !!(
                enableActions &&
                showSplit &&
                this.session.canSplit() &&
                activeHandInfo &&
                activeHandInfo.canHit
            );

            this.insuranceButton.isEnabled = enableActions && showInsurance && this.session.canTakeInsurance();
            this.declineInsuranceButton.isEnabled =
                enableActions && showInsurance && this.session.canDeclineInsurance();
        } else if (gameState === GameState.GameOver) {
            // For "Same Bet" and "Change Bet", enabled state depends only on enableActions and visibility.
            this.hitButton.isEnabled = enableActions && showHit;
            this.standButton.isEnabled = enableActions && showStand;

            // Other action buttons are not applicable in GameOver.
            this.doubleButton.isEnabled = false;
            this.splitButton.isEnabled = false;
            this.insuranceButton.isEnabled = false;
            this.declineInsuranceButton.isEnabled = false;
        } else {
            // Betting, Initial, Dealing states - primary action buttons are disabled.
            this.hitButton.isEnabled = false;
            this.standButton.isEnabled = false;
            this.doubleButton.isEnabled = false;
            this.splitButton.isEnabled = false;
            this.insuranceButton.isEnabled = false;
            this.declineInsuranceButton.isEnabled = false;
        }

        // Online Leave stays available at every phase so a player can exit a hand or a stuck request.
        if (isOnline) {
            this.leaveTableButton.isEnabled = showLeave;
        } else {
            const canLeave =
                showLeave &&
                (gameState === GameState.Betting ||
                    gameState === GameState.GameOver ||
                    gameState === GameState.PlayerTurn);
            this.leaveTableButton.isEnabled = (!isAnimating || gameState === GameState.GameOver) && canLeave;
        }

        this.hitButton.alpha = this.hitButton.isEnabled ? 1.0 : 0.5;
        this.standButton.alpha = this.standButton.isEnabled ? 1.0 : 0.5;
        this.doubleButton.alpha = this.doubleButton.isEnabled ? 1.0 : 0.5;
        this.splitButton.alpha = this.splitButton.isEnabled ? 1.0 : 0.5;
        this.insuranceButton.alpha = this.insuranceButton.isEnabled ? 1.0 : 0.5;
        this.declineInsuranceButton.alpha = this.declineInsuranceButton.isEnabled ? 1.0 : 0.5;
        this.leaveTableButton.alpha = this.leaveTableButton.isEnabled ? 1.0 : 0.5;
    }

    /** Opens a confirmation dialog over this UI's texture. */
    public showConfirmDialog(options: ConfirmDialogOptions, onConfirm: () => void): void {
        ConfirmDialog.show(this.guiTexture, options, onConfirm);
    }

    /**
     * Updates the action associated with a game action button.
     * @param button The button to update.
     * @param action The new action to associate with the button.
     * @remarks
     * The existing action is cleared from the button's
     * `onPointerUpObservable` before adding the new action.
     * This ensures that there is never more than one action associated with a button.
     */
    private updateButtonAction(button: Button, action: () => void): void {
        button.onPointerUpObservable.clear();
        button.onPointerUpObservable.add(action);
    }

    /**
     * Safely updates the displayed label of a game action button.
     * @param button The button to update.
     * @param text The new text to display.
     * @remarks
     * This method searches for a TextBlock named `${button.name}ActionText` which is a child of a StackPanel named `${button.name}ContentStack`.
     * If either of these elements is not found, a warning is logged to the console and no change is made.
     * If the text is different from the existing text, it is updated.
     */
    private updateButtonLabel(button: Button, text: string): void {
        const contentStack = button.getChildByName(`${button.name}ContentStack`) as Grid;
        if (contentStack) {
            const textBlock = contentStack.getChildByName(`${button.name}ActionText`) as TextBlock;
            if (textBlock) {
                if (textBlock.text !== text) {
                    textBlock.text = text;
                }
            } else {
                Logger.warn(`Could not find ActionText for button ${button.name}`);
            }
        } else {
            Logger.warn(`Could not find ContentStack for button ${button.name}`);
        }
    }
}
