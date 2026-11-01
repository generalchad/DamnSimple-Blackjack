// src/game/GameActions.ts
import { Card, Rank } from "./Card";
import { GameState, GameResult } from "./GameState";
import { HandManager } from "./HandManager";
import { PlayerFunds } from "./PlayerFunds";
import { HandEvaluator } from "./rules/HandEvaluator";
import { Payouts } from "./rules/Payouts";
import { DealerRules } from "./rules/DealerRules";
import { SplitRules } from "./rules/SplitRules";
import { GameStorage } from "./GameStorage";
import { BlackjackGame, PlayerHandInfo } from "./BlackjackGame";
import { Constants } from "../Constants";
import { AnimationSink, NOOP_ANIMATION_SINK } from "./animation";

export class GameActions {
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

    constructor(blackjackGame: BlackjackGame, handManager: HandManager, playerFunds: PlayerFunds) {
        this.blackjackGame = blackjackGame;
        this.handManager = handManager;
        this.playerFunds = playerFunds;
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
            console.log(`%c[GameActions] State Changing: ${GameState[this.gameState]} -> ${GameState[state]}`, "color: orange; font-weight: bold;");
            this.gameState = state;
            if (state !== GameState.Dealing || forceSave) {
                this.saveGameState();
            }
        }
        if (notifyController) {
            this.blackjackGame.onStateUpdated?.();
        }
    }
    public getGameState(): GameState { return this.gameState; }

    // --- Insurance Accessors ---
    public isInsuranceOfferOpen(): boolean {
        return this.insuranceOfferOpen && !this.insuranceOfferResolved && this.gameState === GameState.PlayerTurn;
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

    /**
     * Opens the insurance offer if the initial deal is eligible:
     * dealer shows an Ace upcard, player has a single two-card hand without natural Blackjack,
     * and the offer has not yet been resolved this round.
     */
    public openInsuranceOfferIfEligible(): void {
        const playerHands = this.blackjackGame.getPlayerHands();
        const dealerHand = this.blackjackGame.getDealerHand();
        const dealerUpCard = dealerHand.find(card => card.isFaceUp());
        if (
            !this.insuranceOfferResolved &&
            playerHands.length === 1 &&
            this.blackjackGame.getActivePlayerHandIndex() === 0 &&
            playerHands[0].cards.length === 2 &&
            !HandEvaluator.isBlackjack(playerHands[0].cards) &&
            dealerHand.length === 2 &&
            dealerUpCard?.getRank() === Rank.Ace
        ) {
            this.insuranceOfferOpen = true;
        } else {
            this.insuranceOfferOpen = false;
        }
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
    public getGameResult(): GameResult { return this.gameResult; }

    // --- Bet ---
    public getCurrentBet(): number { return this.currentBet; }
    public getLastBet(): number { return this.lastBet; }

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
            console.warn("[GameActions] Cannot set bet outside of Betting/Initial state.");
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
        console.log(`%c[GameActions] startNewGame called. Bet: ${bet}, Current State: ${GameState[this.gameState]}`, "color: #008080");
        if (this.gameState !== GameState.Betting && this.gameState !== GameState.Initial && this.gameState !== GameState.GameOver) {
            console.error("[GameActions] Cannot start new game from state:", GameState[this.gameState]);
            return false;
        }
        if (this.isDealingInitialSequence || this.isActionInProgress) {
            console.warn("[GameActions] Cannot start new game while an action/animation is in progress or initial deal active.");
            return false;
        }

        const playerFunds = this.playerFunds.getFunds();
        const validBet = Math.max(Constants.MIN_BET, Math.min(bet, playerFunds));
        if (playerFunds < validBet || validBet < Constants.MIN_BET) {
            console.error(`[GameActions] Cannot start game. Insufficient funds (${playerFunds}) for bet (${validBet}) or bet too low.`);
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
            isSplitHand: false
        };
        this.blackjackGame.setPlayerHands([initialPlayerHand]);
        this.blackjackGame.setActivePlayerHandIndex(0);

        if (!this.playerFunds.deductFunds(this.currentBet)) {
            console.error("[GameActions] Fund deduction failed unexpectedly for initial hand.");
            this.blackjackGame.setPlayerHands([]);
            this.blackjackGame.setDealerHand([]);
            this.setGameState(GameState.Betting, false, true);
            return false;
        }

        this.saveGameState();

        this.isDealingInitialSequence = true;
        this.isActionInProgress = true;
        this.pendingActionPromise = this.runInitialDealSequence();

        console.log(`%c[GameActions] New game started logic initiated. Bet: ${this.currentBet}`, "color: #008080");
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
        const sequence: { handIndex: number; faceUp: boolean }[] = [
            { handIndex: -1, faceUp: false },
            { handIndex: 0, faceUp: true },
            { handIndex: -1, faceUp: true },
            { handIndex: 0, faceUp: true },
        ];

        for (const step of sequence) {
            if (!this.isDealingInitialSequence) {
                return;
            }
            const card = await this.dealCardToHand(step.handIndex, step.faceUp);
            if (!card) {
                console.error("[GameActions] Deck empty during initial deal!");
                this.isDealingInitialSequence = false;
                this.isActionInProgress = false;
                this.setGameResult(GameResult.DealerWins);
                this.setGameState(GameState.GameOver, true, true);
                return;
            }
        }

        this.isDealingInitialSequence = false;
        this.isActionInProgress = false;
        await this.checkInitialBlackjack();
    }

    /**
     * Checks for initial Blackjack after the initial deal sequence completes for the first hand.
     * If Blackjack occurs, reveals the dealer's hole card and determines the game outcome for that hand.
     * If no Blackjack, proceeds to the player's turn (and offers insurance if applicable).
     */
    private async checkInitialBlackjack(): Promise<void> {
        const activeHandInfo = this.blackjackGame.getActivePlayerHandInfo();
        if (!activeHandInfo) {
            console.error("[GameActions] checkInitialBlackjack: No active player hand found!");
            this.setGameState(GameState.GameOver, true, true);
            return;
        }

        const playerScore = HandEvaluator.calculateScore(activeHandInfo.cards).score;
        console.log(`%c[GameActions] checkInitialBlackjack for Hand ${this.blackjackGame.getActivePlayerHandIndex()}. Player Score: ${playerScore}`, "color: #DAA520");

        if (HandEvaluator.isBlackjack(activeHandInfo.cards)) {
            activeHandInfo.isBlackjack = true;
            activeHandInfo.isResolved = true;
            activeHandInfo.canHit = false;
            console.log(`%c[GameActions] Player Hand ${this.blackjackGame.getActivePlayerHandIndex()} has Blackjack!`, "color: gold; font-weight: bold;");

            await this.requestRevealDealerHoleCard();
            this.resolveInsurance();
            const dealerFullScore = this.blackjackGame.getDealerFullScore();
            const dealerHasBlackjack = HandEvaluator.isBlackjack(this.blackjackGame.getDealerHand());

            if (dealerHasBlackjack) {
                console.log("[GameActions] Dealer also has Blackjack! Push for this hand.");
                activeHandInfo.result = GameResult.Push;
            } else {
                console.log("[GameActions] Player wins with Blackjack! (Pays 3:2) for this hand.");
                activeHandInfo.result = GameResult.PlayerBlackjack;
            }
            const payout = Payouts.calculatePayout(activeHandInfo, dealerFullScore, dealerHasBlackjack);
            if (payout > 0) {
                this.playerFunds.addFunds(payout);
            }
            await this.proceedToNextActionOrEndGame();
        } else {
            console.log(`%c[GameActions] No initial Blackjack for Hand ${this.blackjackGame.getActivePlayerHandIndex()}. Proceeding to PlayerTurn.`, "color: #DAA520");
            this.openInsuranceOfferIfEligible();
            this.setGameState(GameState.PlayerTurn, true, true);
        }
    }

    /** Initiates the player 'hit' action if conditions are met for the active hand. */
    public async playerHit(): Promise<void> {
        if (this.gameState !== GameState.PlayerTurn) {
            console.warn("[GameActions] Cannot hit outside of PlayerTurn");
            return;
        }
        if (this.isDealingInitialSequence || this.isActionInProgress) {
            console.warn("[GameActions] Cannot hit: Action/Animation in progress.");
            return;
        }

        const activeHandInfo = this.blackjackGame.getActivePlayerHandInfo();
        if (!activeHandInfo || !activeHandInfo.canHit || activeHandInfo.isResolved) {
            console.warn("[GameActions] Active hand cannot hit or is already resolved.");
            return;
        }

        console.log(`[GameActions] Player hits on Hand ${this.blackjackGame.getActivePlayerHandIndex()}.`);
        if (this.insuranceOfferOpen && !this.insuranceOfferResolved) {
            this.playerDeclineInsurance(false);
        }

        this.isActionInProgress = true;
        const card = await this.dealCardToHand(this.blackjackGame.getActivePlayerHandIndex(), true);
        this.isActionInProgress = false;

        if (!card) {
            activeHandInfo.isResolved = true;
            activeHandInfo.canHit = false;
            await this.proceedToNextActionOrEndGame();
            return;
        }

        await this.completePlayerHit();
    }

    /** Logic executed after the player 'hit' deal completes. Checks for bust or 21 on the active hand. */
    private async completePlayerHit(): Promise<void> {
        const activeHandInfo = this.blackjackGame.getActivePlayerHandInfo();
        if (!activeHandInfo) {
            console.error("[GameActions] completePlayerHit: No active hand.");
            return;
        }

        const playerScore = HandEvaluator.calculateScore(activeHandInfo.cards).score;
        console.log(`%c[GameActions] completePlayerHit for Hand ${this.blackjackGame.getActivePlayerHandIndex()}. Score: ${playerScore}`, "color: #DAA520");

        if (playerScore > 21) {
            console.log(`%c[GameActions] Player Hand ${this.blackjackGame.getActivePlayerHandIndex()} Bust!`, "color: red; font-weight: bold;");
            activeHandInfo.result = GameResult.DealerWins;
            activeHandInfo.isResolved = true;
            activeHandInfo.canHit = false;
            await this.proceedToNextActionOrEndGame();
        } else if (playerScore === 21) {
            activeHandInfo.isResolved = true;
            activeHandInfo.canHit = false;
            console.log(`%c[GameActions] Player Hand ${this.blackjackGame.getActivePlayerHandIndex()} reached 21. Auto-standing.`, "color: #DAA520");
            await this.proceedToNextActionOrEndGame();
        } else {
            console.log(`%c[GameActions] Player Hit OK for Hand ${this.blackjackGame.getActivePlayerHandIndex()}. Player turn continues for this hand.`, "color: #DAA520");
            this.saveGameState();
            this.blackjackGame.onStateUpdated?.();
        }
    }

    /** Initiates the player 'stand' action if conditions are met for the active hand. */
    public async playerStand(): Promise<void> {
        if (this.gameState !== GameState.PlayerTurn) {
            console.warn("[GameActions] Cannot stand outside of PlayerTurn");
            return;
        }
        if (this.isDealingInitialSequence || this.isActionInProgress) {
            console.warn("[GameActions] Cannot stand: Action/Animation in progress.");
            return;
        }

        const activeHandInfo = this.blackjackGame.getActivePlayerHandInfo();
        if (!activeHandInfo || activeHandInfo.isResolved) {
            console.warn("[GameActions] Active hand already resolved, cannot stand.");
            return;
        }

        console.log(`[GameActions] Player stands on Hand ${this.blackjackGame.getActivePlayerHandIndex()}.`);
        activeHandInfo.isResolved = true;
        activeHandInfo.canHit = false;
        if (this.insuranceOfferOpen && !this.insuranceOfferResolved) {
            this.playerDeclineInsurance(false);
        }

        await this.proceedToNextActionOrEndGame();
    }

    /**
     * Initiates the player 'double down' action if conditions are met for the active hand.
     * @returns True if the action was successfully initiated, false otherwise.
     */
    public doubleDown(): boolean {
        if (this.gameState !== GameState.PlayerTurn) {
            console.warn("[GameActions] Cannot double down now.");
            return false;
        }
        if (this.isDealingInitialSequence || this.isActionInProgress) {
            console.warn("[GameActions] Cannot double down: Action/Animation in progress.");
            return false;
        }

        const activeHandInfo = this.blackjackGame.getActivePlayerHandInfo();
        if (
            !activeHandInfo ||
            activeHandInfo.isResolved ||
            !activeHandInfo.canHit ||
            !SplitRules.canDoubleDown(
                activeHandInfo.cards,
                Boolean(activeHandInfo.isSplitHand),
                this.playerFunds.getFunds(),
                activeHandInfo.bet
            )
        ) {
            console.warn("[GameActions] Double down conditions not met for active hand.");
            return false;
        }

        console.log(`[GameActions] Player doubles down on Hand ${this.blackjackGame.getActivePlayerHandIndex()}.`);
        if (!this.playerFunds.deductFunds(activeHandInfo.bet)) {
            console.error("[GameActions] Fund deduction failed for double down.");
            return false;
        }

        activeHandInfo.bet *= 2;
        console.log(`[GameActions] Bet for Hand ${this.blackjackGame.getActivePlayerHandIndex()} doubled to: ${activeHandInfo.bet}`);
        if (this.insuranceOfferOpen && !this.insuranceOfferResolved) {
            this.playerDeclineInsurance(false);
        }

        const targetHandIndex = this.blackjackGame.getActivePlayerHandIndex();
        this.isActionInProgress = true;
        this.pendingActionPromise = (async () => {
            await this.dealCardToHand(targetHandIndex, true);
            this.isActionInProgress = false;
            await this.completeDoubleDown();
        })();
        return true;
    }

    /** Logic executed after the double down card deal completes. Checks for bust, then proceeds. */
    private async completeDoubleDown(): Promise<void> {
        const activeHandInfo = this.blackjackGame.getActivePlayerHandInfo();
        if (!activeHandInfo) {
            console.error("[GameActions] completeDoubleDown: No active hand.");
            return;
        }

        activeHandInfo.isResolved = true;
        activeHandInfo.canHit = false;

        const playerScore = HandEvaluator.calculateScore(activeHandInfo.cards).score;
        console.log(`%c[GameActions] completeDoubleDown for Hand ${this.blackjackGame.getActivePlayerHandIndex()}. Score: ${playerScore}`, "color: #DAA520");

        if (playerScore > 21) {
            console.log(`%c[GameActions] Player Hand ${this.blackjackGame.getActivePlayerHandIndex()} Bust on Double Down!`, "color: red; font-weight: bold;");
            activeHandInfo.result = GameResult.DealerWins;
        }
        await this.proceedToNextActionOrEndGame();
    }

    /** Handles the player's decision to take insurance. */
    public playerTakeInsurance(): void {
        if (!this.isInsuranceOfferOpen()) {
            console.warn("[GameActions] Insurance is not available.");
            return;
        }
        if (this.isDealingInitialSequence || this.isActionInProgress) {
            console.warn("[GameActions] Cannot take insurance: Action/Animation in progress.");
            return;
        }

        const firstHand = this.blackjackGame.getPlayerHands()[0];
        if (!firstHand) {
            console.warn("[GameActions] Cannot take insurance: No active player hand.");
            return;
        }
        const insuranceCost = firstHand.bet * Constants.INSURANCE_BET_RATIO;
        if (this.playerFunds.getFunds() < insuranceCost) {
            console.warn("[GameActions] Insufficient funds for insurance.");
            return;
        }

        if (!this.playerFunds.deductFunds(insuranceCost)) {
            console.error("[GameActions] Failed to deduct funds for insurance.");
            return;
        }

        console.log(`[GameActions] Player takes insurance. Bet: ${insuranceCost}`);
        this.insuranceBetAmount = insuranceCost;
        this.insuranceOfferOpen = false;
        this.insuranceOfferResolved = true;
        this.insuranceResultMessage = "";

        this.saveGameState();
        this.blackjackGame.onStateUpdated?.();
    }

    /**
     * Handles the player's decision to decline insurance (either explicitly or implicitly by taking another action).
     * @param notifyUI If true, saves state and triggers a UI update notification.
     */
    public playerDeclineInsurance(notifyUI: boolean = true): void {
        if (!this.insuranceOfferOpen || this.insuranceOfferResolved) {
            return;
        }
        console.log("[GameActions] Player declines insurance.");
        this.insuranceOfferOpen = false;
        this.insuranceOfferResolved = true;
        this.insuranceBetAmount = 0;

        if (notifyUI) {
            this.saveGameState();
            this.blackjackGame.onStateUpdated?.();
        }
    }

    /**
     * Resolves the insurance bet based on whether the dealer has Blackjack.
     * Public for DebugManager access.
     */
    public resolveInsurance(): void {
        if (this.insuranceBetAmount > 0) {
            console.log("[GameActions] Resolving insurance...");
            const stakedAmount = this.insuranceBetAmount;
            const dealerHand = this.blackjackGame.getDealerHand();
            const dealerHasBlackjack = HandEvaluator.isBlackjack(dealerHand);
            const totalReturn = Payouts.calculateInsurancePayout(stakedAmount, dealerHasBlackjack);

            if (totalReturn > 0) {
                console.log("[GameActions] Dealer has Blackjack. Insurance pays 2:1.");
                this.playerFunds.addFunds(totalReturn);
                this.insuranceResultMessage = `Insurance Paid 2:1 (+${totalReturn - stakedAmount})`;
                console.log(`[GameActions] Insurance payout: ${totalReturn} added to funds.`);
            } else {
                console.log(`[GameActions] Dealer does not have Blackjack. Insurance stake of ${stakedAmount} forfeited.`);
                this.insuranceResultMessage = "Insurance Forfeited";
            }
            this.insuranceBetAmount = 0;
            this.insuranceOfferOpen = false;
            this.insuranceOfferResolved = true;
        }
    }

    /**
     * Handles the player's decision to split a hand.
     */
    public async playerSplit(): Promise<void> {
        if (!this.blackjackGame.canSplit()) {
            console.warn("[GameActions] Split condition not met.");
            return;
        }
        if (this.isDealingInitialSequence || this.isActionInProgress) {
            console.warn("[GameActions] Cannot split: Action/Animation in progress.");
            return;
        }

        const activeHandIndex = this.blackjackGame.getActivePlayerHandIndex();
        const handToSplit = this.blackjackGame.getPlayerHands()[activeHandIndex];

        console.log(`[GameActions] Player splits Hand ${activeHandIndex}.`);

        if (!this.playerFunds.deductFunds(handToSplit.bet)) {
            console.error("[GameActions] Insufficient funds to cover bet for new split hand.");
            return;
        }

        const cardToMove = handToSplit.cards.pop()!;
        const isSplittingAces = handToSplit.cards[0].getRank() === Rank.Ace;

        const newHand: PlayerHandInfo = {
            id: `hand-${this.blackjackGame.getPlayerHands().length}`,
            cards: [cardToMove],
            bet: handToSplit.bet,
            result: GameResult.InProgress,
            isResolved: false,
            canHit: !isSplittingAces,
            isBlackjack: false,
            isSplitAces: isSplittingAces,
            isSplitHand: true
        };

        handToSplit.isSplitAces = isSplittingAces;
        handToSplit.isSplitHand = true;
        handToSplit.canHit = !isSplittingAces;

        this.blackjackGame.getPlayerHands().push(newHand);

        if (this.blackjackGame.onHandModified) {
            this.blackjackGame.onHandModified({
                isPlayer: true,
                handIndex: activeHandIndex,
                type: "split"
            });
            this.blackjackGame.onHandModified({
                isPlayer: true,
                handIndex: this.blackjackGame.getPlayerHands().length - 1,
                type: "set"
            });
        }

        if (this.insuranceOfferOpen && !this.insuranceOfferResolved) {
            this.playerDeclineInsurance(false);
        }

        this.saveGameState();

        this.isActionInProgress = true;
        await this.animationSink.renderCards();
        await this.dealCardToHand(activeHandIndex, true);
        this.isActionInProgress = false;

        await this.evaluateSplitHandAfterDeal();
    }

    /**
     * Evaluates the active split hand after its second card is dealt.
     */
    private async evaluateSplitHandAfterDeal(): Promise<void> {
        const activeHand = this.blackjackGame.getActivePlayerHandInfo();
        if (!activeHand) {
            console.error("[GameActions] DealToSplitHand complete, but no active hand info.");
            this.blackjackGame.onStateUpdated?.();
            return;
        }

        const score = HandEvaluator.calculateScore(activeHand.cards).score;
        if (score > 21) {
            activeHand.result = GameResult.DealerWins;
            activeHand.isResolved = true;
            activeHand.canHit = false;
            console.log(`%c[GameActions]     -> Hand ${this.blackjackGame.getActivePlayerHandIndex()} BUSTED after split deal. Score: ${score}`, "color: red");
            await this.proceedToNextActionOrEndGame();
        } else if (score === 21 || SplitRules.shouldAutoStandAfterSplit(activeHand)) {
            activeHand.isResolved = true;
            activeHand.canHit = false;
            console.log(`%c[GameActions]     -> Hand ${this.blackjackGame.getActivePlayerHandIndex()} reached 21 or is split Aces (and got 2nd card). Auto-standing. Score: ${score}`, "color: orange");
            await this.proceedToNextActionOrEndGame();
        } else {
            console.log(`%c[GameActions]     -> Player turn continues for split Hand ${this.blackjackGame.getActivePlayerHandIndex()}. Score: ${score}`, "color: orange");
            this.saveGameState();
            this.blackjackGame.onStateUpdated?.();
        }
    }

    // --- Dealer Logic ---
    /**
     * Initiates the visual reveal of the dealer's hole card if it's face down.
     * @param callback Optional function to execute after the reveal animation completes.
     */
    public async requestRevealDealerHoleCard(callback?: () => void): Promise<void> {
        const dealerHand = this.blackjackGame.getDealerHand();
        console.log(`%c[GameActions] requestRevealDealerHoleCard called. Dealer Hand Length: ${dealerHand.length}`, "color: magenta");
        if (dealerHand.length > 0) {
            const holeCard = dealerHand[0];
            console.log(`%c[GameActions]   -> Hole Card: ${holeCard.toString()} (ID: ${holeCard.getUniqueId()}), IsFaceUp: ${holeCard.isFaceUp()}`, "color: magenta");

            if (!holeCard.isFaceUp()) {
                console.log(`%c[GameActions] Flipping dealer card 0 via animationSink: ${holeCard.toString()}`, "color: magenta");
                this.isActionInProgress = true;
                await this.animationSink.flipCard(holeCard);
                this.isActionInProgress = false;
            }
        }
        if (callback) {
            callback();
        }
    }

    /** Executes the dealer's turn logic according to DealerRules. */
    public async executeDealerTurn(): Promise<void> {
        console.log(`%c[GameActions] executeDealerTurn called. State: ${GameState[this.gameState]}`, "color: magenta");
        if (this.gameState !== GameState.DealerTurn) {
            console.warn(`[GameActions] executeDealerTurn called in wrong state: ${GameState[this.gameState]}`);
            if (!this.areAllPlayerHandsResolved()) {
                console.error("[GameActions] CRITICAL: executeDealerTurn called but not all player hands are resolved!");
                return;
            }
            this.setGameState(GameState.DealerTurn, true, false);
        }

        while (true) {
            const { score: dealerScore, isSoft } = this.blackjackGame.getDealerFullHandScore();
            console.log(`%c[GameActions] DEALER TURN - Current Full Score: ${dealerScore} (soft: ${isSoft})`, "color: magenta; font-weight: bold;");

            if (!DealerRules.shouldDealerHit(dealerScore, isSoft)) {
                console.log(`[GameActions] Dealer stands at score ${dealerScore} (soft: ${isSoft}).`);
                this.dealerStand();
                return;
            }

            console.log("[GameActions] Dealer hits per DealerRules.");
            this.isActionInProgress = true;
            const card = await this.dealCardToHand(-1, true);
            this.isActionInProgress = false;

            if (!card) {
                this.dealerStand();
                return;
            }

            const newDealerScore = this.blackjackGame.getDealerFullScore();
            console.log(`%c[GameActions] completeDealerHit. Score: ${newDealerScore}`, "color: #DAA520");
            this.saveGameState();

            if (newDealerScore > 21) {
                console.log("%c[GameActions] Dealer Bust!", "color: lime; font-weight: bold;");
                const dealerHasBlackjack = HandEvaluator.isBlackjack(this.blackjackGame.getDealerHand());
                this.blackjackGame.getPlayerHands().forEach(handInfo => {
                    if (handInfo.result === GameResult.InProgress) {
                        handInfo.result = GameResult.PlayerWins;
                        const payout = Payouts.calculatePayout(handInfo, newDealerScore, dealerHasBlackjack);
                        if (payout > 0) {
                            this.playerFunds.addFunds(payout);
                        }
                    }
                });
                this.resolveInsurance();
                this.setGameResult(GameResult.PlayerWins);
                this.setGameState(GameState.GameOver, true, true);
                return;
            }
        }
    }

    /** Logic executed when the dealer stands. Determines the winner for each player hand. */
    private dealerStand(): void {
        console.log(`%c[GameActions] dealerStand called. State: ${GameState[this.gameState]}`, "color: #DAA520");

        this.resolveInsurance();

        const dealerScore = this.blackjackGame.getDealerFullScore();
        const dealerHasBlackjack = HandEvaluator.isBlackjack(this.blackjackGame.getDealerHand());
        let overallGameResultHasPlayerWin = false;

        this.blackjackGame.getPlayerHands().forEach((handInfo, index) => {
            if (handInfo.result === GameResult.InProgress) {
                const playerScore = HandEvaluator.calculateScore(handInfo.cards).score;
                if (playerScore > 21) {
                    handInfo.result = GameResult.DealerWins;
                } else if (dealerHasBlackjack) {
                    handInfo.result = GameResult.DealerWins;
                } else if (dealerScore > 21) {
                    handInfo.result = GameResult.PlayerWins;
                    overallGameResultHasPlayerWin = true;
                } else if (playerScore > dealerScore) {
                    handInfo.result = GameResult.PlayerWins;
                    overallGameResultHasPlayerWin = true;
                } else if (dealerScore > playerScore) {
                    handInfo.result = GameResult.DealerWins;
                } else {
                    handInfo.result = GameResult.Push;
                }
                const payout = Payouts.calculatePayout(handInfo, dealerScore, dealerHasBlackjack);
                if (payout > 0) {
                    this.playerFunds.addFunds(payout);
                }
                console.log(`%c[GameActions] Hand ${index} Result: ${GameResult[handInfo.result]} (Player: ${playerScore}, Dealer: ${dealerScore})`, "color: yellow;");
            } else {
                if (handInfo.result === GameResult.PlayerWins || handInfo.result === GameResult.PlayerBlackjack) {
                    overallGameResultHasPlayerWin = true;
                }
                console.log(`%c[GameActions] Hand ${index} was already resolved as: ${GameResult[handInfo.result]}`, "color: gray;");
            }
        });

        if (this.blackjackGame.getPlayerHands().every(h => h.result === GameResult.DealerWins)) {
            this.setGameResult(GameResult.DealerWins);
        } else if (overallGameResultHasPlayerWin) {
            this.setGameResult(GameResult.PlayerWins);
        } else if (this.blackjackGame.getPlayerHands().every(h => h.result === GameResult.Push || h.result === GameResult.DealerWins)) {
            if (this.blackjackGame.getPlayerHands().some(h => h.result === GameResult.Push)) {
                this.setGameResult(GameResult.Push);
            } else {
                this.setGameResult(GameResult.DealerWins);
            }
        }

        this.setGameState(GameState.GameOver, true, true);
    }

    // --- Card Dealing ---
    /**
     * Deals a single card to a player hand or dealer hand and awaits the animation sink.
     * @param targetHandIndex For player, the index of the hand in playerHands. For dealer, pass -1.
     * @param faceUp Whether the card should be dealt face up.
     */
    private async dealCardToHand(targetHandIndex: number, faceUp: boolean): Promise<Card | null> {
        const isPlayerHand = targetHandIndex !== -1;
        const handDesc = isPlayerHand ? `Player Hand ${targetHandIndex}` : "Dealer";
        console.log(`%c[GameActions] dealCardToHand called for ${handDesc}. FaceUp: ${faceUp}`, "color: cyan");

        const card = this.handManager.drawCard();
        if (!card) {
            console.error("[GameActions] Deck is empty when trying to deal card!");
            return null;
        }

        card.setFaceUp(faceUp);
        this.handManager.registerFlipCallback(card);

        if (isPlayerHand) {
            const playerHandInfo = this.blackjackGame.getPlayerHands()[targetHandIndex];
            if (!playerHandInfo) {
                console.error(`[GameActions] dealCardToHand: Player hand at index ${targetHandIndex} not found!`);
                return null;
            }
            this.blackjackGame.addCardToPlayerHand(card, targetHandIndex);

            if (SplitRules.shouldAutoStandAfterSplit(playerHandInfo)) {
                playerHandInfo.canHit = false;
                playerHandInfo.isResolved = true;
                console.log(`%c[GameActions]   -> Hand ${targetHandIndex} (Split Aces) received second card. Auto-standing.`, "color: orange");
            }

            await this.animationSink.cardDealt(
                card,
                playerHandInfo.cards.length - 1,
                true,
                targetHandIndex,
                faceUp
            );
        } else {
            this.blackjackGame.addCardToDealerHand(card);
            const dealerHand = this.blackjackGame.getDealerHand();
            await this.animationSink.cardDealt(
                card,
                dealerHand.length - 1,
                false,
                0,
                faceUp
            );
        }

        return card;
    }

    /**
     * Determines the next step after a player hand is resolved (stood, bust, doubled, blackjack, split aces).
     * Moves to the next player hand if available, or to the dealer's turn, or ends the game.
     */
    public async proceedToNextActionOrEndGame(): Promise<void> {
        console.log(`%c[GameActions] proceedToNextActionOrEndGame called.`, "color: purple");
        const playerHands = this.blackjackGame.getPlayerHands();
        let nextHandIndex = this.blackjackGame.getActivePlayerHandIndex() + 1;

        while (nextHandIndex < playerHands.length && playerHands[nextHandIndex].isResolved) {
            nextHandIndex++;
        }

        if (nextHandIndex < playerHands.length) {
            console.log(`%c[GameActions]   -> Moving to next player hand: Hand ${nextHandIndex}`, "color: purple");
            this.blackjackGame.setActivePlayerHandIndex(nextHandIndex);

            this.isActionInProgress = true;
            await this.animationSink.renderCards();

            const newActiveHand = this.blackjackGame.getActivePlayerHandInfo();
            if (newActiveHand && newActiveHand.cards.length === 1) {
                console.log(`%c[GameActions]   -> Post-rearrange: New active hand (Hand ${nextHandIndex}) has 1 card. Dealing second card.`, "color: purple");
                await this.dealCardToHand(nextHandIndex, true);
                this.isActionInProgress = false;
                await this.evaluateSplitHandAfterDeal();
                return;
            }

            this.isActionInProgress = false;
            this.setGameState(GameState.PlayerTurn, true, true);
        } else {
            console.log(`%c[GameActions]   -> All player hands resolved. Proceeding to Dealer's Turn.`, "color: purple");
            this.setGameState(GameState.DealerTurn, true, true);

            const anyPlayerHandStillInPlay = playerHands.some(h => h.result === GameResult.InProgress || h.result === GameResult.PlayerBlackjack);

            if (anyPlayerHandStillInPlay || this.insuranceBetAmount > 0) {
                console.log("[GameActions] Requesting hole card reveal before dealer turn.");
                await this.requestRevealDealerHoleCard();
                console.log(`%c[GameActions] Post-reveal. Executing dealer turn.`, "color: #DAA520");
                const dealerHasBlackjack = HandEvaluator.isBlackjack(this.blackjackGame.getDealerHand());
                if (dealerHasBlackjack && this.insuranceBetAmount === 0) {
                    console.log("[GameActions] Dealer has Blackjack after hole card reveal.");
                    this.dealerStand();
                } else {
                    await this.executeDealerTurn();
                }
            } else {
                console.log("[GameActions] All player hands busted and no insurance. Game Over.");
                await this.requestRevealDealerHoleCard();
                this.resolveInsurance();
                this.setGameState(GameState.GameOver, true, true);
            }
        }
        this.saveGameState();
    }

    private areAllPlayerHandsResolved(): boolean {
        return this.blackjackGame.getPlayerHands().every(hand => hand.isResolved);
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
        console.log("[GameActions] Internal state reset (flags, insurance state, currentBet, gameResult cleared).");
    }

    // --- Save/Load ---
    /** Saves the current game state to storage. */
    public saveGameState(): void {
        GameStorage.saveGameState(
            this.gameState, this.currentBet, this.gameResult,
            this.blackjackGame.getPlayerHands(),
            this.blackjackGame.getActivePlayerHandIndex(),
            this.blackjackGame.getDealerHand(),
            this.insuranceOfferResolved,
            this.insuranceBetAmount,
            this.insuranceOfferOpen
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

        console.log("%c[GameActions] Restoring game state...", "color: blue");
        this.gameState = loadedData.gameState;
        this.currentBet = loadedData.currentBet!;
        this.lastBet = this.currentBet > 0 ? this.currentBet : (GameStorage.loadFunds(Constants.DEFAULT_FUNDS) >= Constants.MIN_BET ? Constants.MIN_BET : 0);
        this.gameResult = loadedData.gameResult!;

        this.insuranceOfferResolved = loadedData.insuranceOfferResolved ?? loadedData.insuranceTakenThisRound ?? false;
        this.insuranceBetAmount = loadedData.insuranceBetAmount ?? loadedData.insuranceBetPlaced ?? 0;
        this.insuranceOfferOpen = loadedData.insuranceOfferOpen ?? false;

        if (loadedData.playerHands && Array.isArray(loadedData.playerHands)) {
            const restoredPlayerHands: PlayerHandInfo[] = loadedData.playerHands.map((handData, idx) => {
                const cards = handData.cards.map(cardInfo => {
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
                    isSplitHand: handData.isSplitHand || false
                };
            });
            this.blackjackGame.setPlayerHands(restoredPlayerHands);
            this.blackjackGame.setActivePlayerHandIndex(loadedData.activePlayerHandIndex || 0);
        } else {
            const legacyPlayerHand = loadedData.playerHand_legacy ? loadedData.playerHand_legacy.map(data => {
                const card = new Card(data.suit, data.rank);
                card.setFaceUp(data.faceUp);
                this.handManager.registerFlipCallback(card);
                return card;
            }) : [];

            const initialPlayerHand: PlayerHandInfo = {
                id: "hand-0",
                cards: legacyPlayerHand,
                bet: this.currentBet,
                result: GameResult.InProgress,
                isResolved: false,
                canHit: true,
                isBlackjack: false,
                isSplitAces: false,
                isSplitHand: false
            };
            this.blackjackGame.setPlayerHands([initialPlayerHand]);
            this.blackjackGame.setActivePlayerHandIndex(0);
        }

        const restoredDealerHand = loadedData.dealerHand!.map(data => {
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

        console.log(`%c[GameActions] Game state restored: ${GameState[this.gameState]}, InitialBet: ${this.currentBet}, ActiveHand: ${this.blackjackGame.getActivePlayerHandIndex()}`, "color: blue; font-weight: bold");
        console.log(`[GameActions]   Insurance: Open=${this.insuranceOfferOpen}, Resolved=${this.insuranceOfferResolved}, Bet=${this.insuranceBetAmount}`);
        this.blackjackGame.getPlayerHands().forEach((h, i) => {
            console.log(`[GameActions] Restored Player Hand ${i} (${h.id}): Bet=${h.bet}, Res=${GameResult[h.result]}, Resolved=${h.isResolved}, Cards:`, h.cards.map(c => c.toString() + (c.isFaceUp() ? "(Up)" : "(Down)")));
        });
        console.log("[GameActions] Restored Dealer Hand:", this.blackjackGame.getDealerHand().map(c => c.toString() + (c.isFaceUp() ? "(Up)" : "(Down)")));

        return true;
    }
}
