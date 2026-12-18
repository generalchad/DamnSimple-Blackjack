import { Scene, KeyboardEventTypes, Vector2 } from "@babylonjs/core";
import { Button, TextBlock, Control, Grid, Rectangle, Vector2WithInfo } from "@babylonjs/gui";
import { BaseUI } from "./BaseUI";
import { BlackjackGame } from "../game/BlackjackGame";
import { GameState } from "../game/GameState";
import { Constants } from "../Constants";
import { Logger } from "../utils/Logger";
import { Theme } from "./Theme";

const BUTTON_WIDTH = "156px";
const BUTTON_HEIGHT_PX = 46;
const BUTTON_SPACING_PX = 8;
const KEY_BADGE_SIZE_PX = 22;
const KEY_BADGE_GAP_PX = 8;
const ACTION_FONT_SIZE = 16;
const KEY_FONT_SIZE = 11;
const ACTION_CONTENT_WIDTH = "88%";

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
    private game: BlackjackGame;
    private hitButton!: Button;
    private standButton!: Button;
    private doubleButton!: Button;
    private splitButton!: Button;
    private insuranceButton!: Button;
    private declineInsuranceButton!: Button;
    private leaveTableButton!: Button;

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
     * @param game - The BlackjackGame instance providing game logic and state.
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
        game: BlackjackGame,
        onNewGameRequest: () => void,
        onRequiresGlobalUpdate: () => void,
        onLeaveTableRequest: () => void,
        isAnimating: () => boolean = () => false,
    ) {
        super(scene, "GameActionUI");
        this.game = game;
        this.onNewGameRequest = onNewGameRequest;
        this.onRequiresGlobalUpdate = onRequiresGlobalUpdate;
        this.onLeaveTableRequest = onLeaveTableRequest;
        this.isAnimating = isAnimating;

        this.originalHitAction = () => {
            if (!this.isGameBusy()) this.game.playerHit();
        };
        this.originalStandAction = () => {
            if (!this.isGameBusy()) this.game.playerStand();
        };
        this.originalDoubleAction = () => {
            if (!this.isGameBusy()) this.game.doubleDown();
        };
        this.originalSplitAction = () => {
            if (!this.isGameBusy()) this.game.playerSplit();
        };
        this.originalInsuranceAction = () => {
            if (!this.isGameBusy()) this.game.playerTakeInsurance();
        };
        this.originalDeclineInsuranceAction = () => {
            if (!this.isGameBusy()) this.game.playerDeclineInsurance();
        };
        this.onChangeBetRequest = () => {
            Logger.debug("UI: 'Change Bet' action triggered");
            this.game.getGameActions().setGameState(GameState.Betting);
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
        const isAnimating = this.isAnimating();

        const gameState = this.game.getGameState();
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

    private createActionButton(descriptor: ActionButtonDescriptor, x: string, y: string): Button {
        const { name, initialText, key, action } = descriptor;
        const button = Button.CreateSimpleButton(name, "");
        button.width = BUTTON_WIDTH;
        button.height = `${BUTTON_HEIGHT_PX}px`;
        button.background = descriptor.background;
        button.disabledColor = descriptor.background;
        button.color = descriptor.borderColor;
        button.thickness = descriptor.borderThickness;
        button.cornerRadius = Theme.radius.control;
        button.fontFamily = Theme.fontFamily;
        button.shadowColor = descriptor.glowColor;
        button.shadowBlur = descriptor.glowBlur;
        button.shadowOffsetX = 0;
        button.shadowOffsetY = 0;
        button.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_RIGHT;
        button.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
        button.left = x;
        button.top = y;
        button.isVisible = false;

        const content = new Grid(`${name}ContentStack`);
        content.width = ACTION_CONTENT_WIDTH;
        content.height = "100%";
        content.addColumnDefinition(KEY_BADGE_SIZE_PX, true);
        content.addColumnDefinition(KEY_BADGE_GAP_PX, true);
        content.addColumnDefinition(1);

        const keyContainer = new Rectangle(`${name}KeyRect`);
        keyContainer.width = `${KEY_BADGE_SIZE_PX}px`;
        keyContainer.height = `${KEY_BADGE_SIZE_PX}px`;
        keyContainer.cornerRadius = KEY_BADGE_SIZE_PX / 2;
        keyContainer.background = Theme.color.text;
        keyContainer.color = Theme.color.text;
        keyContainer.thickness = 0;
        keyContainer.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        keyContainer.verticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
        content.addControl(keyContainer, 0, 0);

        const keyText = new TextBlock(`${name}KeyText`, key);
        keyText.color = Theme.color.page;
        keyText.fontFamily = Theme.fontFamily;
        keyText.fontSize = KEY_FONT_SIZE;
        keyText.fontWeight = "700";
        keyText.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        keyText.verticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
        keyContainer.addControl(keyText);

        const buttonText = new TextBlock(`${name}ActionText`, initialText);
        buttonText.color = descriptor.textColor;
        buttonText.fontFamily = Theme.displayFontFamily;
        buttonText.fontSize = ACTION_FONT_SIZE;
        buttonText.textWrapping = true;
        buttonText.height = "30px";
        buttonText.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        buttonText.verticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
        content.addControl(buttonText, 0, 2);

        button.addControl(content);
        button.onPointerUpObservable.add(action);
        this.guiTexture.addControl(button);
        return button;
    }

    /**
     * Creates and configures the vertical action menu for the game.
     */
    private createVerticalActionButtons(): void {
        // Right-aligned controls move left for a negative offset; a positive one pushed the buttons off-screen.
        const rightMargin = "-18px";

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

        const totalLayoutHeight = allButtons.length * BUTTON_HEIGHT_PX + (allButtons.length - 1) * BUTTON_SPACING_PX;
        let currentTopOffset = (this.guiTexture.idealHeight - totalLayoutHeight) / 2;

        allButtons.forEach((desc, index) => {
            const button = this.createActionButton(desc, rightMargin, `${currentTopOffset}px`);
            desc.instanceRef(button);
            currentTopOffset += BUTTON_HEIGHT_PX;
            if (index < allButtons.length - 1) {
                currentTopOffset += BUTTON_SPACING_PX;
            }
        });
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
                if (this.isGameBusy() && this.game.getGameState() !== GameState.GameOver) return;

                const dummyPointerInfo = new Vector2WithInfo(Vector2.Zero(), 0);

                switch (kbInfo.event.key.toLowerCase()) {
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
        const gameState = this.game.getGameState();
        const activeHandInfo = this.game.getActivePlayerHandInfo();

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

        if (
            gameState === GameState.PlayerTurn &&
            activeHandInfo &&
            activeHandInfo.canHit &&
            !activeHandInfo.isResolved
        ) {
            showHit = true;
            showStand = true;
            showDouble = this.game.canDoubleDown();
            showSplit = this.game.canSplit(); // Uses game.canSplit which checks active hand
            showInsurance = this.game.isInsuranceOfferOpen(); // Driven directly from open insurance offer state
            showLeave = true;
        } else if (gameState === GameState.GameOver) {
            showHit = true; // "Same Bet"
            showStand = true; // "Change Bet"
            showDouble = false;
            showSplit = false;
            showInsurance = false;
            showLeave = true;

            hitText = "Same Bet";
            standText = "Change Bet";
            hitAction = this.onNewGameRequest;
            standAction = this.onChangeBetRequest;
        } else if (gameState === GameState.Betting || gameState === GameState.Initial) {
            showLeave = true; // Can always leave if in betting or initial state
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
            (gameState === GameState.PlayerTurn || gameState === GameState.GameOver);

        if (gameState === GameState.PlayerTurn) {
            this.hitButton.isEnabled = enableActions && showHit && !!activeHandInfo && activeHandInfo.canHit;
            // If showStand is true, it implies activeHandInfo exists and the hand is in a standable state.
            this.standButton.isEnabled = enableActions && showStand;

            this.doubleButton.isEnabled = !!(
                enableActions &&
                showDouble &&
                this.game.canDoubleDown() &&
                activeHandInfo &&
                activeHandInfo.canHit
            );
            this.splitButton.isEnabled = !!(
                enableActions &&
                showSplit &&
                this.game.canSplit() &&
                activeHandInfo &&
                activeHandInfo.canHit
            );

            const insuranceCost = activeHandInfo
                ? activeHandInfo.bet * Constants.INSURANCE_BET_RATIO
                : this.game.getCurrentBet() * Constants.INSURANCE_BET_RATIO;
            this.insuranceButton.isEnabled =
                enableActions && showInsurance && this.game.getPlayerFunds() >= insuranceCost;
            this.declineInsuranceButton.isEnabled = enableActions && showInsurance;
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

        // LeaveTableButton logic is consistent across relevant states.
        // It's enabled if shown and (not animating OR game is over).
        const canLeave =
            showLeave &&
            (gameState === GameState.Betting ||
                gameState === GameState.GameOver ||
                gameState === GameState.Initial ||
                gameState === GameState.PlayerTurn);
        this.leaveTableButton.isEnabled = (!isAnimating || gameState === GameState.GameOver) && canLeave;

        this.hitButton.alpha = this.hitButton.isEnabled ? 1.0 : 0.5;
        this.standButton.alpha = this.standButton.isEnabled ? 1.0 : 0.5;
        this.doubleButton.alpha = this.doubleButton.isEnabled ? 1.0 : 0.5;
        this.splitButton.alpha = this.splitButton.isEnabled ? 1.0 : 0.5;
        this.insuranceButton.alpha = this.insuranceButton.isEnabled ? 1.0 : 0.5;
        this.declineInsuranceButton.alpha = this.declineInsuranceButton.isEnabled ? 1.0 : 0.5;
        this.leaveTableButton.alpha = this.leaveTableButton.isEnabled ? 1.0 : 0.5;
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
