// src/game/GameActions.ts
import { Card } from "./Card";
import { GameState, GameResult } from "./GameState";
import { HandManager } from "./HandManager";
import { PlayerFunds } from "./PlayerFunds";
import { HandEvaluator } from "./rules/HandEvaluator";
import { GameStorage } from "./GameStorage";
import { BlackjackGame, PlayerHandInfo } from "./BlackjackGame";
import { Constants } from "../Constants";
import { AnimationSink, NOOP_ANIMATION_SINK } from "./animation";
import { DealingSequencer, DealingSequencerCoordinator } from "./actions/DealingSequencer";
import { PlayerActions, PlayerActionsCoordinator } from "./actions/PlayerActions";
import { DealerAI, DealerAICoordinator } from "./actions/DealerAI";
import { RoundSettlement, RoundSettlementCoordinator } from "./actions/RoundSettlement";
import { Logger } from "../utils/Logger";

export class GameActions
    implements DealingSequencerCoordinator, PlayerActionsCoordinator, DealerAICoordinator, RoundSettlementCoordinator
{
    private blackjackGame: BlackjackGame;
    private handManager: HandManager;
    private playerFunds: PlayerFunds;
    private gameState: GameState = GameState.Initial;
    private gameResult: GameResult = GameResult.InProgress;
    private currentBet: number = 0;
    private lastBet: number = 10;

    // Insurance specific state for the current round, managed by GameActions
    private insuranceOfferOpen: boolean = false;
    private insuranceOfferResolved: boolean = false;
    private insuranceBetAmount: number = 0;
    private insuranceResultMessage: string = "";

    private animationSink: AnimationSink = NOOP_ANIMATION_SINK;
    /** Flag indicating if the initial 4-card deal sequence is currently active. */
    private isDealingInitialSequence: boolean = false;
    /** Flag indicating if an async deal/rearrange/flip step is currently awaiting the sink. */
    private isActionInProgress: boolean = false;
    /** Tracks the latest in-flight async sequence launched by synchronous entry points. */
    private pendingActionPromise: Promise<void> = Promise.resolve();

    private roundSettlement: RoundSettlement;
    private dealingSequencer: DealingSequencer;
    private playerActions: PlayerActions;
    private dealerAI: DealerAI;

    constructor(blackjackGame: BlackjackGame, handManager: HandManager, playerFunds: PlayerFunds) {
        this.blackjackGame = blackjackGame;
        this.handManager = handManager;
        this.playerFunds = playerFunds;

        this.roundSettlement = new RoundSettlement(this);
        this.dealingSequencer = new DealingSequencer(this);
        this.playerActions = new PlayerActions(this);
        this.dealerAI = new DealerAI(this, this.roundSettlement);
    }

    // --- Coordinator Accessors ---
    public getBlackjackGame(): BlackjackGame {
        return this.blackjackGame;
    }

    public getHandManager(): HandManager {
        return this.handManager;
    }

    public getPlayerFunds(): PlayerFunds {
        return this.playerFunds;
    }

    /**
     * Updates the HandManager instance. Used when re-initializing the deck.
     * @param handManager The new HandManager instance.
     */
    public setHandManager(handManager: HandManager): void {
        this.handManager = handManager;
    }

    /**
     * Sets the animation sink used to await visual card dealing, layouts, and flips.
     */
    public setAnimationSink(sink: AnimationSink): void {
        this.animationSink = sink;
    }

    /**
     * Gets the active animation sink.
     */
    public getAnimationSink(): AnimationSink {
        return this.animationSink;
    }

    /**
     * Returns a promise that resolves when the latest in-flight action sequence completes.
     */
    public waitForPendingActions(): Promise<void> {
        return this.pendingActionPromise;
    }

    public setPendingActionPromise(promise: Promise<void>): void {
        this.pendingActionPromise = promise;
    }

    public isDealingInitial(): boolean {
        return this.isDealingInitialSequence;
    }

    public setDealingInitial(value: boolean): void {
        this.isDealingInitialSequence = value;
    }

    public isActionCurrentlyInProgress(): boolean {
        return this.isActionInProgress;
    }

    public setActionInProgress(value: boolean): void {
        this.isActionInProgress = value;
    }

    // --- State ---
    /**
     * Sets the game's logical state.
     * @param state The new GameState.
     * @param forceSave If true, saves the state even if it hasn't changed (used for explicit saves).
     * @param notifyController If true, explicitly notifies the controller to update UI.
     */
    public setGameState(state: GameState, forceSave: boolean = false, notifyController: boolean = false): void {
        if (state === GameState.Initial) {
            this.resetInternalState();
            this.blackjackGame.setPlayerHands([]);
            this.blackjackGame.setDealerHand([]);
            this.blackjackGame.setActivePlayerHandIndex(0);
            GameStorage.clearSavedHands();
        }
        const stateChanged = this.gameState !== state;
        if (stateChanged || forceSave) {
            Logger.info(`[GameActions] State Changing: ${GameState[this.gameState]} -> ${GameState[state]}`);
            this.gameState = state;
            if (state !== GameState.Dealing || forceSave) {
                this.saveGameState();
            }
        }
        if (notifyController) {
            this.blackjackGame.onStateUpdated?.();
        }
    }
    public getGameState(): GameState {
        return this.gameState;
    }

    // --- Insurance Accessors ---
    public isInsuranceOfferOpen(): boolean {
        return this.insuranceOfferOpen && !this.insuranceOfferResolved && this.gameState === GameState.PlayerTurn;
    }

    public isInsuranceOfferFlagOpen(): boolean {
        return this.insuranceOfferOpen;
    }

    public isInsuranceOfferResolved(): boolean {
        return this.insuranceOfferResolved;
    }

    public getInsuranceBetAmount(): number {
        return this.insuranceBetAmount;
    }

    public getInsuranceResultMessage(): string {
        return this.insuranceResultMessage;
    }

    public setInsuranceOfferOpen(open: boolean): void {
        this.insuranceOfferOpen = open;
    }

    public setInsuranceState(open: boolean, resolved: boolean, betAmount: number, resultMessage?: string): void {
        this.insuranceOfferOpen = open;
        this.insuranceOfferResolved = resolved;
        this.insuranceBetAmount = betAmount;
        if (resultMessage !== undefined) {
            this.insuranceResultMessage = resultMessage;
        }
    }

    /**
     * Opens the insurance offer if the initial deal is eligible:
     * dealer shows an Ace upcard, player has a single two-card hand without natural Blackjack,
     * and the offer has not yet been resolved this round.
     */
    public openInsuranceOfferIfEligible(): void {
        this.playerActions.openInsuranceOfferIfEligible();
    }

    /**
     * Sets the result of the completed game.
     * @param result The new GameResult.
     * @param forceSave If true, saves the state even if it hasn't changed.
     */
    public setGameResult(result: GameResult, forceSave: boolean = false): void {
        if (this.gameResult !== result || forceSave) {
            this.gameResult = result;
        }
    }
    public getGameResult(): GameResult {
        return this.gameResult;
    }

    // --- Bet ---
    public getCurrentBet(): number {
        return this.currentBet;
    }
    public getLastBet(): number {
        return this.lastBet;
    }

    /**
     * Sets the current bet amount, validating against player funds and minimum bet.
     * Only allowed during Betting or Initial states. This sets the bet for the first hand.
     * @param amount The desired bet amount.
     */
    public setCurrentBet(amount: number): void {
        if (this.gameState === GameState.Betting || this.gameState === GameState.Initial) {
            const playerFunds = this.playerFunds.getFunds();
            const validAmount = Math.max(Constants.MIN_BET, Math.min(amount, playerFunds));
            if (this.currentBet !== validAmount) {
                this.currentBet = validAmount;
            }
        } else {
            Logger.warn("[GameActions] Cannot set bet outside of Betting/Initial state.");
        }
    }

    // --- Game Flow ---
    /**
     * Initiates the start of a new game round.
     * Clears hands, deducts the bet, and starts the async initial 4-card deal sequence.
     * @param bet The bet amount for the new round. Uses last bet if omitted.
     * @returns True if the game start sequence was successfully initiated, false otherwise.
     */
    public startNewGame(bet: number = this.lastBet): boolean {
        Logger.info(`[GameActions] startNewGame called. Bet: ${bet}, Current State: ${GameState[this.gameState]}`);
        if (
            this.gameState !== GameState.Betting &&
            this.gameState !== GameState.Initial &&
            this.gameState !== GameState.GameOver
        ) {
            Logger.error(`[GameActions] Cannot start new game from state: ${GameState[this.gameState]}`);
            return false;
        }
        if (this.isDealingInitialSequence || this.isActionInProgress) {
            Logger.warn(
                "[GameActions] Cannot start new game while an action/animation is in progress or initial deal active.",
            );
            return false;
        }

        const playerFunds = this.playerFunds.getFunds();
        const validBet = Math.max(Constants.MIN_BET, Math.min(bet, playerFunds));
        if (playerFunds < validBet || validBet < Constants.MIN_BET) {
            Logger.error(
                `[GameActions] Cannot start game. Insufficient funds (${playerFunds}) for bet (${validBet}) or bet too low.`,
            );
            this.setGameState(GameState.Betting, false, true);
            return false;
        }

        this.isDealingInitialSequence = false;
        this.isActionInProgress = false;
        this.insuranceOfferOpen = false;
        this.insuranceOfferResolved = false;
        this.insuranceBetAmount = 0;
        this.insuranceResultMessage = "";

        this.setGameResult(GameResult.InProgress);
        this.handManager.refreshDeckIfNeeded();

        this.setGameState(GameState.Dealing, false, true);

        this.currentBet = validBet;
        this.lastBet = validBet;

        this.blackjackGame.setDealerHand([]);

        const initialPlayerHand: PlayerHandInfo = {
            id: "hand-0",
            cards: [],
            bet: this.currentBet,
            result: GameResult.InProgress,
            isResolved: false,
            canHit: true,
            isBlackjack: false,
            isSplitAces: false,
            isSplitHand: false,
        };
        this.blackjackGame.setPlayerHands([initialPlayerHand]);
        this.blackjackGame.setActivePlayerHandIndex(0);

        if (!this.playerFunds.deductFunds(this.currentBet)) {
            Logger.error("[GameActions] Fund deduction failed unexpectedly for initial hand.");
            this.blackjackGame.setPlayerHands([]);
            this.blackjackGame.setDealerHand([]);
            this.setGameState(GameState.Betting, false, true);
            return false;
        }

        this.saveGameState();

        this.startInitialDeal();

        Logger.info(`[GameActions] New game started logic initiated. Bet: ${this.currentBet}`);
        return true;
    }

    /**
     * Starts a new game round and awaits the full initial deal sequence.
     */
    public async startNewGameAsync(bet: number = this.lastBet): Promise<boolean> {
        const started = this.startNewGame(bet);
        if (started) {
            await this.pendingActionPromise;
        }
        return started;
    }

    /**
     * Deals the initial 4 cards in order: dealer hole card, player 1st, dealer upcard, player 2nd.
     */
    private async runInitialDealSequence(): Promise<void> {
        await this.dealingSequencer.runInitialDealSequence();
    }

    private startInitialDeal(): Promise<void> {
        this.isDealingInitialSequence = true;
        this.isActionInProgress = true;
        const deal = this.runInitialDealSequence();
        this.pendingActionPromise = deal;
        return deal;
    }

    /**
     * Continues a live round restored from a save. A reload stops whatever was awaiting an animation,
     * so nothing else moves the round on. Call it once, after the view has drawn the restored cards.
     */
    public async resumeRestoredRound(): Promise<void> {
        Logger.debug(`[GameActions] Resuming restored round in state: ${GameState[this.gameState]}`);
        if (this.gameState === GameState.Dealing) {
            // The stake was deducted before the round's first save, so resuming does not charge it again.
            await this.startInitialDeal();
        } else if (this.gameState === GameState.DealerTurn) {
            await this.requestRevealDealerHoleCard();
            await this.executeDealerTurn();
        } else if (this.gameState === GameState.PlayerTurn) {
            await this.resolveRestoredBustedHand();
        }
    }

    private async resolveRestoredBustedHand(): Promise<void> {
        const activeHand = this.blackjackGame.getActivePlayerHandInfo();
        if (activeHand && this.blackjackGame.getPlayerScore() > 21 && !activeHand.isResolved) {
            Logger.warn("[GameActions] Restored into PlayerTurn but active hand is bust and not resolved.");
            activeHand.isResolved = true;
            activeHand.result = GameResult.DealerWins;
            await this.proceedToNextActionOrEndGame();
        }
    }

    // --- Player Actions ---
    /** Initiates the player 'hit' action if conditions are met for the active hand. */
    public async playerHit(): Promise<void> {
        await this.playerActions.playerHit();
    }

    /** Initiates the player 'stand' action if conditions are met for the active hand. */
    public async playerStand(): Promise<void> {
        await this.playerActions.playerStand();
    }

    /**
     * Initiates the player 'double down' action if conditions are met for the active hand.
     * @returns True if the action was successfully initiated, false otherwise.
     */
    public doubleDown(): boolean {
        return this.playerActions.doubleDown();
    }

    /** Handles the player's decision to take insurance. */
    public playerTakeInsurance(): void {
        this.playerActions.playerTakeInsurance();
    }

    /**
     * Handles the player's decision to decline insurance (either explicitly or implicitly by taking another action).
     * @param notifyUI If true, saves state and triggers a UI update notification.
     */
    public playerDeclineInsurance(notifyUI: boolean = true): void {
        this.playerActions.playerDeclineInsurance(notifyUI);
    }

    /**
     * Resolves the insurance bet based on whether the dealer has Blackjack.
     * Public for DebugManager access.
     */
    public resolveInsurance(): void {
        this.roundSettlement.resolveInsurance();
    }

    /**
     * Handles the player's decision to split a hand.
     */
    public async playerSplit(): Promise<void> {
        await this.playerActions.playerSplit();
    }

    /**
     * Evaluates the active split hand after its second card is dealt.
     */
    private async evaluateSplitHandAfterDeal(): Promise<void> {
        await this.playerActions.evaluateSplitHandAfterDeal();
    }

    // --- Dealer Logic & Settlement ---
    /**
     * Initiates the visual reveal of the dealer's hole card if it's face down.
     * @param callback Optional function to execute after the reveal animation completes.
     */
    public async requestRevealDealerHoleCard(callback?: () => void): Promise<void> {
        await this.dealerAI.requestRevealDealerHoleCard(callback);
    }

    /** Executes the dealer's turn logic according to DealerRules. */
    public async executeDealerTurn(): Promise<void> {
        await this.dealerAI.executeDealerTurn();
    }

    /** Determines the winner for each player hand when the dealer stands. */
    public determineWinnerForAllHands(): void {
        this.roundSettlement.determineWinnerForAllHands();
    }

    /** Logic executed when the dealer stands. Determines the winner for each player hand. */
    private dealerStand(): void {
        this.roundSettlement.determineWinnerForAllHands();
    }

    // --- Card Dealing ---
    /**
     * Deals a single card to a player hand or dealer hand and awaits the animation sink.
     * @param targetHandIndex For player, the index of the hand in playerHands. For dealer, pass -1.
     * @param faceUp Whether the card should be dealt face up.
     */
    public async dealCardToHand(targetHandIndex: number, faceUp: boolean): Promise<Card | null> {
        return this.dealingSequencer.dealCardToHand(targetHandIndex, faceUp);
    }

    /**
     * Determines the next step after a player hand is resolved (stood, bust, doubled, blackjack, split aces).
     * Moves to the next player hand if available, or to the dealer's turn, or ends the game.
     */
    public async proceedToNextActionOrEndGame(): Promise<void> {
        Logger.debug("[GameActions] proceedToNextActionOrEndGame called.");
        const playerHands = this.blackjackGame.getPlayerHands();
        let nextHandIndex = this.blackjackGame.getActivePlayerHandIndex() + 1;

        while (nextHandIndex < playerHands.length && playerHands[nextHandIndex].isResolved) {
            nextHandIndex++;
        }

        if (nextHandIndex < playerHands.length) {
            Logger.info(`[GameActions] Moving to next player hand: Hand ${nextHandIndex}`);
            this.blackjackGame.setActivePlayerHandIndex(nextHandIndex);

            this.isActionInProgress = true;
            await this.animationSink.renderCards();

            const newActiveHand = this.blackjackGame.getActivePlayerHandInfo();
            if (newActiveHand && newActiveHand.cards.length === 1) {
                Logger.info(
                    `[GameActions] Post-rearrange: New active hand (Hand ${nextHandIndex}) has 1 card. Dealing second card.`,
                );
                await this.dealCardToHand(nextHandIndex, true);
                this.isActionInProgress = false;
                await this.evaluateSplitHandAfterDeal();
                return;
            }

            this.isActionInProgress = false;
            this.setGameState(GameState.PlayerTurn, true, true);
        } else {
            Logger.info("[GameActions] All player hands resolved. Proceeding to Dealer's Turn.");
            this.setGameState(GameState.DealerTurn, true, true);

            const anyPlayerHandStillInPlay = playerHands.some(
                (h) => h.result === GameResult.InProgress || h.result === GameResult.PlayerBlackjack,
            );

            if (anyPlayerHandStillInPlay || this.insuranceBetAmount > 0) {
                Logger.debug("[GameActions] Requesting hole card reveal before dealer turn.");
                await this.requestRevealDealerHoleCard();
                Logger.debug("[GameActions] Post-reveal. Executing dealer turn.");
                const dealerHasBlackjack = HandEvaluator.isBlackjack(this.blackjackGame.getDealerHand());
                if (dealerHasBlackjack && this.insuranceBetAmount === 0) {
                    Logger.info("[GameActions] Dealer has Blackjack after hole card reveal.");
                    this.dealerStand();
                } else {
                    await this.executeDealerTurn();
                }
            } else {
                Logger.info("[GameActions] All player hands busted and no insurance. Game Over.");
                await this.requestRevealDealerHoleCard();
                this.resolveInsurance();
                this.setGameState(GameState.GameOver, true, true);
            }
        }
        this.saveGameState();
    }

    public areAllPlayerHandsResolved(): boolean {
        return this.blackjackGame.getPlayerHands().every((hand) => hand.isResolved);
    }

    /** Resets critical internal state variables, usually called during game reset or before starting a new game. */
    public resetInternalState(): void {
        this.isDealingInitialSequence = false;
        this.isActionInProgress = false;
        this.insuranceOfferOpen = false;
        this.insuranceOfferResolved = false;
        this.insuranceBetAmount = 0;
        this.insuranceResultMessage = "";
        this.currentBet = 0;
        this.gameResult = GameResult.InProgress;
        Logger.debug("[GameActions] Internal state reset (flags, insurance state, currentBet, gameResult cleared).");
    }

    // --- Save/Load ---
    /** Saves the current game state to storage. */
    public saveGameState(): void {
        GameStorage.saveGameState(
            this.gameState,
            this.currentBet,
            this.gameResult,
            this.blackjackGame.getPlayerHands(),
            this.blackjackGame.getActivePlayerHandIndex(),
            this.blackjackGame.getDealerHand(),
            this.insuranceOfferResolved,
            this.insuranceBetAmount,
            this.insuranceOfferOpen,
        );
    }

    /** Loads game state from storage and restores the game logic. */
    public loadGameState(): boolean {
        const loadedData = GameStorage.loadGameState();

        this.blackjackGame.setPlayerHands([]);
        this.blackjackGame.setDealerHand([]);
        this.isDealingInitialSequence = false;
        this.isActionInProgress = false;
        this.insuranceOfferOpen = false;
        this.insuranceOfferResolved = false;
        this.insuranceBetAmount = 0;
        this.insuranceResultMessage = "";

        if (!loadedData.gameState) {
            GameStorage.clearSavedHands();
            this.setGameState(GameState.Initial, true);
            this.setGameResult(GameResult.InProgress);
            this.currentBet = 0;
            const initialFunds = GameStorage.loadFunds(Constants.DEFAULT_FUNDS);
            this.lastBet = initialFunds >= Constants.MIN_BET ? Constants.MIN_BET : 0;
            this.blackjackGame.setActivePlayerHandIndex(0);
            return false;
        }

        Logger.info("[GameActions] Restoring game state...");
        this.gameState = loadedData.gameState;
        this.currentBet = loadedData.currentBet!;
        this.lastBet =
            this.currentBet > 0
                ? this.currentBet
                : GameStorage.loadFunds(Constants.DEFAULT_FUNDS) >= Constants.MIN_BET
                  ? Constants.MIN_BET
                  : 0;
        this.gameResult = loadedData.gameResult!;

        this.insuranceOfferResolved = loadedData.insuranceOfferResolved ?? loadedData.insuranceTakenThisRound ?? false;
        this.insuranceBetAmount = loadedData.insuranceBetAmount ?? loadedData.insuranceBetPlaced ?? 0;
        this.insuranceOfferOpen = loadedData.insuranceOfferOpen ?? false;

        if (loadedData.playerHands && Array.isArray(loadedData.playerHands)) {
            const restoredPlayerHands: PlayerHandInfo[] = loadedData.playerHands.map((handData, idx) => {
                const cards = handData.cards.map((cardInfo) => {
                    const card = new Card(cardInfo.suit, cardInfo.rank);
                    card.setFaceUp(cardInfo.faceUp);
                    this.handManager.registerFlipCallback(card);
                    return card;
                });
                return {
                    id: handData.id || `hand-${idx}`,
                    cards: cards,
                    bet: handData.bet,
                    result: handData.result,
                    isResolved: handData.isResolved,
                    canHit: handData.canHit,
                    isBlackjack: handData.isBlackjack,
                    isSplitAces: handData.isSplitAces || false,
                    isSplitHand: handData.isSplitHand || false,
                };
            });
            this.blackjackGame.setPlayerHands(restoredPlayerHands);
            this.blackjackGame.setActivePlayerHandIndex(loadedData.activePlayerHandIndex || 0);
        } else {
            const legacyPlayerHand = loadedData.playerHand_legacy
                ? loadedData.playerHand_legacy.map((data) => {
                      const card = new Card(data.suit, data.rank);
                      card.setFaceUp(data.faceUp);
                      this.handManager.registerFlipCallback(card);
                      return card;
                  })
                : [];

            const initialPlayerHand: PlayerHandInfo = {
                id: "hand-0",
                cards: legacyPlayerHand,
                bet: this.currentBet,
                result: GameResult.InProgress,
                isResolved: false,
                canHit: true,
                isBlackjack: false,
                isSplitAces: false,
                isSplitHand: false,
            };
            this.blackjackGame.setPlayerHands([initialPlayerHand]);
            this.blackjackGame.setActivePlayerHandIndex(0);
        }

        const restoredDealerHand = loadedData.dealerHand!.map((data) => {
            const card = new Card(data.suit, data.rank);
            card.setFaceUp(data.faceUp);
            this.handManager.registerFlipCallback(card);
            return card;
        });
        this.blackjackGame.setDealerHand(restoredDealerHand);

        if (this.gameState === GameState.PlayerTurn && !this.insuranceOfferResolved) {
            this.openInsuranceOfferIfEligible();
        } else {
            this.insuranceOfferOpen = false;
        }

        Logger.info(
            `[GameActions] Game state restored: ${GameState[this.gameState]}, InitialBet: ${this.currentBet}, ActiveHand: ${this.blackjackGame.getActivePlayerHandIndex()}`,
        );
        Logger.debug(
            `[GameActions] Insurance: Open=${this.insuranceOfferOpen}, Resolved=${this.insuranceOfferResolved}, Bet=${this.insuranceBetAmount}`,
        );
        this.blackjackGame.getPlayerHands().forEach((h, i) => {
            const cardsSummary = h.cards.map((c) => c.toString() + (c.isFaceUp() ? "(Up)" : "(Down)")).join(", ");
            Logger.debug(
                `[GameActions] Restored Player Hand ${i} (${h.id}): Bet=${h.bet}, Res=${GameResult[h.result]}, Resolved=${h.isResolved}, Cards: [${cardsSummary}]`,
            );
        });
        const dealerCardsSummary = this.blackjackGame
            .getDealerHand()
            .map((c) => c.toString() + (c.isFaceUp() ? "(Up)" : "(Down)"))
            .join(", ");
        Logger.debug(`[GameActions] Restored Dealer Hand: [${dealerCardsSummary}]`);

        return true;
    }
}
