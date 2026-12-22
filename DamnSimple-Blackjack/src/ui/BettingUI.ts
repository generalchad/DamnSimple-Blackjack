// src/ui/BettingUI.ts
import { AdvancedDynamicTexture } from "@babylonjs/gui/2D/advancedDynamicTexture";
import { Button } from "@babylonjs/gui/2D/controls/button";
import { Control } from "@babylonjs/gui/2D/controls/control";
import { Grid } from "@babylonjs/gui/2D/controls/grid";
import { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import { StackPanel } from "@babylonjs/gui/2D/controls/stackPanel";
import { TextBlock } from "@babylonjs/gui/2D/controls/textBlock";
import { BaseUI } from "./BaseUI";
import { OnlineHudState, TableSession } from "../game/TableSession";
import { GameState } from "../game/GameState";
import { Constants } from "../Constants";
import { Logger } from "../utils/Logger";
import { BET_CHIPS, addChip, addWholeChip, canAddChip, canConfirmBet, removeChip } from "./BetChips";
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
import { KeyPress, bettingShortcut } from "./Shortcuts";
import { Theme } from "./Theme";

const CHIP_SIZE_PX = 66;
const CHIP_GAP_PX = 12;
const ONLINE_ACTION_GAP_PX = 10;
const COOLDOWN_PREFIX = "Reset available in ";

type OnlineActionsLayout = "none" | "pass" | "same" | "both";

function formatCooldown(remainingMs: number): string {
    const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export class BettingUI extends BaseUI {
    private session: TableSession;
    private currentBet: number;
    private currencySign: string = "$";
    private betPanel!: Rectangle;
    private currentBetText!: TextBlock;
    private betCountdownText!: TextBlock;
    private chipControls: Control[] = [];
    private clearBetButton!: Button;
    private confirmBetButton!: Button;
    private passButton!: Button;
    private sameBetButton!: Button;
    private resetChipsButton!: Button;
    private onlineActionsRow!: Grid;
    private onlineActionsSpacer!: Control;
    private resetChipsSpacer!: Control;
    private onlineActionsLayout: OnlineActionsLayout | null = null;
    private isResettingChips = false;
    private onConfirmBet: (bet: number) => void;
    private onBetChanged: (bet: number) => void;

    /**
     * @param guiRoot - The shared texture to draw on.
     * @param session - The table session providing game logic and state.
     * @param onConfirmBet - Called with the bet when the player confirms it.
     * @param onBetChanged - Called with the bet the panel shows, so the table can show it too.
     */
    constructor(
        guiRoot: AdvancedDynamicTexture,
        session: TableSession,
        onConfirmBet: (bet: number) => void,
        onBetChanged: (bet: number) => void = () => {},
    ) {
        super(guiRoot, "BettingUI");
        this.session = session;
        this.onConfirmBet = onConfirmBet;
        this.onBetChanged = onBetChanged;

        const lastBet = this.session.getLastBet();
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
        this.layer.addControl(this.betPanel);
        const mainStack = new StackPanel("betMainStack");
        mainStack.width = "324px";
        mainStack.paddingTop = "24px";
        mainStack.paddingBottom = "28px";
        this.betPanel.addControl(mainStack);

        mainStack.addControl(createSignHeading("betTitle", "Place your bet", 32));

        this.betCountdownText = createLabel("betCountdownText", "");
        this.betCountdownText.height = "20px";
        this.betCountdownText.fontSize = 14;
        this.betCountdownText.color = Theme.color.mustard;
        this.betCountdownText.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        this.betCountdownText.isVisible = false;
        mainStack.addControl(this.betCountdownText);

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
                onAdd: () => this.addChipToBet(denomination.value),
                onRemove: () => this.removeChipFromBet(denomination.value),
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

        this.onlineActionsSpacer = createSpacer("10px");
        this.onlineActionsSpacer.isVisible = false;
        mainStack.addControl(this.onlineActionsSpacer);

        this.passButton = createThemedButton("passBetButton", "Pass", "secondary", "100%");
        this.passButton.isVisible = false;
        this.passButton.onPointerUpObservable.add(() => this.passBet());
        this.sameBetButton = createThemedButton("sameBetButton", "Same Bet", "neon", "100%");
        this.sameBetButton.isVisible = false;
        this.sameBetButton.onPointerUpObservable.add(() => this.sameBet());
        this.onlineActionsRow = new Grid("betOnlineActions");
        this.onlineActionsRow.height = "46px";
        // Babylon rounds pixel shares, so clip off for the last control's border, as createEqualRow does.
        this.onlineActionsRow.clipContent = false;
        this.onlineActionsRow.clipChildren = false;
        this.onlineActionsRow.addColumnDefinition(1);
        this.onlineActionsRow.addColumnDefinition(ONLINE_ACTION_GAP_PX, true);
        this.onlineActionsRow.addColumnDefinition(1);
        this.onlineActionsRow.addControl(this.passButton, 0, 0);
        this.onlineActionsRow.addControl(this.sameBetButton, 0, 2);
        this.onlineActionsRow.isVisible = false;
        mainStack.addControl(this.onlineActionsRow);

        this.resetChipsSpacer = createSpacer("10px");
        this.resetChipsSpacer.isVisible = false;
        mainStack.addControl(this.resetChipsSpacer);

        this.resetChipsButton = createThemedButton("resetChipsButton", "Reset Chips", "secondary", "100%");
        this.resetChipsButton.isVisible = false;
        this.resetChipsButton.onPointerUpObservable.add(() => this.requestChipReset());
        mainStack.addControl(this.resetChipsButton);
    }

    /** Adds a chip, using whole chips online so a cent remainder never enters a bet. */
    private addChipToBet(value: number): void {
        const funds = this.session.getPlayerFunds();
        const nextBet = this.session.isWholeChipBettingOnly()
            ? addWholeChip(this.currentBet, value, funds)
            : addChip(this.currentBet, value, funds);
        this.setBet(nextBet);
    }

    private removeChipFromBet(value: number): void {
        this.setBet(removeChip(this.currentBet, value));
    }

    /** Runs the panel's shortcut for a key. Returns false when the key does nothing here. */
    public handleKey(press: KeyPress): boolean {
        const shortcut = this.betPanel.isVisible ? bettingShortcut(press) : null;
        switch (shortcut?.action) {
            case "addChip":
                this.addChipToBet(BET_CHIPS[shortcut.chip].value);
                return true;
            case "removeChip":
                this.removeChipFromBet(BET_CHIPS[shortcut.chip].value);
                return true;
            case "clear":
                this.setBet(0);
                return true;
            case "confirm":
                this.confirmBet();
                return true;
            case "pass":
                this.passBet();
                return true;
            case "sameBet":
                this.sameBet();
                return true;
            case undefined:
                return false;
        }
    }

    private getBettingFunds(): number {
        const funds = this.session.getPlayerFunds();
        return this.session.isWholeChipBettingOnly() ? Math.floor(funds) : funds;
    }

    private canInteract(): boolean {
        return this.session.mode !== "online" || !this.session.isActionInProgress();
    }

    private setButtonLabel(button: Button, text: string): void {
        if (button.textBlock) {
            button.textBlock.text = text;
        }
    }

    /** Changes the bet the panel shows and keeps the game's copy in step. */
    private setBet(amount: number): void {
        if (amount === this.currentBet) {
            return;
        }
        this.currentBet = amount;
        this.session.setCurrentBet(amount);
        this.updateBetDisplay();
    }

    /** Shows the bet, and enables each control only when it can change something. */
    private updateBetDisplay(): void {
        this.currentBetText.text = `${this.currencySign}${this.currentBet}`;
        this.onBetChanged(this.currentBet);
        const playerFunds = this.getBettingFunds();
        const canInteract = this.canInteract();
        const canAdd = canAddChip(this.currentBet, playerFunds);
        this.chipControls.forEach((chip) => setChipDimmed(chip, !canAdd));
        setButtonEnabled(this.clearBetButton, this.currentBet > 0 && canInteract);
        setButtonEnabled(this.confirmBetButton, canConfirmBet(this.currentBet, playerFunds) && canInteract);
    }

    /** Starts the round with the current bet, if it is one the round can start with. */
    private confirmBet(): void {
        if (canConfirmBet(this.currentBet, this.getBettingFunds()) && this.canInteract()) {
            Logger.debug("Bet confirmed:", this.currentBet);
            this.hide();
            this.onConfirmBet(this.currentBet);
        }
    }

    private passBet(): void {
        if (!this.passButton.isVisible || !this.passButton.isEnabled) {
            return;
        }
        this.session.passBet();
        this.update();
    }

    private sameBet(): void {
        if (!this.sameBetButton.isVisible || !this.sameBetButton.isEnabled) {
            return;
        }
        if (this.session.sameBet()) {
            this.hide();
        }
        this.update();
    }

    private requestChipReset(): void {
        if (!this.resetChipsButton.isEnabled || this.isResettingChips) {
            return;
        }
        this.isResettingChips = true;
        this.update();
        void this.performChipReset();
    }

    private async performChipReset(): Promise<void> {
        try {
            await this.session.requestOnlineChipReset();
        } finally {
            this.isResettingChips = false;
            this.update();
        }
    }

    private updateOnlineControls(onlineView: OnlineHudState): void {
        const isBetting = onlineView.phase === "Betting";
        if (isBetting && onlineView.phaseRemainingMs !== null) {
            const seconds = Math.max(0, Math.ceil(onlineView.phaseRemainingMs / 1000));
            this.betCountdownText.text = `Betting closes in ${seconds}s`;
            this.betCountdownText.isVisible = true;
        } else {
            this.betCountdownText.isVisible = false;
        }

        const inProgress = this.session.isActionInProgress();
        const showPass = isBetting && onlineView.canPass;
        this.passButton.isVisible = showPass;
        setButtonEnabled(this.passButton, showPass && !inProgress);

        const showSameBet = isBetting && onlineView.canSameBet;
        this.sameBetButton.isVisible = showSameBet;
        this.setButtonLabel(this.sameBetButton, `Same Bet (${this.currencySign}${this.session.getLastBet()})`);
        setButtonEnabled(this.sameBetButton, showSameBet && !inProgress);
        this.layoutOnlineActions(showPass, showSameBet);

        const funds = this.session.getPlayerFunds();
        const brokeInCooldown = funds < Constants.MIN_BET && onlineView.resetCooldownRemainingMs !== null;
        const showReset = isBetting && (onlineView.canResetOnlineChips || brokeInCooldown);
        this.resetChipsButton.isVisible = showReset;
        this.resetChipsSpacer.isVisible = showReset;
        if (showReset) {
            if (onlineView.canResetOnlineChips) {
                this.setButtonLabel(this.resetChipsButton, "Reset Chips");
                setButtonEnabled(this.resetChipsButton, !this.isResettingChips && !inProgress);
            } else {
                const remainingMs = onlineView.resetCooldownRemainingMs ?? 0;
                this.setButtonLabel(this.resetChipsButton, `${COOLDOWN_PREFIX}${formatCooldown(remainingMs)}`);
                setButtonEnabled(this.resetChipsButton, false);
            }
        }
    }

    private layoutOnlineActions(showPass: boolean, showSameBet: boolean): void {
        const layout: OnlineActionsLayout =
            showPass && showSameBet ? "both" : showPass ? "pass" : showSameBet ? "same" : "none";
        const rowVisible = layout !== "none";
        this.onlineActionsRow.isVisible = rowVisible;
        this.onlineActionsSpacer.isVisible = rowVisible;
        if (layout === this.onlineActionsLayout) {
            return;
        }
        this.onlineActionsLayout = layout;
        if (layout === "both") {
            this.onlineActionsRow.setColumnDefinition(0, 1);
            this.onlineActionsRow.setColumnDefinition(1, ONLINE_ACTION_GAP_PX, true);
            this.onlineActionsRow.setColumnDefinition(2, 1);
        } else if (layout === "pass") {
            this.onlineActionsRow.setColumnDefinition(0, 1);
            this.onlineActionsRow.setColumnDefinition(1, 0, true);
            this.onlineActionsRow.setColumnDefinition(2, 0);
        } else if (layout === "same") {
            this.onlineActionsRow.setColumnDefinition(0, 0);
            this.onlineActionsRow.setColumnDefinition(1, 0, true);
            this.onlineActionsRow.setColumnDefinition(2, 1);
        }
    }

    /** Shows the panel with the last bet, cut down to the player's funds. */
    public show(): void {
        this.currentBet = Math.min(this.currentBet, this.getBettingFunds());
        this.session.setCurrentBet(this.currentBet);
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
        if (this.session.mode === "online") {
            const onlineView = this.session.getOnlineTableView();
            if (onlineView !== null) {
                this.updateOnlineControls(onlineView);
            }
        }
    }

    /** Shows the panel in `Betting` and hides it in every other state. */
    public update(): void {
        const gameState = this.session.getGameState();
        if (this.session.mode !== "online") {
            if (gameState === GameState.Betting) {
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
            return;
        }

        const onlineView = this.session.getOnlineTableView();
        if (gameState !== GameState.Betting || onlineView === null) {
            if (this.betPanel.isVisible) {
                this.hide();
            }
            return;
        }
        this.updateOnlineControls(onlineView);
        const funds = this.session.getPlayerFunds();
        const brokeInCooldown = funds < Constants.MIN_BET && onlineView.resetCooldownRemainingMs !== null;
        const shouldShowPanel =
            !this.session.isActionInProgress() &&
            (onlineView.canBet || onlineView.canPass || onlineView.canResetOnlineChips || brokeInCooldown);
        if (shouldShowPanel) {
            if (!this.betPanel.isVisible) {
                this.show();
            } else {
                this.updateBetDisplay();
            }
        } else if (this.betPanel.isVisible) {
            this.hide();
        }
    }
}
