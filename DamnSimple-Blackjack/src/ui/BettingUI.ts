// src/ui/BettingUI.ts
import { Scene } from "@babylonjs/core";
import { Button, Control, Rectangle, StackPanel, TextBlock } from "@babylonjs/gui";
import { BaseUI } from "./BaseUI";
import { BlackjackGame } from "../game/BlackjackGame";
import { GameState } from "../game/GameState";
import { Constants } from "../Constants";
import { Logger } from "../utils/Logger";
import { BET_CHIPS, addChip, canAddChip, canConfirmBet, removeChip } from "./BetChips";
import { createChip, setChipDimmed } from "./factories/ChipControl";
import {
    createEqualRow,
    createLabel,
    createRow,
    createSignHeading,
    createSpacer,
    createThemedButton,
    createThemedPanel,
    setButtonEnabled,
} from "./factories/ThemedControls";
import { Theme } from "./Theme";

const CHIP_SIZE_PX = 66;
const CHIP_GAP_PX = 12;

export class BettingUI extends BaseUI {
    private game: BlackjackGame;
    private currentBet: number;
    private currencySign: string = "$";
    private betPanel!: Rectangle;
    private currentBetText!: TextBlock;
    private chipControls: Control[] = [];
    private clearBetButton!: Button;
    private confirmBetButton!: Button;
    private onConfirmBet: (bet: number) => void;
    private onBetChanged: (bet: number) => void;

    /**
     * @param scene - The Babylon.js scene object.
     * @param game - The BlackjackGame instance providing game logic and state.
     * @param onConfirmBet - Called with the bet when the player confirms it.
     * @param onBetChanged - Called with the bet the panel shows, so the table can show it too.
     */
    constructor(
        scene: Scene,
        game: BlackjackGame,
        onConfirmBet: (bet: number) => void,
        onBetChanged: (bet: number) => void = () => {},
    ) {
        super(scene, "BettingUI");
        this.game = game;
        this.onConfirmBet = onConfirmBet;
        this.onBetChanged = onBetChanged;

        const lastBet = this.game.getGameActions().getLastBet();
        this.currentBet = lastBet >= Constants.MIN_BET ? lastBet : Constants.DEFAULT_BET;

        this.createControls();
        this.update();
    }

    /** Builds the panel: the title, the bet, a row of chips, and Clear and Confirm. */
    private createControls(): void {
        this.betPanel = createThemedPanel("betPanel", "380px");
        this.betPanel.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        this.betPanel.verticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
        this.betPanel.isVisible = false;
        this.guiTexture.addControl(this.betPanel);
        const mainStack = new StackPanel("betMainStack");
        mainStack.width = "324px";
        mainStack.paddingTop = "24px";
        mainStack.paddingBottom = "28px";
        this.betPanel.addControl(mainStack);

        mainStack.addControl(createSignHeading("betTitle", "Place your bet", 32));

        this.currentBetText = new TextBlock("currentBetText");
        this.currentBetText.text = `${this.currencySign}${this.currentBet}`;
        this.currentBetText.color = Theme.color.text;
        this.currentBetText.fontFamily = Theme.displayFontFamily;
        this.currentBetText.fontSize = 40;
        this.currentBetText.height = "56px";
        this.currentBetText.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        this.currentBetText.shadowColor = Theme.color.glowAccent;
        this.currentBetText.shadowBlur = 14;
        this.currentBetText.shadowOffsetX = 0;
        this.currentBetText.shadowOffsetY = 0;
        mainStack.addControl(this.currentBetText);

        const hint = createLabel("betHint", "Tap to add · hold or right-click to remove");
        hint.fontSize = 13;
        hint.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        mainStack.addControl(hint);
        mainStack.addControl(createSpacer("12px"));

        this.chipControls = BET_CHIPS.map((denomination) =>
            createChip(denomination, CHIP_SIZE_PX, {
                onAdd: () => this.setBet(addChip(this.currentBet, denomination.value, this.game.getPlayerFunds())),
                onRemove: () => this.setBet(removeChip(this.currentBet, denomination.value)),
            }),
        );
        mainStack.addControl(createRow("betChips", `${CHIP_SIZE_PX + 8}px`, CHIP_GAP_PX, this.chipControls));
        mainStack.addControl(createSpacer("18px"));

        this.clearBetButton = createThemedButton("clearBetButton", "Clear", "secondary", "100%");
        this.clearBetButton.onPointerUpObservable.add(() => {
            this.setBet(0);
        });
        this.confirmBetButton = createThemedButton("confirmBetButton", "Confirm Bet", "primary", "100%");
        this.confirmBetButton.onPointerUpObservable.add(() => {
            this.confirmBet();
        });
        mainStack.addControl(createEqualRow("betButtons", "46px", 10, [this.clearBetButton, this.confirmBetButton]));
    }

    /** Changes the bet the panel shows and keeps the game's copy in step. */
    private setBet(amount: number): void {
        if (amount === this.currentBet) {
            return;
        }
        this.currentBet = amount;
        this.game.setCurrentBet(amount);
        this.updateBetDisplay();
    }

    /** Shows the bet, and enables each control only when it can change something. */
    private updateBetDisplay(): void {
        this.currentBetText.text = `${this.currencySign}${this.currentBet}`;
        this.onBetChanged(this.currentBet);
        const playerFunds = this.game.getPlayerFunds();
        const canAdd = canAddChip(this.currentBet, playerFunds);
        this.chipControls.forEach((chip) => setChipDimmed(chip, !canAdd));
        setButtonEnabled(this.clearBetButton, this.currentBet > 0);
        setButtonEnabled(this.confirmBetButton, canConfirmBet(this.currentBet, playerFunds));
    }

    /** Starts the round with the current bet, if it is one the round can start with. */
    private confirmBet(): void {
        if (canConfirmBet(this.currentBet, this.game.getPlayerFunds())) {
            Logger.debug("Bet confirmed:", this.currentBet);
            this.hide();
            this.onConfirmBet(this.currentBet);
        }
    }

    /** Shows the panel with the last bet, cut down to the player's funds. */
    public show(): void {
        this.currentBet = Math.min(this.currentBet, this.game.getPlayerFunds());
        this.game.setCurrentBet(this.currentBet);
        this.updateBetDisplay();
        this.betPanel.isVisible = true;
        Logger.debug("Betting UI shown.");
    }

    public hide(): void {
        this.betPanel.isVisible = false;
        Logger.debug("Betting UI hidden.");
    }

    /**
     * Sets the currency sign used to display the bet, and updates the display.
     * @param sign The currency sign to use.
     */
    public setCurrencySign(sign: string): void {
        this.currencySign = sign;
        this.updateBetDisplay();
    }

    /** Shows the panel in `Betting` and hides it in every other state. */
    public update(): void {
        if (this.game.getGameState() === GameState.Betting) {
            if (!this.betPanel.isVisible) {
                this.show();
            } else {
                this.updateBetDisplay();
            }
        } else {
            if (this.betPanel.isVisible) {
                this.hide();
            }
        }
    }
}
