import { Scene } from "@babylonjs/core";
import { Button, Control } from "@babylonjs/gui";
import { BaseUI } from "./BaseUI";
import { BlackjackGame } from "../game/BlackjackGame";
import { GameState } from "../game/GameState";
import { Theme } from "./Theme";
import { WelcomeSign } from "./factories/WelcomeSign";

export class NavigationUI extends BaseUI {
    private game: BlackjackGame;
    private welcomeSign!: WelcomeSign;
    /** True from a Sit Down click until the sign has faded out and the player is seated. */
    private isSittingDown = false;
    private settingsButton!: Button;
    private onSitDown: () => void;
    private onOpenSettings: () => void;

    constructor(
        scene: Scene,
        game: BlackjackGame,
        onSitDown: () => void,
        onNewGameRequest: () => void,
        onOpenSettings: () => void,
        private readonly isAnimating: () => boolean,
    ) {
        super(scene, "NavigationUI");
        this.game = game;
        this.onSitDown = onSitDown;
        this.onOpenSettings = onOpenSettings;

        this.createButtons();
        this.update();
    }

    private createButtons(): void {
        this.welcomeSign = new WelcomeSign(this.scene, this.guiTexture, () => this.sitDown());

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

    /** Lets the sign fade out before the betting panel takes its place. */
    private sitDown(): void {
        if (this.isSittingDown) return;
        this.isSittingDown = true;
        this.welcomeSign.hide(() => {
            this.isSittingDown = false;
            this.onSitDown();
        });
    }

    private isSettingsDisabled(isAnimating: boolean): boolean {
        const state = this.game.getGameState();
        return (
            isAnimating ||
            state === GameState.Dealing ||
            state === GameState.DealerTurn ||
            this.game.getGameActions().isActionCurrentlyInProgress()
        );
    }

    public update(isAnimating: boolean = false): void {
        if (this.game.getGameState() === GameState.Initial && !this.isSittingDown) {
            this.welcomeSign.show();
        } else {
            this.welcomeSign.hide();
        }
        const settingsDisabled = this.isSettingsDisabled(isAnimating);
        this.settingsButton.isEnabled = !settingsDisabled;
        this.settingsButton.alpha = settingsDisabled ? 0.5 : 1;
    }

    public override dispose(): void {
        this.welcomeSign.dispose();
        super.dispose();
    }
}
