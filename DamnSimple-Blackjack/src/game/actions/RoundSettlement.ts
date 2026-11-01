// src/game/actions/RoundSettlement.ts
import { BlackjackGame } from "../BlackjackGame";
import { GameResult, GameState } from "../GameState";
import { PlayerFunds } from "../PlayerFunds";
import { HandEvaluator } from "../rules/HandEvaluator";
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
            const dealerHand = this.coordinator.getBlackjackGame().getDealerHand();
            const dealerHasBlackjack = HandEvaluator.isBlackjack(dealerHand);
            const totalReturn = Payouts.calculateInsurancePayout(stakedAmount, dealerHasBlackjack);

            let resultMessage: string;
            if (totalReturn > 0) {
                Logger.info("[RoundSettlement] Dealer has Blackjack. Insurance pays 2:1.");
                this.coordinator.getPlayerFunds().addFunds(totalReturn);
                resultMessage = `Insurance Paid 2:1 (+${totalReturn - stakedAmount})`;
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

        blackjackGame.getPlayerHands().forEach((handInfo) => {
            if (handInfo.result === GameResult.InProgress) {
                handInfo.result = GameResult.PlayerWins;
                const payout = Payouts.calculatePayout(handInfo, newDealerScore, dealerHasBlackjack);
                if (payout > 0) {
                    playerFunds.addFunds(payout);
                }
            }
        });

        this.resolveInsurance();
        this.coordinator.setGameResult(GameResult.PlayerWins);
        this.coordinator.setGameState(GameState.GameOver, true, true);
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
        let overallGameResultHasPlayerWin = false;

        blackjackGame.getPlayerHands().forEach((handInfo, index) => {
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
                    playerFunds.addFunds(payout);
                }
                Logger.info(
                    `[RoundSettlement] Hand ${index} Result: ${GameResult[handInfo.result]} (Player: ${playerScore}, Dealer: ${dealerScore})`,
                );
            } else {
                if (handInfo.result === GameResult.PlayerWins || handInfo.result === GameResult.PlayerBlackjack) {
                    overallGameResultHasPlayerWin = true;
                }
                Logger.debug(`[RoundSettlement] Hand ${index} was already resolved as: ${GameResult[handInfo.result]}`);
            }
        });

        const playerHands = blackjackGame.getPlayerHands();
        if (playerHands.every((h) => h.result === GameResult.DealerWins)) {
            this.coordinator.setGameResult(GameResult.DealerWins);
        } else if (overallGameResultHasPlayerWin) {
            this.coordinator.setGameResult(GameResult.PlayerWins);
        } else if (playerHands.every((h) => h.result === GameResult.Push || h.result === GameResult.DealerWins)) {
            if (playerHands.some((h) => h.result === GameResult.Push)) {
                this.coordinator.setGameResult(GameResult.Push);
            } else {
                this.coordinator.setGameResult(GameResult.DealerWins);
            }
        }

        this.coordinator.setGameState(GameState.GameOver, true, true);
    }
}
