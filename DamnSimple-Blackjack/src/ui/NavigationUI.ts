import { Observer } from "@babylonjs/core/Misc/observable";
import { Scene } from "@babylonjs/core/scene";
import { Nullable } from "@babylonjs/core/types";
import { AdvancedDynamicTexture } from "@babylonjs/gui/2D/advancedDynamicTexture";
import { Button } from "@babylonjs/gui/2D/controls/button";
import { Control } from "@babylonjs/gui/2D/controls/control";
import { BaseUI } from "./BaseUI";
import { TableSession } from "../game/TableSession";
import { GameState } from "../game/GameState";
import { isBetweenHands } from "../game/BlackjackStation";
import { isFloorMapKey, isTableViewKey, KeyPress, welcomeShortcut } from "./Shortcuts";
import { WelcomeSign } from "./factories/WelcomeSign";
import {
    createFloorMapButton,
    createSettingsButton,
    createTableViewButton,
    createThemedButton,
    TableViewSwitch,
} from "./factories/ThemedControls";
import { WELCOME_SIGN } from "./WelcomeSignLayout";
import { UI_WELCOME_SIGN_OFFSET } from "../Constants";
import { getMultiplayerServiceUrl } from "../online/ClientConfig";

const WELCOME_SIGN_OFFSET_FRACTION = parseFloat(UI_WELCOME_SIGN_OFFSET) / 100;
const JOIN_BUTTON_HEIGHT_PX = 46;
const JOIN_BUTTON_GAP_PX = 12;
const MAX_FADE_STEP_MS = 50;
/** Just past the dealer's score. */
const FLOOR_MAP_LEFT_PX = 202;

export class NavigationUI extends BaseUI {
    private session: TableSession;
    private welcomeSign!: WelcomeSign;
    /** True from a Sit Down click until the sign has faded out and the player is seated. */
    private isSittingDown = false;
    private joinButton: Button | null = null;
    private joinButtonWanted = false;
    private joinButtonAlpha = 0;
    private joinButtonObserver: Nullable<Observer<Scene>> = null;
    private floorMapButton: Button | null = null;
    private changeView: (() => void) | null = null;
    private onSitDown: () => void;
    private onOpenSettings: () => void;
    private readonly onOpenOnline: (() => void) | undefined;

    /**
     * @param onOpenMap Opens the casino's floor map. A player who has one sat down from the floor, so they get no
     * welcome sign.
     * @param view Lets the player see the table from above. Left out where that is the only view.
     */
    constructor(
        guiRoot: AdvancedDynamicTexture,
        session: TableSession,
        onSitDown: () => void,
        onNewGameRequest: () => void,
        onOpenSettings: () => void,
        onJoinOnline?: () => void,
        private readonly onOpenMap?: () => void,
        private readonly view?: TableViewSwitch,
    ) {
        super(guiRoot, "NavigationUI");
        this.session = session;
        this.onSitDown = onSitDown;
        this.onOpenSettings = onOpenSettings;
        this.onOpenOnline = onJoinOnline;

        this.createButtons();
        this.update();
    }

    private createButtons(): void {
        this.welcomeSign = new WelcomeSign(this.scene, this.layer, () => this.sitDown());

        this.createJoinButton();

        this.layer.addControl(createSettingsButton(this.guiRoot, () => this.onOpenSettings()));
        if (this.onOpenMap !== undefined) {
            this.floorMapButton = createFloorMapButton(this.guiRoot, FLOOR_MAP_LEFT_PX, this.onOpenMap);
            this.layer.addControl(this.floorMapButton);
        }
        if (this.view !== undefined) {
            const { button, press } = createTableViewButton(this.guiRoot, FLOOR_MAP_LEFT_PX, this.view);
            this.changeView = press;
            this.layer.addControl(button);
        }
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
        this.layer.addControl(button);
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
        const virtualHeight = renderHeight * (this.guiRoot.idealWidth / renderWidth);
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

    /** Runs a key's shortcut on the welcome sign or the floor map. Returns false when the key does nothing here. */
    public handleKey(press: KeyPress): boolean {
        if (this.onOpenMap !== undefined && isFloorMapKey(press) && isBetweenHands(this.session)) {
            this.onOpenMap();
            return true;
        }
        if (this.changeView !== null && isTableViewKey(press)) {
            this.changeView();
            return true;
        }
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

    /** Online, a player's own hand is spelled out where the floor map button stands, until betting opens again. */
    private showsOwnCards(): boolean {
        return this.session.mode === "online" && this.session.getPlayerHands().some(({ cards }) => cards.length > 0);
    }

    private isWelcoming(): boolean {
        return this.onOpenMap === undefined && this.session.getGameState() === GameState.Initial && !this.isSittingDown;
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

    public update(): void {
        const showWelcome = this.isWelcoming();
        if (showWelcome) {
            this.welcomeSign.show();
        } else {
            this.welcomeSign.hide();
        }
        if (this.joinButton !== null) {
            this.setJoinButtonShown(this.session.mode === "solo" && showWelcome);
        }
        if (this.floorMapButton !== null) {
            this.floorMapButton.isVisible = isBetweenHands(this.session) && !this.showsOwnCards();
        }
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
