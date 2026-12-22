// src/ui/gameui-ts
// Pass the new callback to GameActionUI constructor
import { Scene } from "@babylonjs/core/scene";
import { AdvancedDynamicTexture } from "@babylonjs/gui/2D/advancedDynamicTexture";
import { TableSession } from "../game/TableSession";
import { GameState } from "../game/GameState";
import { BettingUI } from "./BettingUI";
import { GameActionUI } from "./GameActionUI";
import { StatusUI } from "./StatusUI";
import { ConfirmDialog } from "./factories/DialogFactory";
import { createGuiRoot, setGuiRootScale } from "./GuiRoot";
import { belongsToFocused, isShortcutPress } from "./Shortcuts";
import { NavigationUI } from "./NavigationUI";
import { SeatHudUI } from "./SeatHudUI";
import { SettingsOptions, SettingsUI } from "./SettingsUI";
import { TableStatusPresentation } from "../scenes/components/TableStatusModel";
import { Logger } from "../utils/Logger";

export class GameUI {
    private session: TableSession;
    /** Holds every panel. A panel created later draws over the earlier ones, and dialogs over them all. */
    private readonly guiRoot: AdvancedDynamicTexture;
    private seatHudUI: SeatHudUI | null = null;
    private bettingUI: BettingUI;
    private gameActionUI: GameActionUI;
    private statusUI: StatusUI;
    private navigationUI: NavigationUI;
    /** Null while Settings is closed. */
    private settingsUI: SettingsUI | null = null;

    private onOpenSettings: () => void;
    /** Callback to GameController/GameScene to request clearing visual elements (cards). */
    private onClearTableRequest: () => void;
    private readonly onReturnToSolo: (() => void) | undefined;
    private readonly isAnimating: () => boolean;
    private isVisible = true;

    /**
     * Initializes a new instance of the GameUI class.
     * @param scene The BabylonJS scene to render UI controls in.
     * @param session The table session supplying game state and actions.
     * @param onOpenSettings A callback to open the game settings, passed to NavigationUI.
     * @param onClearTableRequest A callback to request clearing visual elements (cards) on the game table.
     * @param isAnimating A callback returning whether a visual animation is in progress.
     * @param onBetChanged Called with the bet on the betting panel whenever it changes.
     * @param onJoinOnline A callback to join an open online table from the welcome sign.
     * @param onReturnToSolo A callback to return to the offline solo table.
     * @param onStatusChanged Called when the table-surface status text or tone changes.
     */
    constructor(
        scene: Scene,
        session: TableSession,
        onOpenSettings: () => void,
        onClearTableRequest: () => void, // Callback to clear visuals
        isAnimating: () => boolean = () => false,
        onBetChanged: (bet: number) => void = () => {},
        onJoinOnline?: () => void,
        onReturnToSolo?: () => void,
        onStatusChanged: (status: TableStatusPresentation) => void = () => {},
    ) {
        this.session = session;
        this.onOpenSettings = onOpenSettings;
        this.onClearTableRequest = onClearTableRequest;
        this.onReturnToSolo = onReturnToSolo;
        this.isAnimating = isAnimating;
        Logger.debug("[GameUI] Initializing...");

        this.guiRoot = createGuiRoot(scene, "GameUI");
        if (session.mode === "online") {
            this.seatHudUI = new SeatHudUI(this.guiRoot, () => session.getOnlineTableView());
        }
        this.statusUI = new StatusUI(this.guiRoot, session, onReturnToSolo, onStatusChanged);
        this.navigationUI = new NavigationUI(
            this.guiRoot,
            session,
            this.onSitDown.bind(this),
            // this.onLeaveTable.bind(this), // Removed from NavigationUI
            this.onNewGameRequest.bind(this),
            this.onOpenSettings,
            onJoinOnline,
        );
        this.bettingUI = new BettingUI(this.guiRoot, session, this.onConfirmBet.bind(this), (bet) => {
            onBetChanged(bet);
            this.statusUI.setPendingBet(bet);
        });

        this.gameActionUI = new GameActionUI(
            this.guiRoot,
            session,
            this.onNewGameRequest.bind(this),
            () => this.update(),
            this.onLeaveTable.bind(this), // Added onLeaveTable callback
            isAnimating,
        );

        // On the window, so shortcuts work before the player has clicked the table.
        window.addEventListener("keydown", this.onKeyDown);
        Logger.debug("[GameUI] Initialized");
        this.update();
    }

    // --- UI Action Handlers ---

    /** Offers a key to each panel in turn, unless a dialog or a focused field should have it. */
    private readonly onKeyDown = (event: KeyboardEvent): void => {
        if (
            !this.isVisible ||
            event.defaultPrevented ||
            !isShortcutPress(event) ||
            belongsToFocused(event, document.activeElement as HTMLElement | null) ||
            ConfirmDialog.isOpen() ||
            document.querySelector('[aria-modal="true"]') !== null
        ) {
            return;
        }
        // Settings covers the table, so the table's keys wait until it closes.
        const panels =
            this.settingsUI !== null ? [this.settingsUI] : [this.navigationUI, this.bettingUI, this.gameActionUI];
        if (panels.some((panel) => panel.handleKey(event))) {
            event.preventDefault();
        }
    };

    /**
     * Handles the "Sit Down" action from NavigationUI.
     * Sets the game state to Betting and updates the UI.
     */
    private onSitDown(): void {
        Logger.debug("[GameUI] === Sit Down action triggered ===");
        this.session.sitDown();
        this.update();
    }

    /**
     * Handles the "Confirm Bet" action from BettingUI.
     * Requests to clear the table and starts a new game with the specified bet.
     * @param bet The bet amount confirmed by the player.
     */
    private onConfirmBet(bet: number): void {
        Logger.debug(`[GameUI] === Confirm Bet action triggered. Bet: ${bet} ===`);
        if (this.session.mode === "solo") {
            Logger.debug("[GameUI]   -> Requesting table clear...");
            this.onClearTableRequest();
        }
        Logger.debug("[GameUI]   -> Calling session.confirmBet...");
        const success = this.session.confirmBet(bet);
        if (success) {
            Logger.debug("[GameUI]   -> session.confirmBet returned true. Performing immediate UI update.");
            this.update();
        } else {
            Logger.error("[GameUI]   -> session.confirmBet returned false. Performing UI update.");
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
        if (this.session.mode === "online") {
            const leave = (): void => {
                this.session.leaveTable();
                if (this.onReturnToSolo) {
                    this.onReturnToSolo();
                }
            };
            const onlineView = this.session.getOnlineTableView();
            if (onlineView !== null && onlineView.leaveRequiresWarning) {
                ConfirmDialog.show(
                    this.guiRoot,
                    {
                        title: "Leave table?",
                        message:
                            "You have an active bet. Leaving will stand your remaining hands without refunding your bet.",
                        confirmLabel: "Leave Table",
                        isDestructive: true,
                    },
                    leave,
                );
            } else {
                leave();
            }
            return;
        }
        const currentState = this.session.getGameState();
        if (
            currentState === GameState.Betting ||
            currentState === GameState.GameOver ||
            currentState === GameState.Initial
        ) {
            Logger.debug("[GameUI]   -> Setting game state to Initial.");
            this.session.leaveTable();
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

        if (this.session.getGameState() !== GameState.GameOver) {
            Logger.warn(
                `[GameUI] New Game request ignored: Not in GameOver state (State: ${GameState[this.session.getGameState()]}).`,
            );
            return;
        }

        if (this.session.mode === "solo") {
            Logger.debug("[GameUI]   -> Requesting table clear...");
            this.onClearTableRequest();
        }
        Logger.debug("[GameUI]   -> Calling session.sameBet...");
        const success = this.session.sameBet();

        if (success) {
            Logger.debug("[GameUI]   -> session.sameBet returned true. Performing immediate UI update.");
            this.update();
        } else {
            Logger.error("[GameUI]   -> session.sameBet returned false. Performing UI update.");
            this.update();
        }
    }

    /** Opens Settings over the table, which carries on underneath. */
    public openSettings(options: SettingsOptions): void {
        if (this.settingsUI !== null) {
            return;
        }
        this.settingsUI = new SettingsUI(
            this.guiRoot,
            options,
            () => this.statusUI.getTableMessage(),
            () => this.closeSettings(),
        );
    }

    private closeSettings(): void {
        this.settingsUI?.dispose();
        this.settingsUI = null;
    }

    public setVisible(visible: boolean): void {
        this.isVisible = visible;
        this.guiRoot.rootContainer.isVisible = visible;
    }

    /**
     * Sets the currency sign used to display monetary values in the UI.
     * Updates the display immediately.
     * @param sign The currency sign to use.
     */
    public setCurrencySign(sign: string): void {
        this.statusUI.setCurrencySign(sign);
        this.bettingUI.setCurrencySign(sign);
        this.seatHudUI?.setCurrencySign(sign);
        this.update(this.isAnimating());
    }

    /**
     * Applies a UI scale factor to every panel.
     * @param scaleFactor The scale factor to apply.
     */
    public applyUIScale(scaleFactor: number): void {
        Logger.debug(`%c[GameUI] Applying UI Scale: ${scaleFactor}`, "color: orange");
        setGuiRootScale(this.guiRoot, scaleFactor);
        this.seatHudUI?.applyUIScale(scaleFactor);
    }

    /**
     * Central update function for the entire Game UI.
     * Calls update on all sub-UI components, passing the animation status.
     * @param isAnimating Flag indicating if a visual animation (deal, flip) is in progress.
     */
    public update(isAnimating: boolean = false): void {
        Logger.debug(
            `%c[GameUI] Update called. State: ${GameState[this.session.getGameState()]}, Animating: ${isAnimating}`,
            "color: dodgerblue",
        );
        this.seatHudUI?.update();
        this.statusUI.update();
        this.navigationUI.update();
        this.bettingUI.update();
        this.gameActionUI.update(isAnimating);
        this.settingsUI?.update();
    }

    /**
     * Disposes of all UI elements and their resources.
     * This method should be called when the game is over or when the UI is no longer needed.
     */
    public dispose(): void {
        Logger.debug("[GameUI] Disposing GameUI elements");
        window.removeEventListener("keydown", this.onKeyDown);
        this.closeSettings();
        this.seatHudUI?.dispose();
        this.statusUI?.dispose();
        this.navigationUI?.dispose();
        this.bettingUI?.dispose();
        this.gameActionUI?.dispose();
        this.guiRoot.dispose();
    }
}
