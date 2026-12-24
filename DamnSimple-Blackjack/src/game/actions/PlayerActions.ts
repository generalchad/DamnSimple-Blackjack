// src/game/actions/PlayerActions.ts
import { Card, Rank } from "../Card";
import { BlackjackGame, PlayerHandInfo } from "../BlackjackGame";
import { GameResult, GameState } from "../GameState";
import { PlayerFunds } from "../PlayerFunds";
import { AnimationSink } from "../animation";
import { HandEvaluator } from "../rules/HandEvaluator";
import { calculateInsuranceCost, isInsuranceEligible } from "../rules/InsuranceRules";
import { SplitRules } from "../rules/SplitRules";
import { Logger } from "../../utils/Logger";

export interface PlayerActionsCoordinator {
    getBlackjackGame(): BlackjackGame;
    getPlayerFunds(): PlayerFunds;
    getAnimationSink(): AnimationSink;
    getGameState(): GameState;
    isDealingInitial(): boolean;
    isActionCurrentlyInProgress(): boolean;
    setActionInProgress(value: boolean): void;
    setPendingActionPromise(promise: Promise<void>): void;
    isInsuranceOfferOpen(): boolean;
    isInsuranceOfferFlagOpen(): boolean;
    isInsuranceOfferResolved(): boolean;
    setInsuranceOfferOpen(open: boolean): void;
    setInsuranceState(open: boolean, resolved: boolean, betAmount: number, resultMessage?: string): void;
    playerDeclineInsurance(notifyUI?: boolean): void;
    dealCardToHand(targetHandIndex: number, faceUp: boolean): Promise<Card | null>;
    proceedToNextActionOrEndGame(): Promise<void>;
    saveGameState(): void;
}

/**
 * Handles player-initiated actions during a round: hit, stand, double down, split, and insurance decisions.
 */
export class PlayerActions {
    private coordinator: PlayerActionsCoordinator;

    constructor(coordinator: PlayerActionsCoordinator) {
        this.coordinator = coordinator;
    }

    /**
     * Opens the insurance offer if the initial deal is eligible:
     * dealer shows an Ace upcard, player has a single two-card hand without natural Blackjack,
     * and the offer has not yet been resolved this round.
     */
    public openInsuranceOfferIfEligible(): void {
        const blackjackGame = this.coordinator.getBlackjackGame();
        const playerHands = blackjackGame.getPlayerHands();
        const eligible = isInsuranceEligible({
            playerHandCount: playerHands.length,
            activeHandIndex: blackjackGame.getActivePlayerHandIndex(),
            activeHandCards: playerHands[0]?.cards ?? [],
            dealerHand: blackjackGame.getDealerHand(),
            offerAlreadyResolved: this.coordinator.isInsuranceOfferResolved(),
        });
        this.coordinator.setInsuranceOfferOpen(eligible);
    }

    /** Initiates the player 'hit' action if conditions are met for the active hand. */
    public async playerHit(): Promise<void> {
        if (this.coordinator.getGameState() !== GameState.PlayerTurn) {
            Logger.warn("[PlayerActions] Cannot hit outside of PlayerTurn");
            return;
        }
        if (this.coordinator.isDealingInitial() || this.coordinator.isActionCurrentlyInProgress()) {
            Logger.warn("[PlayerActions] Cannot hit: Action/Animation in progress.");
            return;
        }

        const blackjackGame = this.coordinator.getBlackjackGame();
        const activeHandInfo = blackjackGame.getActivePlayerHandInfo();
        if (!activeHandInfo || !activeHandInfo.canHit || activeHandInfo.isResolved) {
            Logger.warn("[PlayerActions] Active hand cannot hit or is already resolved.");
            return;
        }

        Logger.info(`[PlayerActions] Player hits on Hand ${blackjackGame.getActivePlayerHandIndex()}.`);
        if (this.coordinator.isInsuranceOfferFlagOpen() && !this.coordinator.isInsuranceOfferResolved()) {
            this.coordinator.playerDeclineInsurance(false);
        }

        this.coordinator.setActionInProgress(true);
        const card = await this.coordinator.dealCardToHand(blackjackGame.getActivePlayerHandIndex(), true);
        this.coordinator.setActionInProgress(false);

        if (!card) {
            activeHandInfo.isResolved = true;
            activeHandInfo.canHit = false;
            await this.coordinator.proceedToNextActionOrEndGame();
            return;
        }

        await this.completePlayerHit();
    }

    /** Logic executed after the player 'hit' deal completes. Checks for bust or 21 on the active hand. */
    public async completePlayerHit(): Promise<void> {
        const blackjackGame = this.coordinator.getBlackjackGame();
        const activeHandInfo = blackjackGame.getActivePlayerHandInfo();
        if (!activeHandInfo) {
            Logger.error("[PlayerActions] completePlayerHit: No active hand.");
            return;
        }

        const playerScore = HandEvaluator.calculateScore(activeHandInfo.cards).score;
        Logger.debug(
            `[PlayerActions] completePlayerHit for Hand ${blackjackGame.getActivePlayerHandIndex()}. Score: ${playerScore}`,
        );

        if (playerScore > 21) {
            Logger.info(`[PlayerActions] Player Hand ${blackjackGame.getActivePlayerHandIndex()} Bust!`);
            activeHandInfo.result = GameResult.DealerWins;
            activeHandInfo.isResolved = true;
            activeHandInfo.canHit = false;
            await this.coordinator.proceedToNextActionOrEndGame();
        } else if (playerScore === 21) {
            activeHandInfo.isResolved = true;
            activeHandInfo.canHit = false;
            Logger.info(
                `[PlayerActions] Player Hand ${blackjackGame.getActivePlayerHandIndex()} reached 21. Auto-standing.`,
            );
            await this.coordinator.proceedToNextActionOrEndGame();
        } else {
            Logger.debug(
                `[PlayerActions] Player Hit OK for Hand ${blackjackGame.getActivePlayerHandIndex()}. Player turn continues for this hand.`,
            );
            this.coordinator.saveGameState();
            blackjackGame.onStateUpdated?.();
        }
    }

    /** Initiates the player 'stand' action if conditions are met for the active hand. */
    public async playerStand(): Promise<void> {
        if (this.coordinator.getGameState() !== GameState.PlayerTurn) {
            Logger.warn("[PlayerActions] Cannot stand outside of PlayerTurn");
            return;
        }
        if (this.coordinator.isDealingInitial() || this.coordinator.isActionCurrentlyInProgress()) {
            Logger.warn("[PlayerActions] Cannot stand: Action/Animation in progress.");
            return;
        }

        const blackjackGame = this.coordinator.getBlackjackGame();
        const activeHandInfo = blackjackGame.getActivePlayerHandInfo();
        if (!activeHandInfo || activeHandInfo.isResolved) {
            Logger.warn("[PlayerActions] Active hand already resolved, cannot stand.");
            return;
        }

        Logger.info(`[PlayerActions] Player stands on Hand ${blackjackGame.getActivePlayerHandIndex()}.`);
        activeHandInfo.isResolved = true;
        activeHandInfo.canHit = false;
        if (this.coordinator.isInsuranceOfferFlagOpen() && !this.coordinator.isInsuranceOfferResolved()) {
            this.coordinator.playerDeclineInsurance(false);
        }

        await this.coordinator.proceedToNextActionOrEndGame();
    }

    /**
     * Initiates the player 'double down' action if conditions are met for the active hand.
     * @returns True if the action was successfully initiated, false otherwise.
     */
    public doubleDown(): boolean {
        if (this.coordinator.getGameState() !== GameState.PlayerTurn) {
            Logger.warn("[PlayerActions] Cannot double down now.");
            return false;
        }
        if (this.coordinator.isDealingInitial() || this.coordinator.isActionCurrentlyInProgress()) {
            Logger.warn("[PlayerActions] Cannot double down: Action/Animation in progress.");
            return false;
        }

        const blackjackGame = this.coordinator.getBlackjackGame();
        const playerFunds = this.coordinator.getPlayerFunds();
        const activeHandInfo = blackjackGame.getActivePlayerHandInfo();
        if (
            !activeHandInfo ||
            activeHandInfo.isResolved ||
            !activeHandInfo.canHit ||
            !SplitRules.canDoubleDown(
                activeHandInfo.cards,
                Boolean(activeHandInfo.isSplitHand),
                playerFunds.getFunds(),
                activeHandInfo.bet,
                blackjackGame.getRulesConfig(),
            )
        ) {
            Logger.warn("[PlayerActions] Double down conditions not met for active hand.");
            return false;
        }

        Logger.info(`[PlayerActions] Player doubles down on Hand ${blackjackGame.getActivePlayerHandIndex()}.`);
        if (!playerFunds.deductFunds(activeHandInfo.bet)) {
            Logger.error("[PlayerActions] Fund deduction failed for double down.");
            return false;
        }

        activeHandInfo.bet *= 2;
        Logger.info(
            `[PlayerActions] Bet for Hand ${blackjackGame.getActivePlayerHandIndex()} doubled to: ${activeHandInfo.bet}`,
        );
        if (this.coordinator.isInsuranceOfferFlagOpen() && !this.coordinator.isInsuranceOfferResolved()) {
            this.coordinator.playerDeclineInsurance(false);
        }

        activeHandInfo.isResolved = true;
        activeHandInfo.canHit = false;

        const targetHandIndex = blackjackGame.getActivePlayerHandIndex();
        this.coordinator.setActionInProgress(true);
        this.coordinator.setPendingActionPromise(
            (async () => {
                await this.coordinator.dealCardToHand(targetHandIndex, true);
                this.coordinator.setActionInProgress(false);
                await this.completeResolvedHand();
            })(),
        );
        return true;
    }

    /** Completes a resolved hand after its final card is dealt. */
    public async completeResolvedHand(): Promise<void> {
        const blackjackGame = this.coordinator.getBlackjackGame();
        const activeHandInfo = blackjackGame.getActivePlayerHandInfo();
        if (!activeHandInfo) {
            Logger.error("[PlayerActions] completeResolvedHand: No active hand.");
            return;
        }

        activeHandInfo.isResolved = true;
        activeHandInfo.canHit = false;

        const playerScore = HandEvaluator.calculateScore(activeHandInfo.cards).score;
        Logger.debug(
            `[PlayerActions] completeResolvedHand for Hand ${blackjackGame.getActivePlayerHandIndex()}. Score: ${playerScore}`,
        );

        if (playerScore > 21) {
            Logger.info(`[PlayerActions] Player Hand ${blackjackGame.getActivePlayerHandIndex()} Bust!`);
            activeHandInfo.result = GameResult.DealerWins;
        }
        await this.coordinator.proceedToNextActionOrEndGame();
    }

    /**
     * Completes the part of an active-hand action that was interrupted by a reload.
     */
    public async resumeActiveHand(): Promise<void> {
        const blackjackGame = this.coordinator.getBlackjackGame();
        const activeHand = blackjackGame.getActivePlayerHandInfo();
        if (!activeHand) {
            Logger.error("[PlayerActions] resumeActiveHand: No active hand.");
            return;
        }

        if (activeHand.isResolved) {
            await this.completeResolvedHand();
        } else if (activeHand.cards.length === 1) {
            this.coordinator.setActionInProgress(true);
            await this.coordinator.dealCardToHand(blackjackGame.getActivePlayerHandIndex(), true);
            this.coordinator.setActionInProgress(false);
            await this.evaluateSplitHandAfterDeal();
        } else if (blackjackGame.standsAfterSplit(activeHand)) {
            // The round was saved under rules that let these Aces split again. These rules do not.
            await this.evaluateSplitHandAfterDeal();
        } else {
            await this.completePlayerHit();
        }
    }

    /** Handles the player's decision to take insurance. */
    public playerTakeInsurance(): void {
        if (!this.coordinator.isInsuranceOfferOpen()) {
            Logger.warn("[PlayerActions] Insurance is not available.");
            return;
        }
        if (this.coordinator.isDealingInitial() || this.coordinator.isActionCurrentlyInProgress()) {
            Logger.warn("[PlayerActions] Cannot take insurance: Action/Animation in progress.");
            return;
        }

        const blackjackGame = this.coordinator.getBlackjackGame();
        const playerFunds = this.coordinator.getPlayerFunds();
        const firstHand = blackjackGame.getPlayerHands()[0];
        if (!firstHand) {
            Logger.warn("[PlayerActions] Cannot take insurance: No active player hand.");
            return;
        }
        const insuranceCost = calculateInsuranceCost(firstHand.bet, blackjackGame.getRulesConfig());
        if (playerFunds.getFunds() < insuranceCost) {
            Logger.warn("[PlayerActions] Insufficient funds for insurance.");
            return;
        }

        if (!playerFunds.deductFunds(insuranceCost)) {
            Logger.error("[PlayerActions] Failed to deduct funds for insurance.");
            return;
        }

        Logger.info(`[PlayerActions] Player takes insurance. Bet: ${insuranceCost}`);
        this.coordinator.setInsuranceState(false, true, insuranceCost, "");

        this.coordinator.saveGameState();
        blackjackGame.onStateUpdated?.();
    }

    /**
     * Handles the player's decision to decline insurance (either explicitly or implicitly by taking another action).
     * @param notifyUI If true, saves state and triggers a UI update notification.
     */
    public playerDeclineInsurance(notifyUI: boolean = true): void {
        if (!this.coordinator.isInsuranceOfferFlagOpen() || this.coordinator.isInsuranceOfferResolved()) {
            return;
        }
        Logger.info("[PlayerActions] Player declines insurance.");
        this.coordinator.setInsuranceState(false, true, 0);

        if (notifyUI) {
            this.coordinator.saveGameState();
            this.coordinator.getBlackjackGame().onStateUpdated?.();
        }
    }

    /**
     * Handles the player's decision to split a hand.
     */
    public async playerSplit(): Promise<void> {
        const blackjackGame = this.coordinator.getBlackjackGame();
        if (!blackjackGame.canSplit()) {
            Logger.warn("[PlayerActions] Split condition not met.");
            return;
        }
        if (this.coordinator.isDealingInitial() || this.coordinator.isActionCurrentlyInProgress()) {
            Logger.warn("[PlayerActions] Cannot split: Action/Animation in progress.");
            return;
        }

        const activeHandIndex = blackjackGame.getActivePlayerHandIndex();
        const handToSplit = blackjackGame.getPlayerHands()[activeHandIndex];

        Logger.info(`[PlayerActions] Player splits Hand ${activeHandIndex}.`);

        if (!this.coordinator.getPlayerFunds().deductFunds(handToSplit.bet)) {
            Logger.error("[PlayerActions] Insufficient funds to cover bet for new split hand.");
            return;
        }

        const cardToMove = handToSplit.cards.pop()!;
        const isSplittingAces = handToSplit.cards[0].getRank() === Rank.Ace;

        const newHand: PlayerHandInfo = {
            id: `hand-${blackjackGame.getPlayerHands().length}`,
            cards: [cardToMove],
            bet: handToSplit.bet,
            result: GameResult.InProgress,
            isResolved: false,
            canHit: !isSplittingAces,
            isBlackjack: false,
            isSplitAces: isSplittingAces,
            isSplitHand: true,
        };

        handToSplit.isSplitAces = isSplittingAces;
        handToSplit.isSplitHand = true;
        handToSplit.canHit = !isSplittingAces;

        blackjackGame.getPlayerHands().push(newHand);

        if (blackjackGame.onHandModified) {
            blackjackGame.onHandModified({
                isPlayer: true,
                handIndex: activeHandIndex,
                type: "split",
            });
            blackjackGame.onHandModified({
                isPlayer: true,
                handIndex: blackjackGame.getPlayerHands().length - 1,
                type: "set",
            });
        }

        if (this.coordinator.isInsuranceOfferFlagOpen() && !this.coordinator.isInsuranceOfferResolved()) {
            this.coordinator.playerDeclineInsurance(false);
        }

        this.coordinator.saveGameState();

        this.coordinator.setActionInProgress(true);
        await this.coordinator.getAnimationSink().renderCards();
        await this.coordinator.dealCardToHand(activeHandIndex, true);
        this.coordinator.setActionInProgress(false);

        await this.evaluateSplitHandAfterDeal();
    }

    /**
     * Evaluates the active split hand after its second card is dealt.
     */
    public async evaluateSplitHandAfterDeal(): Promise<void> {
        const blackjackGame = this.coordinator.getBlackjackGame();
        const activeHand = blackjackGame.getActivePlayerHandInfo();
        if (!activeHand) {
            Logger.error("[PlayerActions] DealToSplitHand complete, but no active hand info.");
            blackjackGame.onStateUpdated?.();
            return;
        }

        const score = HandEvaluator.calculateScore(activeHand.cards).score;
        if (score > 21) {
            activeHand.result = GameResult.DealerWins;
            activeHand.isResolved = true;
            activeHand.canHit = false;
            Logger.info(
                `[PlayerActions] Hand ${blackjackGame.getActivePlayerHandIndex()} BUSTED after split deal. Score: ${score}`,
            );
            await this.coordinator.proceedToNextActionOrEndGame();
        } else if (activeHand.isResolved || score === 21 || blackjackGame.standsAfterSplit(activeHand)) {
            activeHand.isResolved = true;
            activeHand.canHit = false;
            Logger.info(
                `[PlayerActions] Hand ${blackjackGame.getActivePlayerHandIndex()} reached 21 or is split Aces (and got 2nd card). Auto-standing. Score: ${score}`,
            );
            await this.coordinator.proceedToNextActionOrEndGame();
        } else {
            Logger.debug(
                `[PlayerActions] Player turn continues for split Hand ${blackjackGame.getActivePlayerHandIndex()}. Score: ${score}`,
            );
            this.coordinator.saveGameState();
            blackjackGame.onStateUpdated?.();
        }
    }
}
