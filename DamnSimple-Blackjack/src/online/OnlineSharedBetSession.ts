import type { Toss } from "../core/dice/Toss";
import { readRules, RuleSet, standardRules } from "../core/RuleOptions";
import {
    areSameBets,
    ChipBets,
    SharedBetEngine,
    SharedBetState,
    stakeCents,
    totalChips,
    withSeatBets,
} from "../core/SharedBets";
import { OnlineTableView, SharedBetSession } from "../games/SharedBetSession";
import type { SharedBetViews } from "../multiplayer/Protocol";
import type {
    SharedBetClientMessage,
    SharedBetDeed,
    SharedBetEvent,
    SharedBetSnapshot,
} from "../multiplayer/SharedBetProtocol";
import { applySharedBetEvent } from "../multiplayer/SharedBetSnapshotReducer";
import { DEFAULT_TIMERS, OnlineClient, TimerFunctions } from "./OnlineClient";

/** The least time between two changes of bets, which keeps quick tapping well inside what the server takes. */
const BETS_EVERY_MS = 250;

/** A seat at the server's table, for any game in which everyone bets on the same cards or dice. */
export class OnlineSharedBetSession<
    Bets extends ChipBets,
    State extends SharedBetState<Bets>,
    Rules extends RuleSet<Rules>,
> extends SharedBetSession<Bets, State, Rules> {
    public readonly canChangeRules = false;
    private readonly newTable: State;
    private tableRules: Rules;
    private snapshot: SharedBetSnapshot | null = null;
    private ownSeatId = "";
    /** What the server says the player has, apart from the stakes that it knows of. */
    private cents = 0;
    /** The bets on the player's screen, for as long as the server does not have them yet. */
    private wanted: Bets | null = null;
    /** The last bets sent, until the server answers. */
    private sent: { readonly bets: Bets; readonly requestId: string } | null = null;
    private nextBetsAtMs = 0;
    private betsTimer: unknown = null;
    /** The request to go on or to throw that the server has not carried out yet. */
    private turnRequestId: string | null = null;
    /** A throw that waits for the server to close betting and hand over the dice. */
    private toss: Toss | null = null;
    private isHolding = false;
    /** A round that was played and what has followed from it, until the table has moved on to the next one. */
    private round: SharedBetEvent[] = [];
    /** Whether the table is new to the player, or was away, and nobody has heard that it is here. */
    private isRestoring = true;
    private isRunnerCalled = false;
    private readonly unsubscribers: readonly (() => void)[];

    public constructor(
        engine: SharedBetEngine<Bets, State, Rules>,
        private readonly client: OnlineClient<SharedBetViews>,
        private readonly timers: TimerFunctions = DEFAULT_TIMERS,
    ) {
        super(engine);
        this.tableRules = standardRules(engine.ruleList);
        this.newTable = engine.readState(null, this.tableRules, () => 0).state;
        this.unsubscribers = [
            client.onSnapshot((snapshot) => this.onSnapshot(snapshot)),
            client.onEvent((event) => this.onEvent(event)),
            client.onPrivateState(({ seatId, balanceCents }) => this.onPrivateState(seatId, balanceCents)),
            client.onActionError((_code, message, requestId) => this.onActionError(message, requestId)),
            client.onConnectionStateChanged(() => this.onConnectionChanged()),
            client.onStateChange(() => this.listener.onChange()),
        ];
    }

    public get rules(): Rules {
        return this.tableRules;
    }

    public get seatId(): string {
        return this.ownSeatId;
    }

    /** The table as the server last told it. */
    private get table(): State {
        return (this.snapshot?.state as State | undefined) ?? this.newTable;
    }

    public get state(): State {
        const { table, wanted, seatId } = this;
        return wanted === null ? table : { ...table, bets: withSeatBets(table.bets, seatId, wanted) };
    }

    public get balanceCents(): number {
        return this.cents + stakeCents(this.table, this.seatId) - stakeCents(this.state, this.seatId);
    }

    public get online(): OnlineTableView {
        const { snapshot, client } = this;
        const deadlineMs = snapshot?.phaseDeadlineMs ?? null;
        const nowMs = client.getServerNowMs();
        const runnerAtMs = client.getPrivateState()?.runnerAvailableAtMs ?? null;
        return {
            connection: client.getConnectionStatus(),
            phase: snapshot?.phase ?? "Empty",
            seats: snapshot?.seats ?? [],
            thrower: snapshot?.thrower ?? null,
            msLeft: deadlineMs === null ? null : Math.max(0, deadlineMs - nowMs),
            canCallRunner: this.isConnected && !this.isRunnerCalled && runnerAtMs !== null && runnerAtMs <= nowMs,
        };
    }

    private get isConnected(): boolean {
        return this.client.getConnectionStatus() === "connected";
    }

    private get isPresent(): boolean {
        const seat = this.snapshot?.seats.find(({ seatId }) => seatId === this.seatId);
        return this.isConnected && seat?.status === "occupied";
    }

    public get canBet(): boolean {
        return this.isPresent && this.snapshot?.phase === "Betting";
    }

    private get hasDice(): boolean {
        const { phase, thrower } = this.snapshot ?? {};
        return this.isPresent && phase === "Throwing" && thrower?.seatId === this.seatId;
    }

    public get canThrow(): boolean {
        return this.hasDice || (this.canBet && this.hasBets && this.isNextToThrow);
    }

    /**
     * Whether the dice come to this player as soon as they are ready, because nobody else is still betting. Then they
     * can throw at once, as at a table of their own.
     */
    private get isNextToThrow(): boolean {
        const { seats, thrower, state } = this.snapshot!;
        const others = seats.filter(({ seatId }) => seatId !== this.seatId);
        const isWaitedFor = others.some(({ status, isReady }) => status === "occupied" && !isReady);
        const keepsDice =
            thrower === null
                ? others.every(({ seatId }) => totalChips(state.bets[seatId] ?? {}) === 0)
                : thrower.seatId === this.seatId;
        return !isWaitedFor && keepsDice;
    }

    /** Shows the bets at once. The server hears of them soon after, and has the last word. */
    public placeBets(bets: Bets): boolean {
        if (!this.canBet) {
            return false;
        }
        const placed = this.engine.placeBets(this.state, this.seatId, bets, this.balanceCents, this.rules);
        if (placed.ok) {
            this.wanted = bets;
            this.sendWanted();
        }
        return placed.ok;
    }

    /** Sends the bets that the player wants, once the server has answered about the last ones. */
    private sendWanted(): void {
        if (this.wanted === null || this.sent !== null || !this.canBet) {
            return;
        }
        if (areSameBets(this.wanted, this.table.bets[this.seatId] ?? {})) {
            this.wanted = null;
            return;
        }
        const waitMs = this.nextBetsAtMs - this.timers.now();
        if (waitMs <= 0) {
            this.sendBets(this.wanted);
        } else {
            this.betsTimer ??= this.timers.setTimeout(() => {
                this.betsTimer = null;
                this.sendWanted();
            }, waitMs);
        }
    }

    private sendBets(bets: Bets): void {
        const requestId = this.send({ type: "place_bets", bets });
        this.sent = requestId === null ? null : { bets, requestId };
        this.nextBetsAtMs = this.timers.now() + BETS_EVERY_MS;
    }

    public pressReady(): void {
        if (!this.canBet) {
            return;
        }
        const { wanted } = this;
        // The server takes messages in order, so the last bets are on the table before the player is ready.
        if (wanted !== null && !areSameBets(wanted, this.sent?.bets ?? this.table.bets[this.seatId] ?? {})) {
            this.sendBets(wanted);
        }
        this.turnRequestId = this.send({ type: "press_ready" });
    }

    public override pickUpDice(): void {
        this.isHolding = true;
        if (this.hasDice) {
            this.send({ type: "pick_up_dice" });
        }
    }

    public override putDiceBack(): void {
        this.isHolding = false;
    }

    public throwDice(toss: Toss): boolean {
        this.isHolding = false;
        if (!this.canThrow || this.toss !== null || this.turnRequestId !== null) {
            return false;
        }
        if (this.hasDice) {
            this.turnRequestId = this.send({ type: "throw_dice", toss });
        } else {
            this.toss = toss;
            this.pressReady();
        }
        const isSent = this.turnRequestId !== null;
        this.toss = isSent ? this.toss : null;
        return isSent;
    }

    private send(deed: SharedBetDeed): string | null {
        const { snapshot, seatId } = this;
        return snapshot === null
            ? null
            : this.client.sendAction(
                  (requestId) => ({ ...deed, requestId, roundId: snapshot.roundId, seatId }) as SharedBetClientMessage,
              );
    }

    private onSnapshot(snapshot: SharedBetSnapshot): void {
        const isSameRound = snapshot.phase === "Betting" && snapshot.roundId === this.snapshot?.roundId;
        this.snapshot = snapshot;
        this.tableRules = readRules(this.engine.ruleList, snapshot.rules);
        this.sent = null;
        if (!isSameRound) {
            this.wanted = null;
        }
        this.isRestoring = true;
        this.round = [];
        this.dropThrow(null);
    }

    /** The server sends this after every change, and last. */
    private onPrivateState(seatId: string, balanceCents: number): void {
        if (seatId !== this.ownSeatId) {
            this.ownSeatId = seatId;
            this.wanted = null;
            this.sent = null;
        }
        this.cents = balanceCents;
        if (this.isRestoring) {
            this.isRestoring = false;
            this.listener.onRestore();
        }
        this.sendWanted();
    }

    /**
     * Each event is a message of its own. A round and the opening of the next one count as one change here, so that
     * nobody is shown a table in between, where the bets are settled and everyone still seems ready.
     */
    private onEvent(event: SharedBetEvent): void {
        const { round, snapshot } = this;
        if (snapshot === null) {
            return;
        }
        if (round.length === 0 && event.type !== "round_played") {
            this.apply(event);
            return;
        }
        round.push(event);
        if (event.type === "stage_changed") {
            const [played] = round;
            const thrower = snapshot.seats.find(({ seatId }) => seatId === snapshot.thrower?.seatId) ?? null;
            this.round = [];
            round.forEach((step) => this.apply(step));
            this.listener.onRound(played.type === "round_played" ? played.toss : null, thrower);
        }
    }

    private apply(event: SharedBetEvent): void {
        const stakedCents = stakeCents(this.table, this.seatId);
        this.snapshot = applySharedBetEvent(this.snapshot!, event);
        switch (event.type) {
            case "bets_changed":
                if (event.seatId === this.seatId) {
                    this.cents += stakedCents - stakeCents(this.table, this.seatId);
                    this.onOwnBets(event.bets as Bets);
                }
                break;
            case "seat_changed":
                if (event.seat.seatId === this.seatId && event.seat.isReady) {
                    this.turnRequestId = null;
                }
                if (this.toss !== null && !this.canThrow) {
                    this.dropThrow("Somebody sat down, so the dice wait for their bets.");
                }
                break;
            case "stage_changed":
                this.onStage();
                break;
            case "round_played":
                this.cents += event.payoutsCents[this.seatId] ?? 0;
                this.wanted = null;
                this.sent = null;
                this.toss = null;
                this.turnRequestId = null;
                this.isHolding = false;
                break;
        }
    }

    private onOwnBets(bets: Bets): void {
        if (this.sent !== null && areSameBets(this.sent.bets, bets)) {
            this.sent = null;
        }
        this.sendWanted();
    }

    private onStage(): void {
        const { snapshot, wanted, sent, toss } = this;
        if (snapshot?.phase === "Betting") {
            // The time ran out while nobody had a bet, and starts again. A bet made at that moment still counts.
            this.sent = null;
            this.sendWanted();
            this.dropThrow(null);
            return;
        }
        this.wanted = null;
        // Bets that are on their way come too late, and the server will say so itself.
        if (wanted !== null && sent === null) {
            this.listener.onRefuse("Betting closed just before that bet.");
        }
        if (!this.hasDice) {
            this.dropThrow(null);
        } else if (toss !== null) {
            this.toss = null;
            this.turnRequestId = this.send({ type: "throw_dice", toss });
        } else {
            this.turnRequestId = null;
            if (this.isHolding) {
                this.pickUpDice();
            }
        }
    }

    private onActionError(message: string, requestId: string | null): void {
        if (this.sent !== null && requestId === this.sent.requestId) {
            this.sent = null;
            this.wanted = null;
            this.listener.onRefuse(message);
        } else if (this.turnRequestId !== null && requestId === this.turnRequestId) {
            this.toss = null;
            this.turnRequestId = null;
            this.listener.onRefuse(message);
        }
    }

    private onConnectionChanged(): void {
        if (!this.isConnected) {
            this.sent = null;
            this.isHolding = false;
            this.dropThrow(null);
        }
    }

    /** Gives up on a throw that has not happened, if there is one. */
    private dropThrow(message: string | null): void {
        const isUnderWay = this.toss !== null || this.turnRequestId !== null;
        this.toss = null;
        this.turnRequestId = null;
        if (isUnderWay) {
            this.listener.onRefuse(message);
        }
    }

    public changeRules(): boolean {
        return false;
    }

    public override callRunner(): void {
        if (!this.online.canCallRunner) {
            return;
        }
        this.isRunnerCalled = true;
        void this.client.requestRunner().then((result) => {
            this.isRunnerCalled = false;
            if (!result.ok) {
                this.listener.onRefuse("The Chip Runner could not come. Try again in a moment.");
            }
        });
    }

    public override leave(): void {
        const { seatId, snapshot } = this;
        if (seatId !== "") {
            const roundId = snapshot?.roundId ?? "none";
            this.client.sendAction((requestId) => ({ type: "leave_table", requestId, roundId, seatId }));
        }
    }

    public override dispose(): void {
        this.unsubscribers.forEach((unsubscribe) => unsubscribe());
        if (this.betsTimer !== null) {
            this.timers.clearTimeout(this.betsTimer);
        }
    }
}
