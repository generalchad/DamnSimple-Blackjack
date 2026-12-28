import { CasinoStationSession } from "../core/CasinoStationSession";
import { PlayerHandInfo } from "./BlackjackGame";
import { BlackjackCommand } from "./BlackjackStation";
import { Card } from "./Card";
import { GameResult, GameState } from "./GameState";
import { RulesConfig } from "./rules/RulesConfig";

export type TableMode = "solo" | "online";

export type OnlineConnectionStatus =
    | "disconnected"
    | "connecting"
    | "connected"
    | "reconnecting"
    | "version_mismatch"
    | "table_busy"
    | "session_replaced"
    | "offline";

export interface OnlineSeatBadge {
    seatIndex: number;
    seatId: string;
    label: string;
    isLocal: boolean;
    isActing: boolean;
    status: "empty" | "occupied" | "reserved" | "disconnected" | "leaving";
    isSittingOut: boolean;
    hasBetThisRound: boolean;
    passedThisRound: boolean;
    /** The seat's whole stake: every hand's bet once cards are out, otherwise the opening bet. */
    betChips: number;
    score: number;
    isSoft: boolean;
    handCount: number;
    activeHandResult: GameResult | null;
    /** Each hand's result, in hand order. */
    handResults: readonly GameResult[];
    isBlackjack: boolean;
    /** True only when every one of the seat's hands is over 21. */
    isBusted: boolean;
    insuranceDecision: "pending" | "taken" | "declined" | "ineligible";
    insuranceCents: number;
}

export interface OnlineHudState {
    phase: "Empty" | "Idle" | "Betting" | "Dealing" | "Insurance" | "PlayerTurns" | "DealerTurn" | "Settlement";
    maxSeats?: number;
    connectionStatus: OnlineConnectionStatus;
    localSeatIndex: number | null;
    actingSeatIndex: number | null;
    actingSeatLabel: string | null;
    phaseRemainingMs: number | null;
    watchingUntilNextRound: boolean;
    seats: readonly OnlineSeatBadge[];
    canPass: boolean;
    canSameBet: boolean;
    canBet: boolean;
    canResetOnlineChips: boolean;
    canCallChipRunner: boolean;
    /** Time left on the server's clock before chips can be reset again; null without a cooldown. */
    resetCooldownRemainingMs: number | null;
    leaveRequiresWarning: boolean;
    hasRecoveryCode: boolean;
    lastErrorMessage: string | null;
}

/** A Blackjack table, solo or online. */
export interface TableSession extends CasinoStationSession<BlackjackCommand> {
    readonly mode: TableMode;

    getGameState(): GameState;
    getGameResult(): GameResult;
    getPlayerFunds(): number;
    /** True when the player cannot afford even the smallest bet. */
    isOutOfFunds(): boolean;
    /** The bet being built, or the stake in play. Online this covers every hand, including doubles and splits. */
    getCurrentBet(): number;
    getLastBet(): number;
    getPlayerHands(): PlayerHandInfo[];
    getActivePlayerHandIndex(): number;
    getActivePlayerHandInfo(): PlayerHandInfo | null;
    getDealerHand(): Card[];
    getDealerScore(): number;
    getDealerFullScore(): number;
    canHit(): boolean;
    canStand(): boolean;
    canDoubleDown(): boolean;
    canSplit(): boolean;
    isInsuranceOfferOpen(): boolean;
    canTakeInsurance(): boolean;
    canDeclineInsurance(): boolean;
    getInsuranceBetAmount(): number;
    getInsuranceResultMessage(): string;
    isActionInProgress(): boolean;
    isWholeChipBettingOnly(): boolean;
    getOnlineTableView(): OnlineHudState | null;
    /** The house rules this table plays by. */
    getRulesConfig(): RulesConfig;

    setCurrentBet(amount: number): void;
    sitDown(): void;
    confirmBet(amount: number): boolean;
    passBet(): void;
    sameBet(): boolean;
    changeBet(): void;
    hit(): Promise<void>;
    stand(): Promise<void>;
    doubleDown(): boolean;
    split(): Promise<void>;
    takeInsurance(): void;
    declineInsurance(): void;
    leaveTable(): void;
    requestOnlineChipReset(): Promise<void>;
    callChipRunner?(): Promise<void>;
}
