import { BetZoneDescriptor, StationActionDescriptor, ZoneBets } from "../core/CasinoStationSession";
import { BlackjackGame, PlayerHandInfo } from "./BlackjackGame";
import {
    BlackjackCommand,
    MAIN_BET,
    blackjackActions,
    blackjackBetZones,
    performBlackjackAction,
} from "./BlackjackStation";
import { Card } from "./Card";
import { GameResult, GameState } from "./GameState";
import { OnlineHudState, TableMode, TableSession } from "./TableSession";
import { calculateInsuranceCost } from "./rules/InsuranceRules";
import { RulesConfig } from "./rules/RulesConfig";

/**
 * Solo adapter over BlackjackGame. Keeps the current local rules, persistence, and
 * animation behavior while presenting the same surface as an online table session.
 */
export class SoloTableSession implements TableSession {
    public readonly mode: TableMode = "solo";
    private readonly game: BlackjackGame;

    constructor(game: BlackjackGame) {
        this.game = game;
    }

    /**
     * Exposes the wrapped game for code that still needs solo-only helpers, such as debug tooling.
     */
    public getBlackjackGame(): BlackjackGame {
        return this.game;
    }

    public getGameState(): GameState {
        return this.game.getGameState();
    }

    public getGameResult(): GameResult {
        return this.game.getGameResult();
    }

    public getPlayerFunds(): number {
        return this.game.getPlayerFunds();
    }

    public getRulesConfig(): RulesConfig {
        return this.game.getRulesConfig();
    }

    public isOutOfFunds(): boolean {
        return this.game.isOutOfFunds();
    }

    public getCurrentBet(): number {
        return this.game.getCurrentBet();
    }

    public getLastBet(): number {
        return this.game.getGameActions().getLastBet();
    }

    public getPlayerHands(): PlayerHandInfo[] {
        return this.game.getPlayerHands();
    }

    public getActivePlayerHandIndex(): number {
        return this.game.getActivePlayerHandIndex();
    }

    public getActivePlayerHandInfo(): PlayerHandInfo | null {
        return this.game.getActivePlayerHandInfo();
    }

    public getDealerHand(): Card[] {
        return this.game.getDealerHand();
    }

    public getDealerScore(): number {
        return this.game.getDealerScore();
    }

    public getDealerFullScore(): number {
        return this.game.getDealerFullScore();
    }

    public canHit(): boolean {
        const gameState = this.game.getGameState();
        const activeHand = this.game.getActivePlayerHandInfo();
        return gameState === GameState.PlayerTurn && !!activeHand && activeHand.canHit && !activeHand.isResolved;
    }

    public canStand(): boolean {
        const gameState = this.game.getGameState();
        const activeHand = this.game.getActivePlayerHandInfo();
        // A hand just made by a split has nothing to stand on until its second card arrives.
        const hasOpeningCards = !!activeHand && activeHand.cards.length >= 2;
        return gameState === GameState.PlayerTurn && hasOpeningCards && !activeHand.isResolved;
    }

    public canDoubleDown(): boolean {
        return this.game.canDoubleDown();
    }

    public canSplit(): boolean {
        return this.game.canSplit();
    }

    public isInsuranceOfferOpen(): boolean {
        return this.game.isInsuranceOfferOpen();
    }

    public canTakeInsurance(): boolean {
        if (!this.isInsuranceOfferOpen()) {
            return false;
        }
        const activeHand = this.game.getActivePlayerHandInfo();
        const handBet = activeHand ? activeHand.bet : this.game.getCurrentBet();
        return this.game.getPlayerFunds() >= calculateInsuranceCost(handBet, this.game.getRulesConfig());
    }

    public canDeclineInsurance(): boolean {
        return this.isInsuranceOfferOpen();
    }

    public getInsuranceBetAmount(): number {
        return this.game.getInsuranceBetAmount();
    }

    public getInsuranceResultMessage(): string {
        return this.game.getInsuranceResultMessage();
    }

    public isActionInProgress(): boolean {
        return this.game.getGameActions().isActionCurrentlyInProgress();
    }

    public isWholeChipBettingOnly(): boolean {
        return false;
    }

    public getOnlineTableView(): OnlineHudState | null {
        return null;
    }

    public getBetZones(): readonly BetZoneDescriptor[] {
        return blackjackBetZones(this);
    }

    public setBets(bets: ZoneBets): void {
        this.setCurrentBet(bets[MAIN_BET] ?? 0);
    }

    public getActions(isAnimating: boolean): readonly StationActionDescriptor<BlackjackCommand>[] {
        return blackjackActions(this, isAnimating);
    }

    public performAction(command: BlackjackCommand): void {
        performBlackjackAction(this, command);
    }

    public setCurrentBet(amount: number): void {
        this.game.setCurrentBet(amount);
    }

    public sitDown(): void {
        this.game.getGameActions().setGameState(GameState.Betting);
    }

    public confirmBet(amount: number): boolean {
        return this.game.startNewGame(amount);
    }

    public passBet(): void {}

    public sameBet(): boolean {
        if (this.game.getGameState() !== GameState.GameOver) {
            return false;
        }
        const success = this.game.startNewGame(this.game.getGameActions().getLastBet());
        if (!success) {
            this.game.getGameActions().setGameState(GameState.Betting);
        }
        return success;
    }

    public changeBet(): void {
        this.game.getGameActions().setGameState(GameState.Betting);
    }

    public hit(): Promise<void> {
        return this.game.playerHit();
    }

    public stand(): Promise<void> {
        return this.game.playerStand();
    }

    public doubleDown(): boolean {
        return this.game.doubleDown();
    }

    public split(): Promise<void> {
        return this.game.playerSplit();
    }

    public takeInsurance(): void {
        this.game.playerTakeInsurance();
    }

    public declineInsurance(): void {
        this.game.playerDeclineInsurance();
    }

    public leaveTable(): void {
        const currentState = this.game.getGameState();
        if (
            currentState === GameState.Betting ||
            currentState === GameState.GameOver ||
            currentState === GameState.Initial
        ) {
            this.game.getGameActions().setGameState(GameState.Initial);
            this.game.setCurrentBet(0);
        }
    }

    public requestOnlineChipReset(): Promise<void> {
        return Promise.resolve();
    }
}
