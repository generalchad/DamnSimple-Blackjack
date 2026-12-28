import type { Toss } from "../core/dice/Toss";
import type { RandomInt } from "../core/RandomInt";
import type { RuleSet } from "../core/RuleOptions";
import { BetError, ChipBets, hasUndecidedBets, SharedBetEngine, SharedBetState } from "../core/SharedBets";
import type { SeatActionErrorCode, TableEventBase } from "./Protocol";
import type { SharedBetEvent, SharedBetPhase, SharedBetSeatView, Thrower } from "./SharedBetProtocol";
import { hasBets, newSeat, roundIdOf, SharedBetTable, takenSeats, TakenSeat } from "./SharedBetTable";
import { findSeatByGuest, LedgerDelta, SeatGuestResult, TableMutationResult } from "./TableGame";
import {
    BETTING_WINDOW_MS,
    CASHIER_HOLD_MS,
    DISCONNECT_GRACE_MS,
    EMPTY_TABLE_CLOSE_MS,
    MISSED_WINDOWS_LIMIT,
} from "./TableTimes";

/** How long a player has the dice before they are thrown for them. */
export const THROW_WINDOW_MS = 10_000;

/** For a game in which the players take turns to throw the dice. */
export interface DiceTurns<State> {
    /** Whether the next throw starts something new, so that whoever throws needs a bet of their own on it. */
    needsOwnBet(state: State): boolean;
    /** Whether the last throw ended the turn. */
    isTurnOver(state: State): boolean;
}

/** What the shared code needs to know of a game to run it for several players. */
export interface SharedBetGameSetup<
    Bets extends ChipBets,
    State extends SharedBetState<Bets>,
    Rules extends RuleSet<Rules>,
> {
    readonly engine: SharedBetEngine<Bets, State, Rules>;
    /** How long the players watch a round before their time to bet starts to run. */
    readonly roundDisplayMs: number;
    /** What everyone may see of the table. Cards that are still to come must stay out of it. */
    readonly toPublic: (state: State) => SharedBetState<Bets>;
    /** Left out, a round is played as soon as betting closes. */
    readonly turns?: DiceTurns<State>;
}

export type SharedBetResult = TableMutationResult<LedgerDelta, SharedBetEvent>;
type Refusal = Extract<SharedBetResult, { ok: false }>;

type EventBody = SharedBetEvent extends infer E
    ? E extends SharedBetEvent
        ? Omit<E, keyof TableEventBase>
        : never
    : never;

const BET_REFUSALS: Readonly<Record<BetError, readonly [SeatActionErrorCode, string]>> = {
    INVALID_BET: ["INVALID_MESSAGE", "This table has no such bet."],
    BELOW_MINIMUM: ["BET_BELOW_MINIMUM", "That bet is below the table minimum."],
    INSUFFICIENT_FUNDS: ["INSUFFICIENT_FUNDS", "You do not have enough chips for that bet."],
    BET_CLOSED: ["ILLEGAL_ACTION", "That bet cannot be changed now."],
    OVER_LIMIT: ["ILLEGAL_ACTION", "That is more than the bet can hold."],
};

export function refuse(code: SeatActionErrorCode, message: string): Refusal {
    return { ok: false, code, message };
}

export function viewSeat({ seatIndex, seatId, status, isReady }: TakenSeat): SharedBetSeatView {
    return { seatIndex, seatId, status, isReady };
}

export function throwerOf({ throwerSeatId, isHoldingDice }: SharedBetTable): Thrower | null {
    return throwerSeatId === null ? null : { seatId: throwerSeatId, isHolding: isHoldingDice };
}

/** Whether betting can close early: everyone connected is ready, and there is something to play for. */
function isEveryoneReady(table: SharedBetTable): boolean {
    const present = takenSeats(table).filter(({ status }) => status === "occupied");
    const areReady = present.length > 0 && present.every(({ isReady }) => isReady);
    return table.phase === "Betting" && areReady && hasUndecidedBets(table.state);
}

/** When the table next has something to do by itself. A time that has passed, such as 0, means at once. */
export function nextDeadlineMs(table: SharedBetTable): number | null {
    // A seat with chips in play has no end: it waits for the dice, however long its player is away.
    const holds = takenSeats(table)
        .filter((seat) => !hasBets(table, seat))
        .map(({ heldUntilMs }) => heldUntilMs);
    const isDueNow = isEveryoneReady(table) || Object.keys(table.owedCents).length > 0;
    const deadlines = [isDueNow ? 0 : null, table.phaseDeadlineMs, table.emptyCloseDeadlineMs, ...holds].filter(
        (ms) => ms !== null,
    );
    return deadlines.length === 0 ? null : Math.min(...deadlines);
}

/** One change to a table, with the events and the money that come of it. */
export class SharedBetTableRun<
    Bets extends ChipBets,
    State extends SharedBetState<Bets>,
    Rules extends RuleSet<Rules>,
> {
    private readonly events: SharedBetEvent[] = [];
    private readonly ledgerDeltas: LedgerDelta[] = [];
    private shouldCloseTable = false;

    public constructor(
        private readonly setup: SharedBetGameSetup<Bets, State, Rules>,
        private readonly table: SharedBetTable<State, Rules>,
        private readonly nowMs: number,
    ) {}

    public sitDown(guestId: string, connectionId: string): SeatGuestResult<SharedBetEvent> {
        const { table } = this;
        const held = findSeatByGuest(table, guestId);
        const replacedConnectionId = held !== null && held.connectionId !== connectionId ? held.connectionId : null;
        const seatIndex = held?.seatIndex ?? table.seats.findIndex(({ seatId }) => seatId === null);
        if (seatIndex === -1) {
            return refuse("TABLE_BUSY", "This table has no free seat.");
        }
        const seat = table.seats[seatIndex];
        const seatId = seat.seatId ?? `s-${table.nextSeatNumber++}`;
        Object.assign(seat, { seatId, guestId, connectionId, status: "occupied", heldUntilMs: null, missedWindows: 0 });
        this.emitSeat(seat as TakenSeat);
        if (table.phase === "Empty" || table.phase === "Idle") {
            this.openBetting(0);
        }
        return { ...this.finish(), seatIndex, seatId, isReconnect: held !== null, replacedConnectionId };
    }

    public disconnect(seat: TakenSeat, connectionId: string): SharedBetResult {
        if (seat.connectionId !== connectionId) {
            return this.finish();
        }
        seat.connectionId = null;
        if (seat.status === "occupied") {
            seat.status = "disconnected";
            seat.heldUntilMs = this.nowMs + DISCONNECT_GRACE_MS;
            this.emitSeat(seat);
        }
        this.carryOn();
        return this.finish();
    }

    public placeBets(seat: TakenSeat, roundId: string, bets: ChipBets, balanceCents: number): SharedBetResult {
        const { engine } = this.setup;
        const closed = this.refuseUnlessBetting(seat, roundId);
        if (closed !== null) {
            return closed;
        }
        const step = engine.placeBets(this.table.state, seat.seatId, bets as Bets, balanceCents, this.table.rules);
        if (!step.ok) {
            return refuse(...BET_REFUSALS[step.error]);
        }
        this.table.state = step.state;
        this.moveCents(seat, step.balanceCents - balanceCents, "bet");
        this.emitBets(seat);
        seat.missedWindows = 0;
        if (seat.isReady) {
            seat.isReady = false;
            this.emitSeat(seat);
        }
        return this.finish();
    }

    public pressReady(seat: TakenSeat, roundId: string): SharedBetResult {
        const closed = this.refuseUnlessBetting(seat, roundId);
        if (closed !== null) {
            return closed;
        }
        seat.isReady = true;
        this.emitSeat(seat);
        this.carryOn();
        return this.finish();
    }

    public pickUpDice(seat: TakenSeat, roundId: string): SharedBetResult {
        const refusal = this.refuseUnlessThrower(seat, roundId);
        if (refusal !== null) {
            return refusal;
        }
        this.table.isHoldingDice = true;
        this.emit({ type: "thrower_changed", thrower: throwerOf(this.table) });
        return this.finish();
    }

    public throwDice(seat: TakenSeat, roundId: string, toss: Toss, randomInt: RandomInt): SharedBetResult {
        const refusal = this.refuseUnlessThrower(seat, roundId);
        if (refusal !== null) {
            return refusal;
        }
        this.playRound(randomInt, toss);
        return this.finish();
    }

    /** Holds the seat while its player fetches chips. Nobody waits for them, and what they have in play goes on. */
    public visitCashier(seat: TakenSeat): SharedBetResult {
        if (seat.status !== "occupied") {
            return refuse("ILLEGAL_ACTION", "You cannot visit the Cashier right now.");
        }
        seat.status = "reserved";
        seat.heldUntilMs = this.nowMs + CASHIER_HOLD_MS;
        seat.missedWindows = 0;
        this.emitSeat(seat);
        this.carryOn();
        return this.finish();
    }

    /** Gives back every bet that can be taken down. The seat goes at once, or when the dice have decided the rest. */
    public leave(seat: TakenSeat): SharedBetResult {
        if (seat.status !== "leaving") {
            seat.status = "leaving";
            seat.heldUntilMs = null;
            this.takeDownBets(seat);
            if (hasBets(this.table, seat)) {
                this.emitSeat(seat);
            }
            this.carryOn();
        }
        return this.finish();
    }

    /** Does whatever has come due. */
    public advance(randomInt: RandomInt): SharedBetResult {
        const { table, nowMs } = this;
        this.payWhatIsOwed();
        this.carryOn();
        const isTimeUp = table.phaseDeadlineMs !== null && table.phaseDeadlineMs <= nowMs;
        if (table.phase === "Betting" && (isTimeUp || isEveryoneReady(table))) {
            this.closeBetting(randomInt);
        } else if (table.phase === "Throwing" && isTimeUp) {
            this.playRound(randomInt, null);
        }
        if (table.phase === "Empty" && table.emptyCloseDeadlineMs !== null && table.emptyCloseDeadlineMs <= nowMs) {
            table.emptyCloseDeadlineMs = null;
            this.shouldCloseTable = true;
        }
        return this.finish();
    }

    private finish(): Extract<SharedBetResult, { ok: true }> {
        return {
            ok: true,
            events: this.events,
            ledgerDeltas: this.ledgerDeltas,
            nextDeadlineMs: nextDeadlineMs(this.table),
            ...(this.shouldCloseTable ? { shouldCloseTable: true } : {}),
        };
    }

    private refuseUnlessBetting(seat: TakenSeat, roundId: string): Refusal | null {
        if (this.table.phase !== "Betting") {
            return refuse("WRONG_PHASE", "Betting is not open right now.");
        }
        return this.refuseUnlessPresent(seat, roundId);
    }

    private refuseUnlessThrower(seat: TakenSeat, roundId: string): Refusal | null {
        if (this.table.phase !== "Throwing") {
            return refuse("WRONG_PHASE", "It is not time to throw.");
        }
        if (this.table.throwerSeatId !== seat.seatId) {
            return refuse("NOT_YOUR_TURN", "Somebody else has the dice.");
        }
        return this.refuseUnlessPresent(seat, roundId);
    }

    private refuseUnlessPresent(seat: TakenSeat, roundId: string): Refusal | null {
        if (roundId !== roundIdOf(this.table)) {
            return refuse("STALE_ROUND", "That round is over.");
        }
        return seat.status === "occupied" ? null : refuse("ILLEGAL_ACTION", "You cannot do that right now.");
    }

    /** Lets go of seats that are done, and keeps the table moving after any change to who is there. */
    private carryOn(): void {
        const { table } = this;
        this.releaseDoneSeats();
        const hasLostThrower = this.dropAbsentThrower();
        if (table.phase === "Empty") {
            return;
        }
        if (takenSeats(table).length === 0) {
            this.enterEmpty();
        } else if (table.phase === "Throwing" && !hasUndecidedBets(table.state)) {
            this.startRound(0);
        } else if (table.phase === "Throwing" && hasLostThrower) {
            this.giveDice();
        }
    }

    private releaseDoneSeats(): void {
        for (const seat of takenSeats(this.table)) {
            const isDone = seat.status === "leaving" || (seat.heldUntilMs !== null && seat.heldUntilMs <= this.nowMs);
            if (isDone && !hasBets(this.table, seat)) {
                this.release(seat);
            }
        }
    }

    private release(seat: TakenSeat): void {
        seat.status = "empty";
        this.emitSeat(seat);
        this.table.seats[seat.seatIndex] = newSeat(seat.seatIndex);
    }

    /** Whoever has left no longer has the dice. A player who only dropped still does. */
    private dropAbsentThrower(): boolean {
        const { table } = this;
        const isThere = takenSeats(table).some(
            ({ seatId, status }) => seatId === table.throwerSeatId && status !== "leaving",
        );
        if (table.throwerSeatId === null || isThere) {
            return false;
        }
        table.throwerSeatId = null;
        table.isHoldingDice = false;
        this.emit({ type: "thrower_changed", thrower: null });
        return true;
    }

    /** Opens betting, unless nobody is there to bet and nothing is left to decide. */
    private startRound(watchMs: number): void {
        const seats = takenSeats(this.table);
        if (seats.length === 0) {
            this.enterEmpty();
        } else if (seats.some(({ status }) => status === "occupied") || hasUndecidedBets(this.table.state)) {
            this.openBetting(watchMs);
        } else {
            this.enterStage("Idle", null);
        }
    }

    private openBetting(watchMs: number): void {
        const { table } = this;
        table.roundNumber += 1;
        table.emptyCloseTimerId = null;
        table.emptyCloseDeadlineMs = null;
        table.seats.forEach((seat) => (seat.isReady = false));
        this.enterStage("Betting", this.nowMs + watchMs + BETTING_WINDOW_MS);
    }

    private enterEmpty(): void {
        this.enterStage("Empty", null);
        this.table.emptyCloseTimerId = this.table.seq;
        this.table.emptyCloseDeadlineMs = this.nowMs + EMPTY_TABLE_CLOSE_MS;
    }

    private enterStage(phase: SharedBetPhase, phaseDeadlineMs: number | null): void {
        const { table } = this;
        Object.assign(table, { phase, phaseDeadlineMs, isHoldingDice: false });
        this.emit({
            type: "stage_changed",
            phase,
            phaseDeadlineMs,
            roundId: roundIdOf(table),
            thrower: throwerOf(table),
        });
    }

    private closeBetting(randomInt: RandomInt): void {
        const { table, setup } = this;
        if (!hasUndecidedBets(table.state)) {
            // Without a round, nobody has missed one: whoever is here may be waiting for a friend.
            this.startRound(0);
            return;
        }
        for (const seat of takenSeats(table).filter(({ status }) => status === "occupied")) {
            seat.missedWindows = seat.isReady || hasBets(table, seat) ? 0 : seat.missedWindows + 1;
            if (seat.missedWindows >= MISSED_WINDOWS_LIMIT) {
                this.release(seat);
            }
        }
        this.dropAbsentThrower();
        if (setup.turns === undefined) {
            this.playRound(randomInt, null);
        } else {
            this.giveDice();
        }
    }

    /** Starts the time to throw, for whoever has the dice or for the next player in line. */
    private giveDice(): void {
        const { table, setup } = this;
        const holder = takenSeats(table).find(({ seatId }) => seatId === table.throwerSeatId);
        const mayKeep = holder !== undefined && (!setup.turns?.needsOwnBet(table.state) || hasBets(table, holder));
        if (!mayKeep) {
            const next = this.findNextThrower();
            table.throwerSeatId = next?.seatId ?? null;
            table.throwerIndex = next?.seatIndex ?? table.throwerIndex;
        }
        this.enterStage("Throwing", this.nowMs + THROW_WINDOW_MS);
    }

    /** Null when only players who are leaving have bets. The dice are then thrown without anybody. */
    private findNextThrower(): TakenSeat | null {
        const { table } = this;
        const seatCount = table.seats.length;
        const turnsAway = ({ seatIndex }: TakenSeat): number =>
            (seatIndex - table.throwerIndex - 1 + seatCount) % seatCount;
        const [next = null] = takenSeats(table)
            .filter((seat) => seat.status !== "leaving" && hasBets(table, seat))
            .sort((one, other) => turnsAway(one) - turnsAway(other));
        return next;
    }

    /** Draws and settles in one step. The toss is passed on and has no say in what is drawn. */
    private playRound(randomInt: RandomInt, toss: Toss | null): void {
        const { table, setup } = this;
        const { state, payoutsCents } = setup.engine.playRound(table.state, table.rules, randomInt);
        table.state = state;
        for (const seat of takenSeats(table)) {
            this.moveCents(seat, payoutsCents[seat.seatId] ?? 0, "payout");
        }
        this.emit({
            type: "round_played",
            roundId: roundIdOf(table),
            state: setup.toPublic(state),
            payoutsCents,
            toss,
        });
        if (setup.turns?.isTurnOver(state)) {
            table.throwerSeatId = null;
        }
        for (const seat of takenSeats(table).filter(({ status }) => status === "leaving")) {
            this.takeDownBets(seat);
        }
        this.releaseDoneSeats();
        this.dropAbsentThrower();
        this.startRound(setup.roundDisplayMs);
    }

    private takeDownBets(seat: TakenSeat): void {
        const { table, setup } = this;
        const left = setup.engine.betsToPlayOut(table.state, seat.seatId);
        const step = setup.engine.placeBets(table.state, seat.seatId, left, 0, table.rules);
        if (step.ok && step.balanceCents > 0) {
            table.state = step.state;
            this.moveCents(seat, step.balanceCents, "bet");
            this.emitBets(seat);
        }
    }

    private payWhatIsOwed(): void {
        const { table } = this;
        for (const seat of takenSeats(table)) {
            this.moveCents(seat, table.owedCents[seat.seatId] ?? 0, "bet");
        }
        table.owedCents = {};
    }

    /** A "bet" below zero puts chips on the table, and one above zero takes them back. */
    private moveCents({ guestId, seatId }: TakenSeat, deltaCents: number, kind: "bet" | "payout"): void {
        if (deltaCents === 0) {
            return;
        }
        const { table } = this;
        const roundId = roundIdOf(table);
        const entryId = [table.tableId, roundId, seatId, table.nextEntryNumber].join(":");
        table.nextEntryNumber += 1;
        this.ledgerDeltas.push({ entryId, guestId, roundId, handId: null, kind, deltaCents });
    }

    private emitSeat(seat: TakenSeat): void {
        this.emit({ type: "seat_changed", seat: viewSeat(seat) });
    }

    private emitBets({ seatId }: TakenSeat): void {
        this.emit({ type: "bets_changed", seatId, bets: this.table.state.bets[seatId] ?? {} });
    }

    private emit(body: EventBody): void {
        const { table, nowMs } = this;
        table.seq += 1;
        this.events.push({ ...body, seq: table.seq, tableId: table.tableId, serverNowMs: nowMs });
    }
}
