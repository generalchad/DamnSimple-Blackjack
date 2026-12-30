// src/ui/gameui-ts
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { BlackjackCommand, isBetweenHands, MAIN_BET } from "../game/BlackjackStation";
import { TableSession } from "../game/TableSession";
import { GameState } from "../game/GameState";
import { describeHouseRules } from "../game/rules/HouseRulesText";
import { ActionColumnUI } from "./ActionColumnUI";
import { BettingUI } from "./BettingUI";
import { StatusUI } from "./StatusUI";
import { ConfirmDialog } from "./factories/DialogFactory";
import type { TableViewSwitch } from "./factories/ThemedControls";
import { HudHost, HudStation } from "./HudHost";
import { KeyPress } from "./Shortcuts";
import { TableMessage } from "./StatusStrip";
import { NavigationUI } from "./NavigationUI";
import { SeatHudUI } from "./SeatHudUI";
import { TableStatusPresentation } from "../scenes/components/TableStatusModel";
import { Logger } from "../utils/Logger";

/** The ways back to the casino floor, for a player who sat down from it. */
export interface WayToFloor {
    readonly onStandUp: () => void;
    /**
     * Opens the floor map over the table. For a player who goes elsewhere, `leave` gives up their seat and then
     * calls `go`. If a bet is at stake by then it asks first, and does nothing if they stay.
     */
    readonly openMap: (leave: (go: () => void) => void) => void;
    /** Closes the floor map if it is open. */
    readonly closeMap: () => void;
}

/** What a player's own body at the table hears of. */
export interface SeatAtTable {
    readonly view: TableViewSwitch;
    /** The player pressed a button of a hand. */
    perform(command: BlackjackCommand): void;
}

/** The panels of a Blackjack table, solo or online. A panel created later draws over the earlier ones. */
export class GameUI implements HudStation {
    private session: TableSession;
    private readonly hud: HudHost;
    private seatHudUI: SeatHudUI | null = null;
    private bettingUI: BettingUI;
    private actionColumnUI: ActionColumnUI<BlackjackCommand>;
    private statusUI: StatusUI;
    private navigationUI: NavigationUI;

    private onOpenSettings: () => void;
    /** Callback to GameController/GameScene to request clearing visual elements (cards). */
    private onClearTableRequest: () => void;
    private readonly onReturnToSolo: (() => void) | undefined;
    private readonly isAnimating: () => boolean;

    /**
     * Initializes a new instance of the GameUI class.
     * @param hud What the panels are drawn on. It outlives this table.
     * @param tableRoot The 3D table, which the seat badges follow.
     * @param session The table session supplying game state and actions.
     * @param onOpenSettings A callback to open the game settings, passed to NavigationUI.
     * @param onClearTableRequest A callback to request clearing visual elements (cards) on the game table.
     * @param isAnimating A callback returning whether a visual animation is in progress.
     * @param onBetChanged Called with the bet on the betting panel whenever it changes.
     * @param onJoinOnline A callback to join an open online table from the welcome sign.
     * @param onReturnToSolo A callback to return to the offline solo table.
     * @param onStatusChanged Called when the table-surface status text or tone changes.
     * @param floor Where a player who sat down from the casino floor goes back to. Without it they get the welcome
     * sign.
     * @param seat The player's own body at the table. Without it they only see the table from above.
     */
    constructor(
        hud: HudHost,
        tableRoot: TransformNode,
        session: TableSession,
        onOpenSettings: () => void,
        onClearTableRequest: () => void, // Callback to clear visuals
        isAnimating: () => boolean = () => false,
        onBetChanged: (bet: number) => void = () => {},
        onJoinOnline?: () => void,
        onReturnToSolo?: () => void,
        onStatusChanged: (status: TableStatusPresentation) => void = () => {},
        private readonly floor?: WayToFloor,
        private readonly seat?: SeatAtTable,
    ) {
        this.hud = hud;
        this.session = session;
        this.onOpenSettings = onOpenSettings;
        this.onClearTableRequest = onClearTableRequest;
        this.onReturnToSolo = onReturnToSolo;
        this.isAnimating = isAnimating;
        Logger.debug("[GameUI] Initializing...");

        if (session.mode === "online") {
            this.seatHudUI = new SeatHudUI(hud.root, tableRoot, () => session.getOnlineTableView());
        }
        this.statusUI = new StatusUI(hud.root, session, onReturnToSolo, onStatusChanged);
        this.navigationUI = new NavigationUI(
            hud.root,
            session,
            this.onSitDown.bind(this),
            // this.onLeaveTable.bind(this), // Removed from NavigationUI
            this.onNewGameRequest.bind(this),
            this.onOpenSettings,
            onJoinOnline,
            floor && (() => floor.openMap((go) => this.onLeaveTable(go))),
            seat?.view,
        );
        this.bettingUI = new BettingUI(
            hud.root,
            session,
            (bets) => this.onConfirmBet(bets[MAIN_BET]),
            (bets) => {
                onBetChanged(bets[MAIN_BET]);
                this.statusUI.setPendingBet(bets[MAIN_BET]);
            },
        );

        this.actionColumnUI = new ActionColumnUI(hud.root, session, (command) => this.onAction(command), isAnimating);

        hud.attach(this);
        Logger.debug("[GameUI] Initialized");
        this.update();
    }

    // --- UI Action Handlers ---

    /** Offers a key to each panel in turn. */
    public handleKey(press: KeyPress): boolean {
        return [this.navigationUI, this.bettingUI, this.actionColumnUI].some((panel) => panel.handleKey(press));
    }

    /** What the table plays by, in plain words. */
    public getHouseRules(): string[] {
        return describeHouseRules(this.session.getRulesConfig());
    }

    public getTableMessage(): TableMessage | null {
        return this.statusUI.getTableMessage();
    }

    /** Runs an action button. Replaying and leaving also clear the table or ask first, so they go through the panels. */
    private onAction(command: BlackjackCommand): void {
        this.seat?.perform(command);
        switch (command) {
            case "sameBet":
                this.onNewGameRequest();
                break;
            case "changeBet":
                this.session.performAction(command);
                setTimeout(() => this.update(), 0);
                break;
            case "leave":
                this.onLeaveTable();
                break;
            default:
                this.session.performAction(command);
        }
    }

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
     * @param go Takes the player on from here. Without a floor to go to, solo players get the welcome sign.
     */
    private onLeaveTable(go = this.floor?.onStandUp): void {
        Logger.debug("[GameUI] === Leave Table action triggered ===");
        if (this.session.mode === "online") {
            const leave = (): void => {
                this.session.leaveTable();
                (go ?? this.onReturnToSolo)?.();
            };
            const onlineView = this.session.getOnlineTableView();
            if (onlineView !== null && onlineView.leaveRequiresWarning) {
                ConfirmDialog.show(
                    this.hud.root,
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
            if (go !== undefined) {
                go();
                return;
            }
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

    /** The shared root is already scaled; the seat badges undo the part they have no room for. */
    public applyUIScale(scaleFactor: number): void {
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
        if (!isBetweenHands(this.session)) {
            // The hand needs the player's attention.
            this.floor?.closeMap();
        }
        this.seatHudUI?.update();
        this.statusUI.update();
        this.navigationUI.update();
        this.bettingUI.update();
        this.actionColumnUI.update(isAnimating);
        this.hud.update();
    }

    /**
     * Removes this table's panels from the HUD, which stays for the next table.
     */
    public dispose(): void {
        Logger.debug("[GameUI] Disposing GameUI elements");
        this.hud.detach();
        this.seatHudUI?.dispose();
        this.statusUI?.dispose();
        this.navigationUI?.dispose();
        this.bettingUI?.dispose();
        this.actionColumnUI?.dispose();
    }
}
