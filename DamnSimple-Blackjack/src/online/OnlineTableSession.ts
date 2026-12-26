// src/online/OnlineTableSession.ts
import { Constants } from "../Constants";
import { PlayerHandInfo } from "../game/BlackjackGame";
import {
    BlackjackCommand,
    MAIN_BET,
    blackjackActions,
    blackjackBetZones,
    performBlackjackAction,
} from "../game/BlackjackStation";
import { Card } from "../game/Card";
import { GameResult, GameState } from "../game/GameState";
import { OnlineHudState, OnlineSeatBadge, TableMode, TableSession } from "../game/TableSession";
import { DEFAULT_RULES_CONFIG, RulesConfig } from "../game/rules/RulesConfig";
import { BetZoneDescriptor, StationActionDescriptor, ZoneBets } from "../core/CasinoStationSession";
import { centsToChips, formatChips } from "../core/Money";
import { OnlineClient } from "./OnlineClient";
import { applyEventToSnapshot, toVisibleCards } from "../multiplayer/OnlineSnapshotReducer";
import {
    ClientMessage,
    PrivatePlayerState,
    PublicSeatView,
    PublicTableSnapshot,
    TableEvent,
    TablePhase,
} from "../multiplayer/Protocol";

type TurnActionType = "hit" | "stand" | "double_down" | "split";
type InsuranceActionType = "take_insurance" | "decline_insurance";

function mapPhaseToGameState(phase: TablePhase | null): GameState {
    switch (phase) {
        case "Empty":
        case "Idle":
        case null:
            return GameState.Initial;
        case "Betting":
            return GameState.Betting;
        case "Dealing":
            return GameState.Dealing;
        case "Insurance":
        case "PlayerTurns":
            return GameState.PlayerTurn;
        case "DealerTurn":
            return GameState.DealerTurn;
        case "Settlement":
            return GameState.GameOver;
    }
}

function findLocalSeat(
    snapshot: PublicTableSnapshot | null,
    privateState: PrivatePlayerState | null,
): PublicSeatView | null {
    if (snapshot === null || privateState === null) {
        return null;
    }
    const byId = snapshot.seats.find((seat) => seat.seatId === privateState.seatId);
    if (byId !== undefined) {
        return byId;
    }
    return snapshot.seats.find((seat) => seat.seatIndex === privateState.seatIndex) ?? null;
}

function roundIdOrNone(snapshot: PublicTableSnapshot): string {
    return snapshot.roundId.length > 0 ? snapshot.roundId : "none";
}

function buildTurnMessage(
    type: TurnActionType,
    requestId: string,
    roundId: string,
    seatId: string,
    handId: string,
): ClientMessage {
    switch (type) {
        case "hit":
            return { type: "hit", requestId, roundId, seatId, handId };
        case "stand":
            return { type: "stand", requestId, roundId, seatId, handId };
        case "double_down":
            return { type: "double_down", requestId, roundId, seatId, handId };
        case "split":
            return { type: "split", requestId, roundId, seatId, handId };
    }
}

function buildInsuranceMessage(
    type: InsuranceActionType,
    requestId: string,
    roundId: string,
    seatId: string,
    handId: string,
): ClientMessage {
    return type === "take_insurance"
        ? { type: "take_insurance", requestId, roundId, seatId, handId }
        : { type: "decline_insurance", requestId, roundId, seatId, handId };
}

/** The hand to show for a seat: the one being played, or the first while another seat or the dealer acts. */
function displayHandIndex(seat: PublicSeatView): number {
    const activeIndex = seat.hands.findIndex((hand) => hand.handId === seat.activeHandId);
    return activeIndex === -1 && seat.hands.length > 0 ? 0 : activeIndex;
}

/** The seat's bet stays at the opening stake on the server, so doubles and splits only show in its hands. */
function committedBetChips(seat: PublicSeatView): number {
    return seat.hands.length > 0 ? seat.hands.reduce((sum, hand) => sum + hand.betChips, 0) : seat.betChips;
}

export function buildSeatBadge(
    seat: PublicSeatView,
    snapshot: PublicTableSnapshot,
    localSeatId: string | null,
): OnlineSeatBadge {
    const activeHand = seat.hands[displayHandIndex(seat)] ?? null;
    return {
        seatIndex: seat.seatIndex,
        seatId: seat.seatId,
        label: seat.label,
        isLocal: localSeatId !== null && seat.seatId === localSeatId,
        isActing: snapshot.actingSeatIndex === seat.seatIndex,
        status: seat.status,
        isSittingOut: seat.isSittingOut,
        hasBetThisRound: seat.hasBetThisRound,
        passedThisRound: seat.passedThisRound,
        betChips: committedBetChips(seat),
        score: activeHand?.score ?? 0,
        isSoft: activeHand?.isSoft ?? false,
        handCount: seat.hands.length,
        activeHandResult: activeHand?.result ?? null,
        handResults: seat.hands.map((hand) => hand.result),
        isBlackjack: activeHand?.isBlackjack ?? false,
        isBusted: seat.hands.length > 0 && seat.hands.every((hand) => hand.score > 21),
        insuranceDecision: seat.insuranceDecision,
        insuranceCents: seat.insuranceCents,
    };
}

/** TableSession adapter that presents server snapshots and events to the existing UI layer. */
export class OnlineTableSession implements TableSession {
    public readonly mode: TableMode = "online";

    private readonly client: OnlineClient;
    private snapshot: PublicTableSnapshot | null;
    private pendingBetChips: number | null = null;
    private externalEventPacing = false;
    private runnerPending = false;
    private chipResetError: string | null = null;
    private readonly unsubscribers: Array<() => void> = [];

    public constructor(client: OnlineClient) {
        this.client = client;
        this.snapshot = client.getSnapshot();
        this.unsubscribers.push(
            client.onSnapshot((snapshot) => {
                this.snapshot = snapshot;
                if (snapshot.phase === "Betting") {
                    this.pendingBetChips = null;
                }
            }),
        );
        this.unsubscribers.push(
            client.onEvent((event) => {
                if (!this.externalEventPacing) {
                    this.applyEvent(event);
                }
            }),
        );
    }

    /** Lets a controller that paces events call `applyEvent` itself, in step with the visuals. */
    public setExternalEventPacing(enabled: boolean): void {
        this.externalEventPacing = enabled;
    }

    public applyEvent(event: TableEvent): void {
        if (this.snapshot === null) {
            return;
        }
        const previousPhase = this.snapshot.phase;
        const previousRoundId = this.snapshot.roundId;
        this.snapshot = applyEventToSnapshot(this.snapshot, event);
        if (
            event.type === "phase_changed" &&
            event.phase === "Betting" &&
            (previousPhase !== "Betting" || previousRoundId !== event.roundId)
        ) {
            this.pendingBetChips = null;
        }
    }

    /** Detaches every client listener owned by this session. */
    public dispose(): void {
        for (const unsubscribe of this.unsubscribers) {
            unsubscribe();
        }
        this.unsubscribers.length = 0;
    }

    public getGameState(): GameState {
        return mapPhaseToGameState(this.snapshot?.phase ?? null);
    }

    public getGameResult(): GameResult {
        const hands = this.getPlayerHands();
        if (hands.length === 0) {
            return GameResult.InProgress;
        }
        const active = this.getActivePlayerHandInfo();
        if (active !== null && active.result !== GameResult.InProgress) {
            return active.result;
        }
        return hands.find((hand) => hand.result !== GameResult.InProgress)?.result ?? GameResult.InProgress;
    }

    public getPlayerFunds(): number {
        const state = this.client.getPrivateState();
        return state === null ? 0 : centsToChips(state.balanceCents);
    }

    public getRulesConfig(): RulesConfig {
        return this.snapshot?.rules ?? DEFAULT_RULES_CONFIG;
    }

    public isOutOfFunds(): boolean {
        return this.getPlayerFunds() < Constants.MIN_BET;
    }

    public getCurrentBet(): number {
        const seat = this.getLocalSeat();
        if (this.snapshot?.phase === "Betting" && this.pendingBetChips !== null) {
            return this.pendingBetChips;
        }
        return seat === null ? 0 : committedBetChips(seat);
    }

    public getLastBet(): number {
        return this.client.getPrivateState()?.lastBetChips ?? 0;
    }

    public getPlayerHands(): PlayerHandInfo[] {
        const snapshot = this.snapshot;
        const state = this.client.getPrivateState();
        const seat = findLocalSeat(snapshot, state);
        if (seat === null) {
            return [];
        }
        const canHit = state?.legalActions.canHit ?? false;
        return seat.hands.map((hand) => ({
            id: hand.handId,
            cards: toVisibleCards(hand.cards),
            bet: hand.betChips,
            result: hand.result,
            isResolved: hand.isResolved,
            canHit: hand.handId === seat.activeHandId && canHit,
            isBlackjack: hand.isBlackjack,
            isSplitAces: hand.isSplitAces,
            isSplitHand: hand.isSplitHand,
        }));
    }

    public getActivePlayerHandIndex(): number {
        const seat = this.getLocalSeat();
        return seat === null ? -1 : displayHandIndex(seat);
    }

    public getActivePlayerHandInfo(): PlayerHandInfo | null {
        const index = this.getActivePlayerHandIndex();
        if (index < 0) {
            return null;
        }
        return this.getPlayerHands()[index] ?? null;
    }

    public getDealerHand(): Card[] {
        return this.snapshot === null ? [] : toVisibleCards(this.snapshot.dealer.cards);
    }

    public getDealerScore(): number {
        return this.snapshot?.dealer.visibleScore ?? 0;
    }

    public getDealerFullScore(): number {
        return this.snapshot?.dealer.visibleScore ?? 0;
    }

    public canHit(): boolean {
        return this.getGameState() === GameState.PlayerTurn && (this.getLegalActions()?.canHit ?? false);
    }

    public canStand(): boolean {
        return this.getGameState() === GameState.PlayerTurn && (this.getLegalActions()?.canStand ?? false);
    }

    public canDoubleDown(): boolean {
        return this.getGameState() === GameState.PlayerTurn && (this.getLegalActions()?.canDouble ?? false);
    }

    public canSplit(): boolean {
        return this.getGameState() === GameState.PlayerTurn && (this.getLegalActions()?.canSplit ?? false);
    }

    public isInsuranceOfferOpen(): boolean {
        const seat = this.getLocalSeat();
        return this.snapshot?.phase === "Insurance" && seat !== null && seat.insuranceDecision === "pending";
    }

    public canTakeInsurance(): boolean {
        return this.isInsuranceOfferOpen() && (this.getLegalActions()?.canTakeInsurance ?? false);
    }

    public canDeclineInsurance(): boolean {
        return this.isInsuranceOfferOpen() && (this.getLegalActions()?.canDeclineInsurance ?? false);
    }

    public getInsuranceBetAmount(): number {
        return centsToChips(this.getLocalSeat()?.insuranceCents ?? 0);
    }

    public getInsuranceResultMessage(): string {
        const snapshot = this.snapshot;
        const seat = this.getLocalSeat();
        if (seat === null || seat.insurancePayoutCents === null) {
            return "";
        }
        if (seat.insurancePayoutCents === 0) {
            return "Insurance Forfeited";
        }
        const netChips = centsToChips(seat.insurancePayoutCents - seat.insuranceCents);
        const ratio = snapshot?.rules.INSURANCE_PAYOUT_RATIO ?? 2;
        return `Insurance Paid ${ratio}:1 (+${formatChips(netChips, "")})`;
    }

    public isActionInProgress(): boolean {
        return this.client.isRequestInFlight();
    }

    public isWholeChipBettingOnly(): boolean {
        return true;
    }

    public getOnlineTableView(): OnlineHudState {
        const snapshot = this.snapshot;
        const state = this.client.getPrivateState();
        const localSeat = findLocalSeat(snapshot, state);
        const phase = snapshot?.phase ?? "Empty";
        const actingSeatIndex = snapshot?.actingSeatIndex ?? null;
        const actingSeat =
            snapshot !== null && actingSeatIndex !== null
                ? (snapshot.seats.find((seat) => seat.seatIndex === actingSeatIndex) ?? null)
                : null;
        const phaseRemainingMs =
            snapshot === null || snapshot.phaseDeadlineMs === null
                ? null
                : Math.max(0, snapshot.phaseDeadlineMs - this.client.getServerNowMs());
        const localSeatId = state?.seatId ?? null;
        const resetCooldownEndsAtMs = state?.resetCooldownEndsAtMs ?? null;
        const seats =
            snapshot === null ? [] : snapshot.seats.map((seat) => buildSeatBadge(seat, snapshot, localSeatId));
        const legalActions = state?.legalActions;
        const inBetting = phase === "Betting";
        return {
            phase,
            maxSeats: snapshot?.maxSeats ?? 7,
            connectionStatus: this.client.getConnectionStatus(),
            localSeatIndex: state?.seatIndex ?? null,
            actingSeatIndex,
            actingSeatLabel: actingSeat?.label ?? null,
            phaseRemainingMs,
            watchingUntilNextRound: localSeat !== null && localSeat.isSittingOut && !inBetting,
            seats,
            canPass: inBetting && (legalActions?.canPass ?? false),
            canSameBet: inBetting && (legalActions?.canSameBet ?? false),
            canBet: inBetting && (legalActions?.canBet ?? false),
            canCallChipRunner:
                !this.runnerPending &&
                this.client.getConnectionStatus() === "connected" &&
                state?.runnerAvailableAtMs != null &&
                state.runnerAvailableAtMs <= this.client.getServerNowMs(),
            canResetOnlineChips: legalActions?.canResetChips ?? false,
            resetCooldownRemainingMs:
                resetCooldownEndsAtMs === null
                    ? null
                    : Math.max(0, resetCooldownEndsAtMs - this.client.getServerNowMs()),
            leaveRequiresWarning: legalActions?.leaveRequiresWarning ?? false,
            hasRecoveryCode: state?.hasRecoveryCode ?? false,
            lastErrorMessage: this.chipResetError ?? this.client.getLastErrorMessage(),
        };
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
        if (this.snapshot?.phase !== "Betting" || !Number.isFinite(amount)) {
            return;
        }
        this.pendingBetChips = Math.max(0, Math.floor(amount));
    }

    public sitDown(): void {
        // The service assigns the seat before this session is created.
    }

    public confirmBet(amount: number): boolean {
        const snapshot = this.snapshot;
        const state = this.client.getPrivateState();
        if (snapshot === null || state === null || snapshot.phase !== "Betting") {
            return false;
        }
        const decisionId = state.betDecisionId;
        if (decisionId === null) {
            return false;
        }
        const betChips = Math.floor(amount);
        if (!Number.isFinite(amount) || betChips <= 0) {
            return false;
        }
        const roundId = roundIdOrNone(snapshot);
        const seatId = state.seatId;
        const requestId = this.client.sendAction((id) => ({
            type: "place_bet",
            requestId: id,
            roundId,
            seatId,
            decisionId,
            betChips,
        }));
        if (requestId === null) {
            return false;
        }
        this.pendingBetChips = betChips;
        return true;
    }

    public passBet(): void {
        const snapshot = this.snapshot;
        const state = this.client.getPrivateState();
        if (snapshot === null || state === null || snapshot.phase !== "Betting") {
            return;
        }
        const decisionId = state.betDecisionId;
        if (decisionId === null) {
            return;
        }
        const roundId = roundIdOrNone(snapshot);
        const seatId = state.seatId;
        this.client.sendAction((id) => ({
            type: "pass_bet",
            requestId: id,
            roundId,
            seatId,
            decisionId,
        }));
    }

    public sameBet(): boolean {
        const snapshot = this.snapshot;
        const state = this.client.getPrivateState();
        if (snapshot === null || state === null || snapshot.phase !== "Betting") {
            return false;
        }
        if (!state.legalActions.canSameBet || state.lastBetChips <= 0) {
            return false;
        }
        return this.confirmBet(state.lastBetChips);
    }

    public changeBet(): void {
        this.pendingBetChips = null;
    }

    public hit(): Promise<void> {
        this.sendTurnAction("hit");
        return Promise.resolve();
    }

    public stand(): Promise<void> {
        this.sendTurnAction("stand");
        return Promise.resolve();
    }

    public doubleDown(): boolean {
        return this.sendTurnAction("double_down");
    }

    public split(): Promise<void> {
        this.sendTurnAction("split");
        return Promise.resolve();
    }

    public takeInsurance(): void {
        this.sendInsuranceAction("take_insurance");
    }

    public declineInsurance(): void {
        this.sendInsuranceAction("decline_insurance");
    }

    public leaveTable(): void {
        const state = this.client.getPrivateState();
        if (state === null) {
            return;
        }
        const roundId = this.snapshot === null ? "none" : roundIdOrNone(this.snapshot);
        const seatId = state.seatId;
        this.client.sendAction((id) => ({
            type: "leave_table",
            requestId: id,
            roundId,
            seatId,
        }));
    }

    public async callChipRunner(): Promise<void> {
        if (!this.getOnlineTableView().canCallChipRunner) return;
        this.runnerPending = true;
        try {
            const result = await this.client.requestRunner();
            this.chipResetError = result.ok ? null : "Could not refill your chips. Check your balance and try again.";
        } finally {
            this.runnerPending = false;
        }
    }

    public async requestOnlineChipReset(): Promise<void> {
        const result = await this.client.requestChipReset();
        this.chipResetError = result.ok ? null : result.error;
    }

    private getLocalSeat(): PublicSeatView | null {
        return findLocalSeat(this.snapshot, this.client.getPrivateState());
    }

    private getLegalActions(): PrivatePlayerState["legalActions"] | null {
        return this.client.getPrivateState()?.legalActions ?? null;
    }

    private getActiveHandId(): string | null {
        const seat = this.getLocalSeat();
        if (seat === null) {
            return null;
        }
        if (seat.activeHandId !== null) {
            return seat.activeHandId;
        }
        const snapshot = this.snapshot;
        if (snapshot !== null && snapshot.actingSeatIndex === seat.seatIndex) {
            return snapshot.actingHandId;
        }
        return null;
    }

    private sendTurnAction(type: TurnActionType): boolean {
        const snapshot = this.snapshot;
        const state = this.client.getPrivateState();
        const handId = this.getActiveHandId();
        if (snapshot === null || state === null || handId === null) {
            return false;
        }
        const roundId = roundIdOrNone(snapshot);
        const seatId = state.seatId;
        const requestId = this.client.sendAction((id) => buildTurnMessage(type, id, roundId, seatId, handId));
        return requestId !== null;
    }

    private sendInsuranceAction(type: InsuranceActionType): void {
        const snapshot = this.snapshot;
        const state = this.client.getPrivateState();
        const seat = this.getLocalSeat();
        const handId = seat?.hands[0]?.handId ?? null;
        if (snapshot === null || state === null || handId === null) {
            return;
        }
        const roundId = roundIdOrNone(snapshot);
        const seatId = state.seatId;
        this.client.sendAction((id) => buildInsuranceMessage(type, id, roundId, seatId, handId));
    }
}
