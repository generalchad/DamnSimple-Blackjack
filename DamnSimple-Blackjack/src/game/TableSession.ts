import { PlayerHandInfo } from "./BlackjackGame";
import { Card } from "./Card";
import { GameResult, GameState } from "./GameState";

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
    betChips: number;
    score: number;
    isSoft: boolean;
    handCount: number;
    activeHandResult: GameResult | null;
    isBlackjack: boolean;
    isBusted: boolean;
    insuranceDecision: "pending" | "taken" | "declined" | "ineligible";
    insuranceHalfChips: number;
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
    resetCooldownEndsAtMs: number | null;
    leaveRequiresWarning: boolean;
    hasRecoveryCode: boolean;
    lastErrorMessage: string | null;
}

export interface TableSession {
    readonly mode: TableMode;

    getGameState(): GameState;
    getGameResult(): GameResult;
    getPlayerFunds(): number;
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
}
