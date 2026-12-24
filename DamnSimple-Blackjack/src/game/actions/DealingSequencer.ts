// src/game/actions/DealingSequencer.ts
import { Card } from "../Card";
import { BlackjackGame } from "../BlackjackGame";
import { GameResult, GameState } from "../GameState";
import { HandManager } from "../HandManager";
import { PlayerFunds } from "../PlayerFunds";
import { AnimationSink } from "../animation";
import { HandEvaluator } from "../rules/HandEvaluator";
import { evaluateHandOutcome } from "../rules/HandOutcome";
import { Logger } from "../../utils/Logger";

export interface DealingSequencerCoordinator {
    getBlackjackGame(): BlackjackGame;
    getHandManager(): HandManager;
    getPlayerFunds(): PlayerFunds;
    getAnimationSink(): AnimationSink;
    isDealingInitial(): boolean;
    setDealingInitial(value: boolean): void;
    setActionInProgress(value: boolean): void;
    setGameState(state: GameState, forceSave?: boolean, notifyController?: boolean): void;
    setGameResult(result: GameResult, forceSave?: boolean): void;
    dealCardToHand(targetHandIndex: number, faceUp: boolean): Promise<Card | null>;
    requestRevealDealerHoleCard(callback?: () => void): Promise<void>;
    resolveInsurance(): void;
    openInsuranceOfferIfEligible(): void;
    proceedToNextActionOrEndGame(): Promise<void>;
    saveGameState(): void;
}

/**
 * Coordinates dealing individual cards and running the initial four-card deal sequence.
 */
export class DealingSequencer {
    private coordinator: DealingSequencerCoordinator;

    constructor(coordinator: DealingSequencerCoordinator) {
        this.coordinator = coordinator;
    }

    /**
     * Deals a single card to a player hand or dealer hand and awaits the animation sink.
     * @param targetHandIndex For player, the index of the hand in playerHands. For dealer, pass -1.
     * @param faceUp Whether the card should be dealt face up.
     */
    public async dealCardToHand(targetHandIndex: number, faceUp: boolean): Promise<Card | null> {
        const isPlayerHand = targetHandIndex !== -1;
        const handDesc = isPlayerHand ? `Player Hand ${targetHandIndex}` : "Dealer";
        Logger.debug(`[DealingSequencer] dealCardToHand called for ${handDesc}. FaceUp: ${faceUp}`);

        const handManager = this.coordinator.getHandManager();
        const card = handManager.drawCard();
        if (!card) {
            Logger.error("[DealingSequencer] Deck is empty when trying to deal card!");
            return null;
        }

        card.setFaceUp(faceUp);
        handManager.registerFlipCallback(card);

        const blackjackGame = this.coordinator.getBlackjackGame();
        const animationSink = this.coordinator.getAnimationSink();

        // A reload during the animation must retain the card and any hand-state changes.
        if (isPlayerHand) {
            const playerHandInfo = blackjackGame.getPlayerHands()[targetHandIndex];
            if (!playerHandInfo) {
                Logger.error(`[DealingSequencer] dealCardToHand: Player hand at index ${targetHandIndex} not found!`);
                return null;
            }
            blackjackGame.addCardToPlayerHand(card, targetHandIndex);

            if (blackjackGame.standsAfterSplit(playerHandInfo)) {
                playerHandInfo.canHit = false;
                playerHandInfo.isResolved = true;
                Logger.info(
                    `[DealingSequencer] Hand ${targetHandIndex} (Split Aces) received second card. Auto-standing.`,
                );
            }

            this.coordinator.saveGameState();
            await animationSink.cardDealt(card, playerHandInfo.cards.length - 1, true, targetHandIndex, faceUp);
        } else {
            blackjackGame.addCardToDealerHand(card);
            const dealerHand = blackjackGame.getDealerHand();
            this.coordinator.saveGameState();
            await animationSink.cardDealt(card, dealerHand.length - 1, false, 0, faceUp);
        }

        return card;
    }

    /**
     * Deals the initial 4 cards in order: dealer hole card, player 1st, dealer upcard, player 2nd.
     */
    public async runInitialDealSequence(): Promise<void> {
        const sequence: { handIndex: number; faceUp: boolean }[] = [
            { handIndex: -1, faceUp: false },
            { handIndex: 0, faceUp: true },
            { handIndex: -1, faceUp: true },
            { handIndex: 0, faceUp: true },
        ];

        const blackjackGame = this.coordinator.getBlackjackGame();
        const cardsAlreadyDealt =
            blackjackGame.getDealerHand().length + (blackjackGame.getPlayerHands()[0]?.cards.length ?? 0);

        for (const step of sequence.slice(cardsAlreadyDealt)) {
            if (!this.coordinator.isDealingInitial()) {
                return;
            }
            const card = await this.coordinator.dealCardToHand(step.handIndex, step.faceUp);
            if (!card) {
                Logger.error("[DealingSequencer] Deck empty during initial deal!");
                this.coordinator.setDealingInitial(false);
                this.coordinator.setActionInProgress(false);
                this.coordinator.setGameResult(GameResult.DealerWins);
                this.coordinator.setGameState(GameState.GameOver, true, true);
                return;
            }
        }

        this.coordinator.setDealingInitial(false);
        this.coordinator.setActionInProgress(false);
        await this.checkInitialBlackjack();
    }

    /**
     * Checks for initial Blackjack after the initial deal sequence completes for the first hand.
     * If Blackjack occurs, reveals the dealer's hole card and determines the game outcome for that hand.
     * If no Blackjack, proceeds to the player's turn (and offers insurance if applicable).
     */
    public async checkInitialBlackjack(): Promise<void> {
        const blackjackGame = this.coordinator.getBlackjackGame();
        const activeHandInfo = blackjackGame.getActivePlayerHandInfo();
        if (!activeHandInfo) {
            Logger.error("[DealingSequencer] checkInitialBlackjack: No active player hand found!");
            this.coordinator.setGameState(GameState.GameOver, true, true);
            return;
        }

        const playerScore = HandEvaluator.calculateScore(activeHandInfo.cards).score;
        Logger.debug(
            `[DealingSequencer] checkInitialBlackjack for Hand ${blackjackGame.getActivePlayerHandIndex()}. Player Score: ${playerScore}`,
        );

        if (HandEvaluator.isBlackjack(activeHandInfo.cards)) {
            activeHandInfo.isBlackjack = true;
            activeHandInfo.isResolved = true;
            activeHandInfo.canHit = false;
            Logger.info(`[DealingSequencer] Player Hand ${blackjackGame.getActivePlayerHandIndex()} has Blackjack!`);

            await this.coordinator.requestRevealDealerHoleCard();
            this.coordinator.resolveInsurance();
            const dealerFullScore = blackjackGame.getDealerFullScore();
            const dealerHasBlackjack = HandEvaluator.isBlackjack(blackjackGame.getDealerHand());

            const outcome = evaluateHandOutcome(
                activeHandInfo,
                dealerFullScore,
                dealerHasBlackjack,
                blackjackGame.getRulesConfig(),
            );
            activeHandInfo.result = outcome.result;
            if (outcome.result === GameResult.Push) {
                Logger.info("[DealingSequencer] Dealer also has Blackjack! Push for this hand.");
            } else {
                Logger.info("[DealingSequencer] Player wins with Blackjack for this hand.");
            }
            if (outcome.payout > 0) {
                this.coordinator.getPlayerFunds().addFunds(outcome.payout);
            }
            await this.coordinator.proceedToNextActionOrEndGame();
        } else {
            Logger.debug(
                `[DealingSequencer] No initial Blackjack for Hand ${blackjackGame.getActivePlayerHandIndex()}. Proceeding to PlayerTurn.`,
            );
            this.coordinator.openInsuranceOfferIfEligible();
            this.coordinator.setGameState(GameState.PlayerTurn, true, true);
        }
    }
}
