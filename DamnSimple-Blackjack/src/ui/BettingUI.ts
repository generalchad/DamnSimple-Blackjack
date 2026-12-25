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
import { outOfFundsAdvice } from "../game/BlackjackStation";
import { GameState } from "../game/GameState";
import { BetZoneDescriptor, ZoneBets } from "../core/CasinoStationSession";
import { formatChips } from "../core/Money";
import { Logger } from "../utils/Logger";
import { BET_CHIPS } from "./BetChips";
import {
    addChip,
    bettingFunds,
    canAddChip,
    canConfirmBets,
    fitToFunds,
    openingBets,
    removeChip,
    totalBet,
} from "./BetSlip";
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
const CHIP_HINT = "Tap to add · hold or right-click to remove";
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
    private readonly zones: readonly BetZoneDescriptor[];
    /** The zone the chips go to. */
    private readonly activeZoneId: string;
    private bets: ZoneBets;
    private currencySign: string = "$";
    private betPanel!: Rectangle;
    private currentBetText!: TextBlock;
    private betCountdownText!: TextBlock;
    private hintText!: TextBlock;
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
    private onConfirmBet: (bets: ZoneBets) => void;
    private onBetChanged: (bets: ZoneBets) => void;

    /**
     * @param guiRoot - The shared texture to draw on.
     * @param session - The table session providing game logic and state.
     * @param onConfirmBet - Called with the bets when the player confirms them.
     * @param onBetChanged - Called with the bets the panel holds, so the table can show them too.
     */
    constructor(
        guiRoot: AdvancedDynamicTexture,
        session: TableSession,
        onConfirmBet: (bets: ZoneBets) => void,
        onBetChanged: (bets: ZoneBets) => void = () => {},
    ) {
        super(guiRoot, "BettingUI");
        this.session = session;
        this.onConfirmBet = onConfirmBet;
        this.onBetChanged = onBetChanged;

        this.zones = session.getBetZones();
        this.activeZoneId = this.zones[0].id;
        this.bets = openingBets(this.zones);

        this.createControls();
        this.update();
    }

    /** Builds the panel: the title, the total bet, a row of chips, and Clear and Confirm. */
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

        this.hintText = createLabel("betHint", CHIP_HINT);
        this.hintText.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        mainStack.addControl(this.hintText);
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
            this.clearBets();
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

    private addChipToBet(value: number): void {
        this.setBets(addChip(this.bets, this.activeZoneId, value, this.getBettingFunds()));
    }

    private removeChipFromBet(value: number): void {
        this.setBets(removeChip(this.bets, this.activeZoneId, value));
    }

    private clearBets(): void {
        this.setBets(Object.fromEntries(this.zones.map((zone) => [zone.id, 0])));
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
                this.clearBets();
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
        return bettingFunds(this.session.getPlayerFunds(), this.session.isWholeChipBettingOnly());
    }

    private canInteract(): boolean {
        return this.session.mode !== "online" || !this.session.isActionInProgress();
    }

    private setButtonLabel(button: Button, text: string): void {
        if (button.textBlock) {
            button.textBlock.text = text;
        }
    }

    /** Changes the bets the panel holds and keeps the game's copy in step. */
    private setBets(bets: ZoneBets): void {
        if (this.zones.every(({ id }) => bets[id] === this.bets[id])) {
            return;
        }
        this.bets = bets;
        this.session.setBets(bets);
        this.updateBetDisplay();
    }

    /** Shows the total bet, and enables each control only when it can change something. */
    private updateBetDisplay(): void {
        const total = totalBet(this.bets);
        this.currentBetText.text = formatChips(total, this.currencySign);
        this.onBetChanged(this.bets);
        const advice = outOfFundsAdvice(this.session);
        this.hintText.text = advice ?? CHIP_HINT;
        this.hintText.fontSize = advice === null ? 13 : 15;
        this.hintText.color = advice === null ? Theme.color.textMuted : Theme.color.mustard;
        const funds = this.getBettingFunds();
        const canInteract = this.canInteract();
        const canAdd = canAddChip(this.bets, funds);
        this.chipControls.forEach((chip) => setChipDimmed(chip, !canAdd));
        setButtonEnabled(this.clearBetButton, total > 0 && canInteract);
        setButtonEnabled(this.confirmBetButton, canConfirmBets(this.zones, this.bets, funds) && canInteract);
    }

    /** Starts the round with the bets, if it can start with them. */
    private confirmBet(): void {
        if (canConfirmBets(this.zones, this.bets, this.getBettingFunds()) && this.canInteract()) {
            Logger.debug("Bets confirmed:", this.bets);
            this.hide();
            this.onConfirmBet(this.bets);
        }
    }

    /** Whether the player cannot afford any bet and must wait before their chips can be reset. */
    private isBrokeInCooldown(onlineView: OnlineHudState): boolean {
        return this.session.isOutOfFunds() && onlineView.resetCooldownRemainingMs !== null;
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
        this.setButtonLabel(
            this.sameBetButton,
            `Same Bet (${formatChips(this.session.getLastBet(), this.currencySign)})`,
        );
        setButtonEnabled(this.sameBetButton, showSameBet && !inProgress);
        this.layoutOnlineActions(showPass, showSameBet);

        const showReset = isBetting && (onlineView.canResetOnlineChips || this.isBrokeInCooldown(onlineView));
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

    /** Shows the panel with the last bets, cut down to the player's funds. */
    public show(): void {
        this.bets = fitToFunds(this.bets, this.getBettingFunds());
        this.session.setBets(this.bets);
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
        const shouldShowPanel =
            !this.session.isActionInProgress() &&
            (onlineView.canBet ||
                onlineView.canPass ||
                onlineView.canResetOnlineChips ||
                this.isBrokeInCooldown(onlineView));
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
