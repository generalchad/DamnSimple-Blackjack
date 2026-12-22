import { Nullable, Observer, Scene } from "@babylonjs/core";
import { Button, Control } from "@babylonjs/gui";
import { BaseUI } from "./BaseUI";
import { TableSession } from "../game/TableSession";
import { GameState } from "../game/GameState";
import { Theme } from "./Theme";
import { KeyPress, welcomeShortcut } from "./Shortcuts";
import { WelcomeSign } from "./factories/WelcomeSign";
import { createThemedButton } from "./factories/ThemedControls";
import { WELCOME_SIGN } from "./WelcomeSignLayout";
import { UI_WELCOME_SIGN_OFFSET } from "../Constants";
import { getMultiplayerServiceUrl } from "../online/ClientConfig";

const WELCOME_SIGN_OFFSET_FRACTION = parseFloat(UI_WELCOME_SIGN_OFFSET) / 100;
const JOIN_BUTTON_HEIGHT_PX = 46;
const JOIN_BUTTON_GAP_PX = 12;
const MAX_FADE_STEP_MS = 50;

export class NavigationUI extends BaseUI {
    private session: TableSession;
    private welcomeSign!: WelcomeSign;
    /** True from a Sit Down click until the sign has faded out and the player is seated. */
    private isSittingDown = false;
    private settingsButton!: Button;
    private joinButton: Button | null = null;
    private joinButtonWanted = false;
    private joinButtonAlpha = 0;
    private joinButtonObserver: Nullable<Observer<Scene>> = null;
    private onSitDown: () => void;
    private onOpenSettings: () => void;
    private readonly onOpenOnline: (() => void) | undefined;

    constructor(
        scene: Scene,
        session: TableSession,
        onSitDown: () => void,
        onNewGameRequest: () => void,
        onOpenSettings: () => void,
        private readonly isAnimating: () => boolean,
        onJoinOnline?: () => void,
    ) {
        super(scene, "NavigationUI");
        this.session = session;
        this.onSitDown = onSitDown;
        this.onOpenSettings = onOpenSettings;
        this.onOpenOnline = onJoinOnline;

        this.createButtons();
        this.update();
    }

    private createButtons(): void {
        this.welcomeSign = new WelcomeSign(this.scene, this.guiTexture, () => this.sitDown());

        this.createJoinButton();

        this.settingsButton = Button.CreateSimpleButton("settingsButton", "⚙️");
        this.settingsButton.width = "46px";
        this.settingsButton.height = "46px";
        this.settingsButton.cornerRadius = Theme.radius.control;
        this.settingsButton.background = Theme.color.surface;
        this.settingsButton.color = Theme.color.brass;
        this.settingsButton.thickness = 2;
        this.settingsButton.fontFamily = Theme.fontFamily;
        this.settingsButton.fontSize = 24;
        this.settingsButton.shadowColor = Theme.color.shadow;
        this.settingsButton.shadowBlur = 12;
        this.settingsButton.shadowOffsetY = 4;
        if (this.settingsButton.textBlock) {
            this.settingsButton.textBlock.color = Theme.color.text;
        }
        this.settingsButton.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_RIGHT;
        this.settingsButton.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
        this.settingsButton.top = "15px";
        this.settingsButton.left = "-15px";
        this.settingsButton.onPointerUpObservable.add(() => {
            // Opening Settings disposes the table, so recheck moves that began after pointer-down.
            if (!this.settingsButton.isEnabled || this.isSettingsDisabled(this.isAnimating())) return;
            this.onOpenSettings();
        });
        this.guiTexture.addControl(this.settingsButton);
    }

    private createJoinButton(): void {
        if (this.session.mode !== "solo" || getMultiplayerServiceUrl() === null || this.onOpenOnline === undefined) {
            return;
        }
        const button = createThemedButton("joinOnlineButton", "Join an open table", "neon", "280px");
        button.height = `${JOIN_BUTTON_HEIGHT_PX}px`;
        button.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        button.verticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
        button.isVisible = false;
        button.alpha = 0;
        button.onPointerUpObservable.add(() => this.joinOnline());
        this.guiTexture.addControl(button);
        this.joinButton = button;
        this.positionJoinButton();
        this.joinButtonObserver = this.scene.onBeforeRenderObservable.add(() => {
            this.stepJoinButtonFade();
            if (this.joinButton?.isVisible) {
                this.positionJoinButton();
            }
        });
    }

    private positionJoinButton(): void {
        if (this.joinButton === null) {
            return;
        }
        const renderWidth = this.engine.getRenderWidth();
        const renderHeight = this.engine.getRenderHeight();
        if (renderWidth <= 0 || renderHeight <= 0) {
            return;
        }
        const virtualHeight = renderHeight * (this.guiTexture.idealWidth / renderWidth);
        const signCenterOffset = virtualHeight * WELCOME_SIGN_OFFSET_FRACTION;
        const buttonCenter =
            signCenterOffset + WELCOME_SIGN.height / 2 + JOIN_BUTTON_GAP_PX + JOIN_BUTTON_HEIGHT_PX / 2;
        const top = `${Math.round(buttonCenter)}px`;
        if (this.joinButton.top !== top) {
            this.joinButton.top = top;
        }
    }

    private setJoinButtonShown(visible: boolean): void {
        if (this.joinButton === null) {
            return;
        }
        this.joinButtonWanted = visible;
        this.joinButton.isHitTestVisible = visible;
        if (visible && !this.joinButton.isVisible) {
            this.joinButton.isVisible = true;
            this.joinButton.alpha = this.joinButtonAlpha;
        }
    }

    private stepJoinButtonFade(): void {
        const button = this.joinButton;
        if (button === null) {
            return;
        }
        // First frame can report deltaTime === 0; never clear hit testing while the button is wanted.
        button.isHitTestVisible = this.joinButtonWanted;
        const target = this.joinButtonWanted ? 1 : 0;
        if (this.joinButtonAlpha === target) {
            button.isVisible = target > 0;
            return;
        }
        const deltaMs = Math.min(this.scene.getEngine().getDeltaTime(), MAX_FADE_STEP_MS);
        const durationMs = this.joinButtonWanted ? WELCOME_SIGN.fade.inMs : WELCOME_SIGN.fade.outMs;
        const step = durationMs > 0 ? deltaMs / durationMs : 1;
        this.joinButtonAlpha = this.joinButtonWanted
            ? Math.min(1, this.joinButtonAlpha + step)
            : Math.max(0, this.joinButtonAlpha - step);
        button.alpha = this.joinButtonAlpha;
        button.isVisible = this.joinButtonAlpha > 0;
    }

    private joinOnline(): void {
        if (this.joinButtonWanted) {
            this.onOpenOnline?.();
        }
    }

    /** Runs the welcome sign's shortcut for a key. Returns false when the key does nothing here. */
    public handleKey(press: KeyPress): boolean {
        const shortcut = this.isWelcoming() ? welcomeShortcut(press) : null;
        switch (shortcut) {
            case "sitDown":
                this.sitDown();
                return true;
            case "join":
                this.joinOnline();
                return true;
            case null:
                return false;
        }
    }

    private isWelcoming(): boolean {
        return this.session.getGameState() === GameState.Initial && !this.isSittingDown;
    }

    /** Lets the sign fade out before the betting panel takes its place. */
    private sitDown(): void {
        if (this.isSittingDown) return;
        this.isSittingDown = true;
        this.setJoinButtonShown(false);
        this.welcomeSign.hide(() => {
            this.isSittingDown = false;
            this.onSitDown();
        });
    }

    private isSettingsDisabled(isAnimating: boolean): boolean {
        if (this.session.mode === "online") {
            return isAnimating;
        }
        const state = this.session.getGameState();
        return (
            isAnimating ||
            state === GameState.Dealing ||
            state === GameState.DealerTurn ||
            this.session.isActionInProgress()
        );
    }

    public update(isAnimating: boolean = false): void {
        const showWelcome = this.isWelcoming();
        if (showWelcome) {
            this.welcomeSign.show();
        } else {
            this.welcomeSign.hide();
        }
        if (this.joinButton !== null) {
            this.setJoinButtonShown(this.session.mode === "solo" && showWelcome);
        }
        const settingsDisabled = this.isSettingsDisabled(isAnimating);
        this.settingsButton.isEnabled = !settingsDisabled;
        this.settingsButton.alpha = settingsDisabled ? 0.5 : 1;
    }

    public override applyUIScale(scaleFactor: number): void {
        super.applyUIScale(scaleFactor);
        this.positionJoinButton();
    }

    public override dispose(): void {
        if (this.joinButtonObserver !== null) {
            this.scene.onBeforeRenderObservable.remove(this.joinButtonObserver);
            this.joinButtonObserver = null;
        }
        this.welcomeSign.dispose();
        this.joinButton?.dispose();
        super.dispose();
    }
}
