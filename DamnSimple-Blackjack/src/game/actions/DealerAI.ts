// src/game/actions/DealerAI.ts
import { Card } from "../Card";
import { BlackjackGame } from "../BlackjackGame";
import { GameState } from "../GameState";
import { AnimationSink } from "../animation";
import { DealerRules } from "../rules/DealerRules";
import { RoundSettlement } from "./RoundSettlement";
import { Logger } from "../../utils/Logger";

export interface DealerAICoordinator {
    getBlackjackGame(): BlackjackGame;
    getAnimationSink(): AnimationSink;
    getGameState(): GameState;
    setGameState(state: GameState, forceSave?: boolean, notifyController?: boolean): void;
    setActionInProgress(value: boolean): void;
    dealCardToHand(targetHandIndex: number, faceUp: boolean): Promise<Card | null>;
    areAllPlayerHandsResolved(): boolean;
    saveGameState(): void;
}

/**
 * Handles the dealer's automated turn: revealing the hole card and drawing until standing or busting.
 */
export class DealerAI {
    private coordinator: DealerAICoordinator;
    private roundSettlement: RoundSettlement;

    constructor(coordinator: DealerAICoordinator, roundSettlement: RoundSettlement) {
        this.coordinator = coordinator;
        this.roundSettlement = roundSettlement;
    }

    /**
     * Initiates the visual reveal of the dealer's hole card if it's face down.
     * @param callback Optional function to execute after the reveal animation completes.
     */
    public async requestRevealDealerHoleCard(callback?: () => void): Promise<void> {
        const dealerHand = this.coordinator.getBlackjackGame().getDealerHand();
        Logger.debug(`[DealerAI] requestRevealDealerHoleCard called. Dealer Hand Length: ${dealerHand.length}`);
        if (dealerHand.length > 0) {
            const holeCard = dealerHand[0];
            Logger.debug(
                `[DealerAI] Hole Card: ${holeCard.toString()} (ID: ${holeCard.getUniqueId()}), IsFaceUp: ${holeCard.isFaceUp()}`,
            );

            if (!holeCard.isFaceUp()) {
                Logger.debug(`[DealerAI] Flipping dealer card 0 via animationSink: ${holeCard.toString()}`);
                this.coordinator.setActionInProgress(true);
                await this.coordinator.getAnimationSink().flipCard(holeCard);
                this.coordinator.setActionInProgress(false);
            }
        }
        if (callback) {
            callback();
        }
    }

    /** Executes the dealer's turn logic according to DealerRules. */
    public async executeDealerTurn(): Promise<void> {
        const currentState = this.coordinator.getGameState();
        Logger.debug(`[DealerAI] executeDealerTurn called. State: ${GameState[currentState]}`);
        if (currentState !== GameState.DealerTurn) {
            Logger.warn(`[DealerAI] executeDealerTurn called in wrong state: ${GameState[currentState]}`);
            if (!this.coordinator.areAllPlayerHandsResolved()) {
                Logger.error("[DealerAI] CRITICAL: executeDealerTurn called but not all player hands are resolved!");
                return;
            }
            this.coordinator.setGameState(GameState.DealerTurn, true, false);
        }

        const blackjackGame = this.coordinator.getBlackjackGame();

        while (true) {
            const { score: dealerScore, isSoft } = blackjackGame.getDealerFullHandScore();
            Logger.info(`[DealerAI] DEALER TURN - Current Full Score: ${dealerScore} (soft: ${isSoft})`);

            if (!DealerRules.shouldDealerHit(dealerScore, isSoft, blackjackGame.getRulesConfig())) {
                Logger.info(`[DealerAI] Dealer stands at score ${dealerScore} (soft: ${isSoft}).`);
                this.roundSettlement.determineWinnerForAllHands();
                return;
            }

            Logger.info("[DealerAI] Dealer hits per DealerRules.");
            this.coordinator.setActionInProgress(true);
            const card = await this.coordinator.dealCardToHand(-1, true);
            this.coordinator.setActionInProgress(false);

            if (!card) {
                this.roundSettlement.determineWinnerForAllHands();
                return;
            }

            const newDealerScore = blackjackGame.getDealerFullScore();
            Logger.debug(`[DealerAI] completeDealerHit. Score: ${newDealerScore}`);
            this.coordinator.saveGameState();

            if (newDealerScore > 21) {
                this.roundSettlement.settleDealerBust(newDealerScore);
                return;
            }
        }
    }
}
