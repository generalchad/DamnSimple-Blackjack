import { Scene } from "@babylonjs/core";
import { Button, Control } from "@babylonjs/gui";
import { BaseUI } from "./BaseUI";
import { BlackjackGame } from "../game/BlackjackGame";
import { GameState } from "../game/GameState";
import { createThemedButton } from "./factories/ThemedControls";
import { Theme } from "./Theme";
import { UI_FELT_MESSAGE_OFFSET } from "../Constants";

export class NavigationUI extends BaseUI {
    private game: BlackjackGame;
    private sitDownButton!: Button;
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
        this.sitDownButton = createThemedButton("sitDownButton", "Sit Down", "primary", "220px");
        this.sitDownButton.fontSize = 19;
        this.sitDownButton.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        this.sitDownButton.verticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
        this.sitDownButton.top = UI_FELT_MESSAGE_OFFSET;
        this.sitDownButton.isVisible = false;
        this.sitDownButton.onPointerUpObservable.add(() => {
            this.onSitDown();
        });
        this.guiTexture.addControl(this.sitDownButton);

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
        this.sitDownButton.isVisible = this.game.getGameState() === GameState.Initial;
        const settingsDisabled = this.isSettingsDisabled(isAnimating);
        this.settingsButton.isEnabled = !settingsDisabled;
        this.settingsButton.alpha = settingsDisabled ? 0.5 : 1;
    }
}
