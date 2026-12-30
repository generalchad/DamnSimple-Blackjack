import { AdvancedDynamicTexture } from "@babylonjs/gui/2D/advancedDynamicTexture";
import { Button } from "@babylonjs/gui/2D/controls/button";
import { Control } from "@babylonjs/gui/2D/controls/control";
import { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import { StackPanel } from "@babylonjs/gui/2D/controls/stackPanel";
import { TextBlock } from "@babylonjs/gui/2D/controls/textBlock";
import {
    MouseSpeedLevel,
    MouseSpeedSettings,
    QualityLevel,
    QualitySettings,
    UIScaleLevel,
    UIScaleSettings,
} from "../Constants";
import { CHARACTER_IDS, CHARACTER_NAMES, CharacterId } from "../casino/cast/Cast";
import { TableMode } from "../game/TableSession";
import { RecoveryCodeResult, RedeemRecoveryCodeResult } from "../online/OnlineClient";
import { announce } from "./Announcer";
import { BaseUI } from "./BaseUI";
import { ConfirmDialog } from "./factories/DialogFactory";
import { closeActiveRecoveryDialog, showRecoveryCodeDisplay, showRecoveryCodeRedeem } from "./factories/RecoveryDialog";
import { createScrim, fadeInOnScrim } from "./factories/Scrim";
import {
    applyButtonVariant,
    createBodyText,
    createEqualRow,
    createLabel,
    createSignHeading,
    createSpacer,
    createThemedButton,
    createThemedPanel,
    setButtonEnabled,
} from "./factories/ThemedControls";
import { redrawGuiRoot } from "./GuiRoot";
import { SETTINGS_TAB_LABELS, SettingsTab, recoveryCodeErrorMessage, settingsTabs } from "./SettingsModel";
import { KeyPress } from "./Shortcuts";
import { STATUS_STRIP_ROOM_PX, StatusStrip, TableMessage } from "./StatusStrip";
import { Theme } from "./Theme";

const PANEL_WIDTH_PX = 620;
const PANEL_PADDING_PX = 28;
const CONTENT_WIDTH_PX = PANEL_WIDTH_PX - 2 * PANEL_PADDING_PX;
const OPTION_GAP_PX = 8;
/** Room for two rows of options, on every tab, so the panel keeps its size. It must fit a phone at X-Large. */
const PAGE_HEIGHT_PX = 192;
const CHARACTERS_PER_ROW = 4;
const CURRENCY_SIGNS = ["$", "€", "£", "¥"];

export interface SettingsOptions {
    mode: TableMode;
    /** True when the page names a multiplayer service, so recovery is offered even in Solo mode. */
    multiplayerConfigured: boolean;
    character: CharacterId;
    quality: QualityLevel;
    uiScale: UIScaleLevel;
    mouseSpeed: MouseSpeedLevel;
    currencySign: string;
    /** What the player's table plays by, one rule to a line, or null away from a table. */
    houseRules: readonly string[] | null;
    onCharacterChange: (character: CharacterId) => void;
    onQualityChange: (level: QualityLevel) => void;
    onUIScaleChange: (level: UIScaleLevel) => void;
    onMouseSpeedChange: (level: MouseSpeedLevel) => void;
    onCurrencyChange: (sign: string) => void;
    onResetFunds: () => void;
    onGenerateRecoveryCode: () => Promise<RecoveryCodeResult>;
    onRedeemRecoveryCode: (code: string) => Promise<RedeemRecoveryCodeResult>;
}

interface SettingOption<K extends string> {
    key: K;
    label: string;
}

/**
 * The Settings panel, over a dimmed table that stays as it is. Online play carries on meanwhile, so
 * the table's message shows above the panel.
 */
export class SettingsUI extends BaseUI {
    private readonly pages = new Map<SettingsTab, StackPanel>();
    private readonly tableStrip: StatusStrip;
    private isRecoveryRequestInFlight = false;
    private disposed = false;
    private static open: SettingsUI | null = null;

    public static isOpen(): boolean {
        return SettingsUI.open !== null;
    }

    /**
     * @param guiRoot - The shared texture to draw on.
     * @param options - What Settings shows when it opens, and what each change calls.
     * @param getTableMessage - The online table's message, or null when there is nothing to show.
     * @param onClose - Called when the player is done. It should dispose this UI.
     */
    constructor(
        guiRoot: AdvancedDynamicTexture,
        private readonly options: SettingsOptions,
        private readonly getTableMessage: () => TableMessage | null,
        private readonly onClose: () => void,
    ) {
        super(guiRoot, "SettingsUI");
        SettingsUI.open = this;
        const scrim = createScrim("settingsScrim");
        scrim.onPointerUpObservable.add(() => this.onClose());
        this.layer.addControl(scrim);
        this.tableStrip = new StatusStrip(scrim, "settingsTableStatus");

        const panel = this.createPanel();
        scrim.addControl(panel);
        fadeInOnScrim(this.scene, scrim, panel);
        this.update();
        announce("Settings. Press Escape to go back to the game.");
    }

    public update(): void {
        this.tableStrip.show(this.getTableMessage());
    }

    /** Escape closes Settings. No other key does anything while it is open. */
    public handleKey(press: KeyPress): boolean {
        if (press.key !== "Escape") {
            return false;
        }
        this.onClose();
        return true;
    }

    public override dispose(): void {
        this.disposed = true;
        SettingsUI.open = null;
        closeActiveRecoveryDialog();
        super.dispose();
    }

    private createPanel(): Rectangle {
        const panel = createThemedPanel("settingsPanelContainer", `${PANEL_WIDTH_PX}px`);
        panel.verticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
        // Without this a click on the panel bubbles up to the scrim and closes Settings.
        panel.isPointerBlocker = true;
        if (this.options.mode === "online") {
            // Centres the panel in the room the table's message leaves.
            panel.top = `${STATUS_STRIP_ROOM_PX / 2}px`;
        }

        const stack = new StackPanel("settingsPanel");
        stack.width = `${CONTENT_WIDTH_PX}px`;
        stack.paddingTop = `${PANEL_PADDING_PX - 8}px`;
        stack.paddingBottom = `${PANEL_PADDING_PX}px`;
        // Option rows fill the panel edge to edge and can run a pixel over (see createEqualRow).
        stack.clipContent = false;
        stack.clipChildren = false;
        panel.addControl(stack);

        stack.addControl(createSignHeading("settingsTitle", "Settings", 36));
        stack.addControl(createSpacer("8px"));

        const pageArea = new Rectangle("settingsPages");
        pageArea.height = `${PAGE_HEIGHT_PX}px`;
        pageArea.thickness = 0;
        pageArea.clipContent = false;
        pageArea.clipChildren = false;
        const builders: Record<SettingsTab, (page: StackPanel) => void> = {
            character: (page) => this.fillCharacterPage(page),
            display: (page) => this.fillDisplayPage(page),
            controls: (page) => this.fillControlsPage(page),
            game: (page) => this.fillGamePage(page),
            rules: (page) => this.fillRulesPage(page),
            online: (page) => this.fillOnlinePage(page),
        };
        const tabs = settingsTabs(
            this.options.mode,
            this.options.multiplayerConfigured,
            this.options.houseRules !== null,
            window.matchMedia("(any-pointer: fine)").matches,
        );
        for (const tab of tabs) {
            const page = new StackPanel(`${tab}SettingsPage`);
            page.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
            page.clipContent = false;
            page.clipChildren = false;
            builders[tab](page);
            this.pages.set(tab, page);
            pageArea.addControl(page);
        }

        stack.addControl(this.createTabRow(tabs));
        stack.addControl(pageArea);
        stack.addControl(createSpacer("20px"));

        const backButton = createThemedButton("backButton", "Back to Game", "primary", "200px");
        backButton.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_RIGHT;
        backButton.onPointerUpObservable.add(() => this.onClose());
        stack.addControl(backButton);
        return panel;
    }

    private createTabRow(tabs: readonly SettingsTab[]): Control {
        const buttons = new Map<SettingsTab, Button>();
        const select = (selected: SettingsTab): void => {
            buttons.forEach((button, tab) => applyButtonVariant(button, tab === selected ? "neon" : "secondary"));
            this.pages.forEach((page, tab) => (page.isVisible = tab === selected));
            redrawGuiRoot(this.guiRoot);
        };
        for (const tab of tabs) {
            const button = createThemedButton(`${tab}SettingsTab`, SETTINGS_TAB_LABELS[tab], "secondary", "100%");
            button.onPointerUpObservable.add(() => {
                select(tab);
                if (tab === "rules") {
                    announce((this.options.houseRules ?? []).join(" "));
                }
            });
            buttons.set(tab, button);
        }
        select(tabs[0]);
        return createEqualRow("settingsTabs", "46px", OPTION_GAP_PX, [...buttons.values()]);
    }

    private fillCharacterPage(page: StackPanel): void {
        this.addOptionRow(
            page,
            "You are",
            "character",
            CHARACTER_IDS.map((key) => ({ key, label: CHARACTER_NAMES[key] })),
            this.options.character,
            this.options.onCharacterChange,
            CHARACTERS_PER_ROW,
        );
    }

    private fillDisplayPage(page: StackPanel): void {
        this.addOptionRow(
            page,
            "Graphics quality",
            "quality",
            (Object.keys(QualitySettings) as QualityLevel[]).map((key) => ({ key, label: QualitySettings[key].name })),
            this.options.quality,
            this.options.onQualityChange,
        );
        this.addOptionRow(
            page,
            "UI scale",
            "uiScale",
            (Object.keys(UIScaleSettings) as UIScaleLevel[]).map((key) => ({ key, label: UIScaleSettings[key].name })),
            this.options.uiScale,
            this.options.onUIScaleChange,
        );
    }

    private fillControlsPage(page: StackPanel): void {
        this.addOptionRow(
            page,
            "Mouse speed",
            "mouseSpeed",
            (Object.keys(MouseSpeedSettings) as MouseSpeedLevel[]).map((key) => ({
                key,
                label: MouseSpeedSettings[key].name,
            })),
            this.options.mouseSpeed,
            this.options.onMouseSpeedChange,
        );
        page.addControl(createSpacer("18px"));
        const keys = createBodyText(
            "controlsHelp",
            "Walk with W, A, S and D, and hold Shift to run. The mouse looks round from your first step or click. Escape frees it.",
        );
        keys.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
        page.addControl(keys);
    }

    private fillGamePage(page: StackPanel): void {
        this.addOptionRow(
            page,
            "Currency",
            "currency",
            CURRENCY_SIGNS.map((sign) => ({ key: sign, label: sign })),
            this.options.currencySign,
            this.options.onCurrencyChange,
        );
        if (this.options.mode === "online") {
            return;
        }
        const resetFundsButton = createThemedButton("resetFundsButton", "Reset Funds", "danger", "170px");
        resetFundsButton.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
        resetFundsButton.onPointerUpObservable.add(() => {
            ConfirmDialog.show(
                this.guiRoot,
                {
                    title: "Reset funds?",
                    message: "Your funds go back to the starting amount. This cannot be undone.",
                    confirmLabel: "Reset Funds",
                    isDestructive: true,
                },
                this.options.onResetFunds,
            );
        });
        addTitle(page, "Solo funds");
        page.addControl(resetFundsButton);
    }

    private fillRulesPage(page: StackPanel): void {
        page.addControl(createSpacer("6px"));
        (this.options.houseRules ?? []).forEach((rule, index) => {
            const line = createBodyText(`houseRule${index}`, rule);
            line.fontSize = 17;
            line.lineSpacing = "1px";
            line.color = Theme.color.text;
            line.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
            page.addControl(line);
            page.addControl(createSpacer("3px"));
        });
    }

    private fillOnlinePage(page: StackPanel): void {
        const statusText = createBodyText("onlineRecoveryStatus", "");
        statusText.paddingTop = "8px";
        statusText.color = Theme.color.danger;
        statusText.isVisible = false;

        const getButton = createThemedButton("getRecoveryCodeButton", "Get Recovery Code", "secondary", "100%");
        // A code belongs to an online session, so Solo mode can only redeem one.
        setButtonEnabled(getButton, this.options.mode === "online");
        getButton.onPointerUpObservable.add(() => void this.generateRecoveryCode(getButton, statusText));

        const redeemButton = createThemedButton(
            "redeemRecoveryCodeButton",
            "Redeem Recovery Code",
            "secondary",
            "100%",
        );
        redeemButton.onPointerUpObservable.add(() => {
            statusText.isVisible = false;
            showRecoveryCodeRedeem(this.options.onRedeemRecoveryCode);
        });

        addTitle(page, "Online Guest Recovery");
        page.addControl(createEqualRow("onlineRecoveryRow", "46px", OPTION_GAP_PX, [getButton, redeemButton]));
        page.addControl(statusText);
    }

    private async generateRecoveryCode(button: Button, statusText: TextBlock): Promise<void> {
        if (this.isRecoveryRequestInFlight) {
            return;
        }
        this.isRecoveryRequestInFlight = true;
        setButtonEnabled(button, false);
        statusText.isVisible = false;

        let result: RecoveryCodeResult;
        try {
            result = await this.options.onGenerateRecoveryCode();
        } catch {
            result = { ok: false, error: "REQUEST_FAILED" };
        }
        this.isRecoveryRequestInFlight = false;
        if (this.disposed) {
            return;
        }
        setButtonEnabled(button, true);
        if (result.ok) {
            showRecoveryCodeDisplay(result.recoveryCode);
            return;
        }
        statusText.text = recoveryCodeErrorMessage(result.error);
        statusText.isVisible = true;
    }

    /** Adds a titled row of equal-width choices that fills the page and marks the one in use. */
    private addOptionRow<K extends string>(
        page: StackPanel,
        title: string,
        namePrefix: string,
        choices: readonly SettingOption<K>[],
        current: K,
        onSelect: (key: K) => void,
        perRow = choices.length,
    ): void {
        const buttons = new Map<K, Button>();
        const mark = (selected: K): void =>
            buttons.forEach((button, key) => applyButtonVariant(button, key === selected ? "primary" : "secondary"));
        for (const { key, label } of choices) {
            const button = createThemedButton(`${namePrefix}${key}Button`, label, "secondary", "100%");
            button.onPointerUpObservable.add(() => {
                onSelect(key);
                mark(key);
            });
            buttons.set(key, button);
        }
        mark(current);
        addTitle(page, title);
        const all = [...buttons.values()];
        for (let first = 0; first < all.length; first += perRow) {
            if (first > 0) {
                page.addControl(createSpacer(`${OPTION_GAP_PX}px`));
            }
            const row = all.slice(first, first + perRow);
            page.addControl(createEqualRow(`${namePrefix}Row${first}`, "46px", OPTION_GAP_PX, row));
        }
    }
}

function addTitle(page: StackPanel, title: string): void {
    page.addControl(createSpacer("18px"));
    page.addControl(createLabel(`${title}Label`, title));
    page.addControl(createSpacer("6px"));
}
