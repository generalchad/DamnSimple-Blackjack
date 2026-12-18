// src/ui/gameui-ts
// Pass the new callback to GameActionUI constructor
import { Scene } from "@babylonjs/core";
import { BlackjackGame } from "../game/BlackjackGame";
import { GameState } from "../game/GameState";
import { BettingUI } from "./BettingUI";
import { GameActionUI } from "./GameActionUI";
import { StatusUI } from "./StatusUI";
import { NavigationUI } from "./NavigationUI";
import { Logger } from "../utils/Logger";

export class GameUI {
    private game: BlackjackGame;
    private bettingUI: BettingUI;
    private gameActionUI: GameActionUI;
    private statusUI: StatusUI;
    private navigationUI: NavigationUI;

    private onOpenSettings: () => void;
    /** Callback to GameController/GameScene to request clearing visual elements (cards). */
    private onClearTableRequest: () => void;

    /**
     * Initializes a new instance of the GameUI class.
     * @param scene The BabylonJS scene to render UI controls in.
     * @param game The BlackjackGame instance to interact with.
     * @param onOpenSettings A callback to open the game settings, passed to NavigationUI.
     * @param onClearTableRequest A callback to request clearing visual elements (cards) on the game table.
     * @param isAnimating A callback returning whether a visual animation is in progress.
     * @param onBetChanged Called with the bet on the betting panel whenever it changes.
     */
    constructor(
        scene: Scene,
        game: BlackjackGame,
        onOpenSettings: () => void,
        onClearTableRequest: () => void, // Callback to clear visuals
        isAnimating: () => boolean = () => false,
        onBetChanged: (bet: number) => void = () => {},
    ) {
        this.game = game;
        this.onOpenSettings = onOpenSettings;
        this.onClearTableRequest = onClearTableRequest;
        Logger.debug("[GameUI] Initializing...");

        this.statusUI = new StatusUI(scene, game);
        this.navigationUI = new NavigationUI(
            scene,
            game,
            this.onSitDown.bind(this),
            // this.onLeaveTable.bind(this), // Removed from NavigationUI
            this.onNewGameRequest.bind(this),
            this.onOpenSettings,
            isAnimating,
        );
        this.bettingUI = new BettingUI(scene, game, this.onConfirmBet.bind(this), onBetChanged);

        this.gameActionUI = new GameActionUI(
            scene,
            game,
            this.onNewGameRequest.bind(this),
            () => this.update(),
            this.onLeaveTable.bind(this), // Added onLeaveTable callback
            isAnimating,
        );

        Logger.debug("[GameUI] Initialized");
        this.update();
    }

    // --- UI Action Handlers ---

    /**
     * Handles the "Sit Down" action from NavigationUI.
     * Sets the game state to Betting and updates the UI.
     */
    private onSitDown(): void {
        Logger.debug("[GameUI] === Sit Down action triggered ===");
        this.game.getGameActions().setGameState(GameState.Betting);
        this.update();
    }

    /**
     * Handles the "Confirm Bet" action from BettingUI.
     * Requests to clear the table and starts a new game with the specified bet.
     * @param bet The bet amount confirmed by the player.
     */
    private onConfirmBet(bet: number): void {
        Logger.debug(`[GameUI] === Confirm Bet action triggered. Bet: ${bet} ===`);
        Logger.debug("[GameUI]   -> Requesting table clear...");
        this.onClearTableRequest();
        Logger.debug("[GameUI]   -> Calling game.startNewGame...");
        const success = this.game.startNewGame(bet);
        if (success) {
            Logger.debug("[GameUI]   -> game.startNewGame returned true. Performing immediate UI update.");
            this.update();
        } else {
            Logger.error("[GameUI]   -> game.startNewGame returned false. Performing UI update.");
            this.update();
        }
    }

    /**
     * Handles the "Leave Table" action from NavigationUI.
     * Sets the game state to Initial, clears the table, and updates the UI.
     * This action is only valid during Betting, GameOver, or Initial states.
     */
    private onLeaveTable(): void {
        Logger.debug("[GameUI] === Leave Table action triggered ===");
        const currentState = this.game.getGameState();
        if (
            currentState === GameState.Betting ||
            currentState === GameState.GameOver ||
            currentState === GameState.Initial
        ) {
            Logger.debug("[GameUI]   -> Setting game state to Initial.");
            this.game.getGameActions().setGameState(GameState.Initial);
            this.game.setCurrentBet(0);
            Logger.debug("[GameUI]   -> Requesting table clear.");
            this.onClearTableRequest();
            this.update();
        } else {
            Logger.warn(
                `[GameUI] Cannot leave table during active player/dealer turn (State: ${GameState[currentState]}).`,
            );
        }
    }

    /**
     * Handles the "New Game" action from NavigationUI.
     * Requests to clear the table and starts a new game with the same bet amount as the previous round.
     * This action is only valid during GameOver state.
     */
    private onNewGameRequest(): void {
        Logger.debug("[GameUI] === New Game request action (Same Bet) triggered ===");

        if (this.game.getGameState() !== GameState.GameOver) {
            Logger.warn(
                `[GameUI] New Game request ignored: Not in GameOver state (State: ${GameState[this.game.getGameState()]}).`,
            );
            return;
        }

        const lastBet = this.game.getGameActions().getLastBet();
        Logger.debug(`[GameUI]   -> Attempting to use last bet amount: ${lastBet}`);

        Logger.debug("[GameUI]   -> Requesting table clear...");
        this.onClearTableRequest();
        Logger.debug("[GameUI]   -> Calling game.startNewGame with last bet...");
        const success = this.game.startNewGame(lastBet);

        if (success) {
            Logger.debug("[GameUI]   -> game.startNewGame returned true. Performing immediate UI update.");
            this.update();
        } else {
            Logger.error("[GameUI]   -> game.startNewGame returned false. Switching to Betting state.");
            this.game.getGameActions().setGameState(GameState.Betting);
            this.update();
        }
    }

    // --- Other Methods ---
    /**
     * Sets the currency sign used to display monetary values in the UI.
     * Updates the display immediately.
     * @param sign The currency sign to use.
     */
    public setCurrencySign(sign: string): void {
        this.statusUI.setCurrencySign(sign);
        this.bettingUI.setCurrencySign(sign);
        this.update();
    }

    /**
     * Applies a UI scale factor to all sub-UI components.
     * @param scaleFactor The scale factor to apply.
     */
    public applyUIScale(scaleFactor: number): void {
        Logger.debug(`%c[GameUI] Applying UI Scale: ${scaleFactor}`, "color: orange");
        this.statusUI.applyUIScale(scaleFactor);
        this.navigationUI.applyUIScale(scaleFactor);
        this.bettingUI.applyUIScale(scaleFactor);
        this.gameActionUI.applyUIScale(scaleFactor);
    }

    /**
     * Central update function for the entire Game UI.
     * Calls update on all sub-UI components, passing the animation status.
     * @param isAnimating Flag indicating if a visual animation (deal, flip) is in progress.
     */
    public update(isAnimating: boolean = false): void {
        Logger.debug(
            `%c[GameUI] Update called. State: ${GameState[this.game.getGameState()]}, Animating: ${isAnimating}`,
            "color: dodgerblue",
        );
        this.statusUI.update();
        this.navigationUI.update(isAnimating);
        this.bettingUI.update();
        this.gameActionUI.update(isAnimating);
    }

    /**
     * Disposes of all UI elements and their resources.
     * This method should be called when the game is over or when the UI is no longer needed.
     */
    public dispose(): void {
        Logger.debug("[GameUI] Disposing GameUI elements");
        this.statusUI?.dispose();
        this.navigationUI?.dispose();
        this.bettingUI?.dispose();
        this.gameActionUI?.dispose();
    }
}
