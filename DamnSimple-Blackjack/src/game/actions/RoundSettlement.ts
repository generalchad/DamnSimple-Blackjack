// src/game/actions/RoundSettlement.ts
import { BlackjackGame } from "../BlackjackGame";
import { GameResult, GameState } from "../GameState";
import { formatChips } from "../../core/Money";
import { PlayerFunds } from "../PlayerFunds";
import { HandEvaluator } from "../rules/HandEvaluator";
import { evaluateHandOutcome, summarizeRoundResult } from "../rules/HandOutcome";
import { Payouts } from "../rules/Payouts";
import { Logger } from "../../utils/Logger";

export interface RoundSettlementCoordinator {
    getBlackjackGame(): BlackjackGame;
    getPlayerFunds(): PlayerFunds;
    getGameState(): GameState;
    setGameState(state: GameState, forceSave?: boolean, notifyController?: boolean): void;
    setGameResult(result: GameResult, forceSave?: boolean): void;
    getInsuranceBetAmount(): number;
    setInsuranceState(open: boolean, resolved: boolean, betAmount: number, resultMessage?: string): void;
}

/**
 * Handles end-of-round settlement, including insurance resolution,
 * dealer-bust payouts, and comparing final player and dealer hands.
 */
export class RoundSettlement {
    private coordinator: RoundSettlementCoordinator;

    constructor(coordinator: RoundSettlementCoordinator) {
        this.coordinator = coordinator;
    }

    /**
     * Resolves the insurance bet based on whether the dealer has Blackjack.
     */
    public resolveInsurance(): void {
        const stakedAmount = this.coordinator.getInsuranceBetAmount();
        if (stakedAmount > 0) {
            Logger.info("[RoundSettlement] Resolving insurance...");
            const blackjackGame = this.coordinator.getBlackjackGame();
            const rules = blackjackGame.getRulesConfig();
            const dealerHasBlackjack = HandEvaluator.isBlackjack(blackjackGame.getDealerHand());
            const totalReturn = Payouts.calculateInsurancePayout(stakedAmount, dealerHasBlackjack, rules);

            let resultMessage: string;
            if (totalReturn > 0) {
                Logger.info("[RoundSettlement] Dealer has Blackjack. Insurance pays.");
                this.coordinator.getPlayerFunds().addFunds(totalReturn);
                resultMessage = `Insurance Paid ${rules.INSURANCE_PAYOUT_RATIO}:1 (+${formatChips(totalReturn - stakedAmount, "")})`;
                Logger.info(`[RoundSettlement] Insurance payout: ${totalReturn} added to funds.`);
            } else {
                Logger.info(
                    `[RoundSettlement] Dealer does not have Blackjack. Insurance stake of ${stakedAmount} forfeited.`,
                );
                resultMessage = "Insurance Forfeited";
            }
            this.coordinator.setInsuranceState(false, true, 0, resultMessage);
        }
    }

    /**
     * Settles all remaining in-progress player hands when the dealer busts.
     */
    public settleDealerBust(newDealerScore: number): void {
        Logger.info("[RoundSettlement] Dealer Bust!");
        const blackjackGame = this.coordinator.getBlackjackGame();
        const playerFunds = this.coordinator.getPlayerFunds();
        const dealerHasBlackjack = HandEvaluator.isBlackjack(blackjackGame.getDealerHand());
        const rules = blackjackGame.getRulesConfig();

        blackjackGame.getPlayerHands().forEach((handInfo) => {
            if (handInfo.result === GameResult.InProgress) {
                const outcome = evaluateHandOutcome(handInfo, newDealerScore, dealerHasBlackjack, rules);
                handInfo.result = outcome.result;
                if (outcome.payout > 0) {
                    playerFunds.addFunds(outcome.payout);
                }
            }
        });

        this.resolveInsurance();
        this.finishRound();
    }

    /**
     * Determines the winner and pays out each player hand when the dealer stands.
     */
    public determineWinnerForAllHands(): void {
        const blackjackGame = this.coordinator.getBlackjackGame();
        const playerFunds = this.coordinator.getPlayerFunds();
        Logger.debug(
            `[RoundSettlement] determineWinnerForAllHands called. State: ${GameState[this.coordinator.getGameState()]}`,
        );

        this.resolveInsurance();

        const dealerScore = blackjackGame.getDealerFullScore();
        const dealerHasBlackjack = HandEvaluator.isBlackjack(blackjackGame.getDealerHand());
        const rules = blackjackGame.getRulesConfig();

        blackjackGame.getPlayerHands().forEach((handInfo, index) => {
            if (handInfo.result === GameResult.InProgress) {
                const playerScore = HandEvaluator.calculateScore(handInfo.cards).score;
                const outcome = evaluateHandOutcome(handInfo, dealerScore, dealerHasBlackjack, rules);
                handInfo.result = outcome.result;
                if (outcome.payout > 0) {
                    playerFunds.addFunds(outcome.payout);
                }
                Logger.info(
                    `[RoundSettlement] Hand ${index} Result: ${GameResult[handInfo.result]} (Player: ${playerScore}, Dealer: ${dealerScore})`,
                );
            } else {
                Logger.debug(`[RoundSettlement] Hand ${index} was already resolved as: ${GameResult[handInfo.result]}`);
            }
        });

        this.finishRound();
    }

    /** Summarizes settled hands before GameOver saves the round. */
    public finishRound(): void {
        const hands = this.coordinator.getBlackjackGame().getPlayerHands();
        this.coordinator.setGameResult(summarizeRoundResult(hands.map((hand) => hand.result)));

        this.coordinator.setGameState(GameState.GameOver, true, true);
    }
}
