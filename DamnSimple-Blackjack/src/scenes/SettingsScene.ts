// src/scenes/settingsscene-ts
import { Scene, Engine, Vector3, HemisphericLight, Color4, ArcRotateCamera } from "@babylonjs/core";
import { AdvancedDynamicTexture, Button, StackPanel, Control, Rectangle, TextBlock } from "@babylonjs/gui";
import {
    QualityLevel,
    QualitySettings,
    UIScaleLevel,
    UIScaleSettings,
    UI_IDEAL_WIDTH,
    UI_IDEAL_HEIGHT,
} from "../Constants";
import { TableMode } from "../game/TableSession";
import { RecoveryCodeResult, RedeemRecoveryCodeResult } from "../multiplayer/OnlineClient";
import { ConfirmDialog } from "../ui/factories/DialogFactory";
import {
    closeActiveRecoveryDialog,
    showRecoveryCodeDisplay,
    showRecoveryCodeRedeem,
} from "../ui/factories/RecoveryDialog";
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
} from "../ui/factories/ThemedControls";
import { Theme } from "../ui/Theme";
import { Logger } from "../utils/Logger";

const PANEL_WIDTH_PX = 620;
const PANEL_PADDING_PX = 32;
const CONTENT_WIDTH_PX = PANEL_WIDTH_PX - 2 * PANEL_PADDING_PX;
const OPTION_GAP_PX = 8;

interface SettingOption<K extends string> {
    key: K;
    label: string;
}

export interface SettingsSceneOptions {
    mode?: TableMode;
    /** True when the page names a multiplayer service, so recovery is offered even in Solo mode. */
    multiplayerConfigured?: boolean;
    onGenerateRecoveryCode?: () => Promise<RecoveryCodeResult>;
    onRedeemRecoveryCode?: (code: string) => Promise<RedeemRecoveryCodeResult>;
}

export class SettingsScene {
    private scene: Scene;
    private guiTexture!: AdvancedDynamicTexture;
    private qualityButtons: Map<QualityLevel, Button> = new Map();
    private uiScaleButtons: Map<UIScaleLevel, Button> = new Map();
    private readonly mode: TableMode;
    private readonly showOnlineRecovery: boolean;
    private readonly onGenerateRecoveryCode: (() => Promise<RecoveryCodeResult>) | null;
    private readonly onRedeemRecoveryCode: ((code: string) => Promise<RedeemRecoveryCodeResult>) | null;
    private recoveryRequestInFlight: boolean = false;
    private disposed: boolean = false;

    constructor(
        engine: Engine,
        canvasElement: HTMLCanvasElement,
        onBack: () => void,
        onResetFunds: () => void,
        onLanguageChange: (lang: string) => void,
        onCurrencyChange: (currency: string) => void,
        onQualityChange: (level: QualityLevel) => void,
        currentQuality: QualityLevel,
        onUIScaleChange: (level: UIScaleLevel) => void,
        currentUIScale: UIScaleLevel,
        options: SettingsSceneOptions = {},
    ) {
        this.mode = options.mode ?? "solo";
        this.showOnlineRecovery = options.multiplayerConfigured ?? this.mode === "online";
        this.onGenerateRecoveryCode = options.onGenerateRecoveryCode ?? null;
        this.onRedeemRecoveryCode = options.onRedeemRecoveryCode ?? null;
        this.scene = new Scene(engine);
        this.scene.clearColor = new Color4(0.04, 0.07, 0.09, 1.0);
        new ArcRotateCamera("settingsCamera", -Math.PI / 2, Math.PI / 2, 5, Vector3.Zero(), this.scene);
        const light = new HemisphericLight("settingsLight", new Vector3(0, 1, 0), this.scene);
        light.intensity = 0.8;

        this.createGUI(
            onBack,
            onResetFunds,
            onLanguageChange,
            onCurrencyChange,
            onQualityChange,
            currentQuality,
            onUIScaleChange,
            currentUIScale,
        );
    }

    private createGUI(
        onBack: () => void,
        onResetFunds: () => void,
        onLanguageChange: (lang: string) => void,
        onCurrencyChange: (currency: string) => void,
        onQualityChange: (level: QualityLevel) => void,
        currentQuality: QualityLevel,
        onUIScaleChange: (level: UIScaleLevel) => void,
        currentUIScale: UIScaleLevel,
    ): void {
        // Create UI texture
        this.guiTexture = AdvancedDynamicTexture.CreateFullscreenUI(
            "SettingsUI",
            true, // foreground
            this.scene,
        );
        // Set initial ideal dimensions based on the current scale from the main game
        const initialScaleFactor = UIScaleSettings[currentUIScale].scale;
        this.guiTexture.idealWidth = UI_IDEAL_WIDTH / initialScaleFactor;
        this.guiTexture.idealHeight = UI_IDEAL_HEIGHT / initialScaleFactor;
        // When false, ideal dimensions are used to scale controls, which is what we want.
        this.guiTexture.renderAtIdealSize = false;
        Logger.debug(
            `[SettingsScene] Initialized GUI. Initial ideal dimensions: ${this.guiTexture.idealWidth.toFixed(0)}x${this.guiTexture.idealHeight.toFixed(0)}. renderAtIdealSize: false.`,
        );

        const panelContainer = createThemedPanel("settingsPanelContainer", `${PANEL_WIDTH_PX}px`);
        panelContainer.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        panelContainer.verticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
        this.guiTexture.addControl(panelContainer);

        const panel = new StackPanel("settingsPanel");
        panel.width = `${CONTENT_WIDTH_PX}px`;
        panel.paddingTop = `${PANEL_PADDING_PX}px`;
        panel.paddingBottom = `${PANEL_PADDING_PX}px`;
        // Option rows fill the panel edge to edge and can run a pixel over (see createEqualRow).
        panel.clipContent = false;
        panel.clipChildren = false;
        panelContainer.addControl(panel);

        panel.addControl(createSignHeading("settingsTitle", "Settings", 40));
        panel.addControl(createSpacer("8px"));

        this.qualityButtons = this.addOptionRow(
            panel,
            "Graphics quality",
            "quality",
            (Object.keys(QualitySettings) as QualityLevel[]).map((level) => ({
                key: level,
                label: QualitySettings[level].name,
            })),
            (level) => {
                onQualityChange(level);
                this.markSelected(this.qualityButtons, level);
            },
        );
        this.markSelected(this.qualityButtons, currentQuality);

        this.uiScaleButtons = this.addOptionRow(
            panel,
            "UI scale",
            "uiScale",
            (Object.keys(UIScaleSettings) as UIScaleLevel[]).map((level) => ({
                key: level,
                label: UIScaleSettings[level].name,
            })),
            (level) => {
                // This call informs the main game class to save the setting
                onUIScaleChange(level);
                // We also update the settings scene's own UI scale immediately
                const scaleFactor = UIScaleSettings[level].scale;
                this.guiTexture.idealWidth = UI_IDEAL_WIDTH / scaleFactor;
                this.guiTexture.idealHeight = UI_IDEAL_HEIGHT / scaleFactor;
                Logger.debug(
                    `[SettingsScene] UI Scale button clicked. New ideal dimensions: ${this.guiTexture.idealWidth.toFixed(0)}x${this.guiTexture.idealHeight.toFixed(0)}`,
                );
                this.markSelected(this.uiScaleButtons, level);
            },
        );
        this.markSelected(this.uiScaleButtons, currentUIScale);

        this.addOptionRow(
            panel,
            "Language",
            "",
            ["English", "Spanish", "French"].map((language) => ({ key: language, label: language })),
            (language) => onLanguageChange(language.toLowerCase()),
        );

        this.addOptionRow(
            panel,
            "Currency",
            "",
            ["$", "€", "£", "¥"].map((currency) => ({ key: currency, label: currency })),
            onCurrencyChange,
        );

        const isOnline = this.mode === "online";
        if (this.showOnlineRecovery) {
            this.addOnlineRecoverySection(panel);
        }

        panel.addControl(createSpacer(this.showOnlineRecovery ? "16px" : "28px"));
        const divider = new Rectangle("settingsDivider");
        divider.height = "1px";
        divider.thickness = 0;
        divider.background = Theme.color.border;
        panel.addControl(divider);
        panel.addControl(createSpacer(this.showOnlineRecovery ? "16px" : "24px"));

        const footer = new Rectangle("settingsFooter");
        footer.height = "46px";
        footer.thickness = 0;
        panel.addControl(footer);

        if (!isOnline) {
            const resetFundsButton = createThemedButton("resetFundsButton", "Reset Funds", "danger", "170px");
            resetFundsButton.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
            resetFundsButton.onPointerUpObservable.add(() => {
                ConfirmDialog.show(
                    this.guiTexture,
                    {
                        title: "Reset funds?",
                        message: "Your funds go back to the starting amount. This cannot be undone.",
                        confirmLabel: "Reset Funds",
                        isDestructive: true,
                    },
                    onResetFunds,
                );
            });
            footer.addControl(resetFundsButton);
        }

        const backButton = createThemedButton("backButton", "Back to Game", "primary", "200px");
        backButton.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_RIGHT;
        backButton.onPointerUpObservable.add(onBack);
        footer.addControl(backButton);
    }

    private addOnlineRecoverySection(parent: StackPanel): void {
        parent.addControl(createSpacer("18px"));
        parent.addControl(createLabel("onlineRecoveryLabel", "Online Guest Recovery"));
        parent.addControl(createSpacer("6px"));

        const statusText = createBodyText("onlineRecoveryStatus", "");
        statusText.paddingTop = "8px";
        statusText.color = Theme.color.danger;
        statusText.isVisible = false;

        const getButton = createThemedButton("getRecoveryCodeButton", "Get Recovery Code", "secondary", "100%");
        // A code belongs to an online session, so Solo mode can only redeem one.
        setButtonEnabled(getButton, this.canGenerateRecoveryCode());
        getButton.onPointerUpObservable.add(() => {
            void this.generateRecoveryCode(getButton, statusText);
        });

        const redeemButton = createThemedButton(
            "redeemRecoveryCodeButton",
            "Redeem Recovery Code",
            "secondary",
            "100%",
        );
        redeemButton.onPointerUpObservable.add(() => {
            statusText.isVisible = false;
            showRecoveryCodeRedeem((code) =>
                this.onRedeemRecoveryCode !== null
                    ? this.onRedeemRecoveryCode(code)
                    : Promise.resolve({ ok: false, error: "NOT_CONNECTED" }),
            );
        });

        parent.addControl(createEqualRow("onlineRecoveryRow", "46px", OPTION_GAP_PX, [getButton, redeemButton]));
        parent.addControl(statusText);
    }

    private canGenerateRecoveryCode(): boolean {
        return this.mode === "online" && this.onGenerateRecoveryCode !== null;
    }

    private async generateRecoveryCode(button: Button, statusText: TextBlock): Promise<void> {
        if (this.recoveryRequestInFlight || !this.canGenerateRecoveryCode()) {
            return;
        }
        if (this.onGenerateRecoveryCode === null) {
            this.showRecoveryStatus(statusText, "Online guest recovery is not available right now.");
            return;
        }
        this.recoveryRequestInFlight = true;
        setButtonEnabled(button, false);
        statusText.isVisible = false;

        let result: RecoveryCodeResult = { ok: false, error: "REQUEST_FAILED" };
        try {
            result = await this.onGenerateRecoveryCode();
        } catch {
            result = { ok: false, error: "REQUEST_FAILED" };
        } finally {
            this.recoveryRequestInFlight = false;
            if (!this.disposed) {
                setButtonEnabled(button, this.canGenerateRecoveryCode());
            }
        }

        if (this.disposed) {
            return;
        }
        if (result.ok) {
            showRecoveryCodeDisplay(result.recoveryCode);
            return;
        }
        this.showRecoveryStatus(statusText, this.recoveryErrorMessage(result.error));
    }

    private recoveryErrorMessage(error: string): string {
        switch (error) {
            case "NOT_CONNECTED":
                return "Not connected to the online service. Please try again.";
            case "RATE_LIMITED":
                return "Too many attempts. Please wait before trying again.";
            case "NO_SESSION":
                return "Your online session is not active. Return to the online table and try again.";
            default:
                return "Could not create a recovery code right now. Please try again.";
        }
    }

    private showRecoveryStatus(statusText: TextBlock, message: string): void {
        statusText.text = message;
        statusText.isVisible = true;
    }

    /** Adds a titled row of equal-width choices that fills the panel, and returns the buttons by key. */
    private addOptionRow<K extends string>(
        parent: StackPanel,
        title: string,
        namePrefix: string,
        options: SettingOption<K>[],
        onSelect: (key: K) => void,
    ): Map<K, Button> {
        parent.addControl(createSpacer("18px"));
        parent.addControl(createLabel(`${title}Label`, title));
        parent.addControl(createSpacer("6px"));

        const buttons = new Map<K, Button>();
        options.forEach(({ key, label }) => {
            const button = createThemedButton(`${namePrefix}${key}Button`, label, "secondary", "100%");
            button.onPointerUpObservable.add(() => onSelect(key));
            buttons.set(key, button);
        });
        parent.addControl(createEqualRow(`${title}Row`, "46px", OPTION_GAP_PX, [...buttons.values()]));
        return buttons;
    }

    private markSelected<K extends string>(buttons: Map<K, Button>, activeKey: K): void {
        buttons.forEach((button, key) => {
            applyButtonVariant(button, key === activeKey ? "primary" : "secondary");
        });
    }

    public getScene(): Scene {
        return this.scene;
    }
    public dispose(): void {
        this.disposed = true;
        closeActiveRecoveryDialog();
        Logger.debug("Disposing SettingsScene");
        this.guiTexture?.dispose();
        this.scene.dispose();
    }
}
