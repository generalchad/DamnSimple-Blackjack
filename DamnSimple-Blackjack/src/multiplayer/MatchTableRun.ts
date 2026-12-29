import type { MatchEngine, MatchLevel } from "../core/Match";
import type { RandomInt } from "../core/RandomInt";
import { areSameRules, readRules, RuleSet, RuleValue } from "../core/RuleOptions";
import type { MatchChoice, MatchEnding, MatchEvent, MatchSeatView, MatchSnapshot, PlayedMove } from "./MatchProtocol";
import {
    matchRoundId,
    MatchSeat,
    MatchTable,
    newMatchSeat,
    peopleAt,
    TakenMatchSeat,
    takenMatchSeats,
} from "./MatchTable";
import { PROTOCOL_VERSION, SeatActionErrorCode } from "./Protocol";
import { findSeatByGuest, LedgerDelta, SeatGuestResult, TableMutationResult } from "./TableGame";
import {
    ABANDONED_MATCH_MS,
    COMPUTER_THINKS_MS,
    EMPTY_TABLE_CLOSE_MS,
    MATCH_WAIT_MS,
    MISSED_MOVES_LIMIT,
    READY_WINDOW_MS,
} from "./TableTimes";

export type MatchTableResult = TableMutationResult<LedgerDelta, MatchEvent>;
type Refusal = Extract<MatchTableResult, { ok: false }>;

/** How well the computer plays for a person who is away. */
const STAND_IN_LEVEL: MatchLevel = "easy";

export function refuseMatch(code: SeatActionErrorCode, message: string): Refusal {
    return { ok: false, code, message };
}

function viewSeat({ seatIndex, seatId, status, computer, isReady, hasStandIn, waitUntilMs }: TakenMatchSeat) {
    return { seatIndex, seatId, status, computer, isReady, hasStandIn, waitUntilMs } satisfies MatchSeatView;
}

/** Whether nobody makes this seat's moves for now. */
function isAway({ computer, hasStandIn, status, missedMoves }: MatchSeat): boolean {
    return computer === null && !hasStandIn && (status === "disconnected" || missedMoves >= MISSED_MOVES_LIMIT);
}

/** When the table next has something to do by itself. */
export function nextMatchDeadlineMs(table: MatchTable): number | null {
    const holds =
        table.phase === "Waiting"
            ? peopleAt(table)
                  .filter(({ status }) => status === "disconnected")
                  .map(({ waitUntilMs }) => waitUntilMs)
            : [];
    const deadlines = [
        table.turnDeadlineMs,
        table.computerMovesAtMs,
        table.pausedAtMs === null ? null : table.pausedAtMs + ABANDONED_MATCH_MS,
        table.readyDeadlineMs,
        table.emptyCloseDeadlineMs,
        ...holds,
    ].filter((ms) => ms !== null);
    return deadlines.length === 0 ? null : Math.min(...deadlines);
}

/** One change to a table where people play a match. */
export class MatchTableRun<State extends object, Move extends object, Rules extends RuleSet<Rules>> {
    private played: PlayedMove | null = null;
    private shouldCloseTable = false;

    /** @param hasClock Whether players run out of time. In the page nobody waits for them, so there they do not. */
    public constructor(
        private readonly engine: MatchEngine<State, Move, Rules>,
        private readonly table: MatchTable<State, Rules>,
        private readonly nowMs: number,
        private readonly hasClock: boolean,
    ) {}

    public sitDown(guestId: string, connectionId: string): SeatGuestResult<MatchEvent> {
        const { table } = this;
        const held = findSeatByGuest(table, guestId);
        const replacedConnectionId = held !== null && held.connectionId !== connectionId ? held.connectionId : null;
        const seatIndex = held?.seatIndex ?? table.seats.findIndex(({ seatId }) => seatId === null);
        if (seatIndex === -1) {
            return refuseMatch("TABLE_BUSY", "This table has no free seat.");
        }
        const seat = table.seats[seatIndex];
        const seatId = seat.seatId ?? `s-${table.nextSeatNumber++}`;
        Object.assign(seat, { seatId, guestId, connectionId, status: "occupied" });
        this.welcomeBack(seat);
        table.hostSeatId ??= seatId;
        if (table.phase === "Empty") {
            Object.assign(table, { phase: "Waiting", emptyCloseTimerId: null, emptyCloseDeadlineMs: null });
        }
        this.carryOn(null);
        return { ...this.finish(true), seatIndex, seatId, isReconnect: held !== null, replacedConnectionId };
    }

    public disconnect(seat: TakenMatchSeat, connectionId: string): MatchTableResult {
        if (seat.connectionId !== connectionId) {
            return this.finish(false);
        }
        seat.connectionId = null;
        seat.status = "disconnected";
        seat.isReady = false;
        seat.waitUntilMs = this.nowMs + MATCH_WAIT_MS;
        this.carryOn(null);
        return this.finish(true);
    }

    public pressReady(seat: TakenMatchSeat, randomInt: RandomInt): MatchTableResult {
        const refusal = this.refuseUnlessWaiting();
        if (refusal !== null) {
            return refusal;
        }
        seat.isReady = true;
        this.carryOn(randomInt);
        return this.finish(true);
    }

    public changeRules(seat: TakenMatchSeat, wanted: object): MatchTableResult {
        const refusal = this.refuseUnlessHost(seat);
        if (refusal !== null) {
            return refusal;
        }
        const { table, engine } = this;
        const rules = readRules(engine.ruleList, wanted);
        if (!areSameRules(engine.ruleList, rules, table.rules)) {
            // The last match was played under other rules, and nobody agreed to these yet.
            Object.assign(table, { rules, players: [], state: null, result: null });
            table.seats.forEach((other) => (other.isReady = false));
            this.carryOn(null);
        }
        return this.finish(true);
    }

    public seatComputer(
        host: TakenMatchSeat,
        seatIndex: number,
        level: MatchLevel | null,
        randomInt: RandomInt,
    ): MatchTableResult {
        const refusal = this.refuseUnlessHost(host);
        if (refusal !== null) {
            return refusal;
        }
        const { table } = this;
        const seat = table.seats[seatIndex];
        if (seat === undefined || seat.guestId !== null) {
            return refuseMatch("ILLEGAL_ACTION", "Somebody has that seat.");
        }
        if (level === null) {
            table.seats[seatIndex] = newMatchSeat(seatIndex);
        } else {
            const seatId = seat.seatId ?? `s-${table.nextSeatNumber++}`;
            Object.assign(seat, { seatId, status: "occupied", computer: level });
        }
        this.carryOn(randomInt);
        return this.finish(true);
    }

    public move(seat: TakenMatchSeat, roundId: string, wanted: object, randomInt: RandomInt): MatchTableResult {
        const { table, engine } = this;
        if (table.phase !== "Playing") {
            return refuseMatch("WRONG_PHASE", "No match is being played.");
        }
        if (this.turnSeat !== seat) {
            return refuseMatch("NOT_YOUR_TURN", "It is not your turn.");
        }
        if (roundId !== matchRoundId(table)) {
            return refuseMatch("STALE_ROUND", "The match has moved on.");
        }
        const move = engine.readMove(wanted);
        if (move === null || !this.play(seat, move, randomInt)) {
            return refuseMatch("ILLEGAL_ACTION", "The rules do not allow that.");
        }
        this.welcomeBack(seat);
        this.carryOn(null);
        return this.finish(true);
    }

    public choose(seat: TakenMatchSeat, absentSeatId: string, choice: MatchChoice): MatchTableResult {
        const { table, nowMs } = this;
        const absent = takenMatchSeats(table).find(({ seatId }) => seatId === absentSeatId);
        const isPlaying = table.phase === "Playing" && table.players.includes(seat.seatId);
        if (!isPlaying || absent === undefined || absent === seat || !table.players.includes(absentSeatId)) {
            return refuseMatch("ILLEGAL_ACTION", "There is nobody to wait for.");
        }
        if (absent.waitUntilMs === null || absent.waitUntilMs > nowMs) {
            return refuseMatch("ILLEGAL_ACTION", "They still have time to come back.");
        }
        switch (choice) {
            case "wait":
                absent.waitUntilMs = nowMs + MATCH_WAIT_MS;
                table.pausedAtMs &&= nowMs;
                break;
            case "computer":
                absent.waitUntilMs = null;
                absent.hasStandIn = true;
                break;
            case "end":
                this.endMatch("stopped", null);
                break;
        }
        this.carryOn(null);
        return this.finish(true);
    }

    /** Gives up the seat. Between two players that ends the match, and among more the computer plays on. */
    public leave(seat: TakenMatchSeat, randomInt: RandomInt): MatchTableResult {
        const { table } = this;
        const isInMatch = table.phase === "Playing" && table.players.includes(seat.seatId);
        const others = table.players.filter((seatId) => seatId !== seat.seatId);
        const peopleLeft = peopleAt(table).filter((other) => others.includes(other.seatId));
        if (isInMatch && others.length > 1 && peopleLeft.length > 0) {
            const { seatIndex, seatId } = seat;
            const computer: MatchSeat = { ...newMatchSeat(seatIndex), seatId, status: "occupied" };
            table.seats[seatIndex] = { ...computer, computer: STAND_IN_LEVEL };
        } else {
            if (isInMatch) {
                this.endMatch("left", others.length === 1 ? others[0] : null);
            }
            this.release(seat);
        }
        this.carryOn(randomInt);
        return this.finish(true);
    }

    /** Does whatever has come due. */
    public advance(randomInt: RandomInt): MatchTableResult {
        const { table } = this;
        const before = JSON.stringify(table);
        if (this.isDue(table.pausedAtMs === null ? null : table.pausedAtMs + ABANDONED_MATCH_MS)) {
            const gone = peopleAt(table).filter(isAway);
            this.endMatch("stopped", null);
            gone.forEach((seat) => this.release(seat));
        }
        if (this.isDue(table.computerMovesAtMs)) {
            this.moveByComputer(randomInt);
        } else if (this.isDue(table.turnDeadlineMs)) {
            this.moveForSlowPlayer(randomInt);
        }
        if (this.isDue(table.readyDeadlineMs)) {
            peopleAt(table)
                .filter(({ isReady }) => !isReady)
                .forEach((seat) => this.release(seat));
        }
        if (table.phase === "Waiting") {
            peopleAt(table)
                .filter(({ status, waitUntilMs }) => status === "disconnected" && this.isDue(waitUntilMs))
                .forEach((seat) => this.release(seat));
        }
        this.carryOn(randomInt);
        if (table.phase === "Empty" && this.isDue(table.emptyCloseDeadlineMs)) {
            table.emptyCloseDeadlineMs = null;
            this.shouldCloseTable = true;
        }
        return this.finish(JSON.stringify(table) !== before);
    }

    private isDue(deadlineMs: number | null): boolean {
        return deadlineMs !== null && deadlineMs <= this.nowMs;
    }

    private get turnSeat(): TakenMatchSeat | null {
        const { table, engine } = this;
        const player = table.phase === "Playing" && table.state !== null ? engine.turnOf(table.state) : null;
        const seatId = player === null ? null : table.players[player];
        return takenMatchSeats(table).find((seat) => seat.seatId === seatId) ?? null;
    }

    private refuseUnlessWaiting(): Refusal | null {
        return this.table.phase === "Waiting"
            ? null
            : refuseMatch("WRONG_PHASE", "That can wait until the match is over.");
    }

    private refuseUnlessHost({ seatId }: TakenMatchSeat): Refusal | null {
        return this.table.hostSeatId === seatId
            ? this.refuseUnlessWaiting()
            : refuseMatch("ILLEGAL_ACTION", "The player who sat down first chooses that.");
    }

    /** Whoever comes back or makes a move takes over from the computer, and nobody waits for them any more. */
    private welcomeBack(seat: MatchSeat): void {
        seat.missedMoves = 0;
        seat.hasStandIn = false;
        seat.waitUntilMs = null;
    }

    private release({ seatIndex }: MatchSeat): void {
        this.table.seats[seatIndex] = newMatchSeat(seatIndex);
    }

    /** False if the rules do not allow the move. */
    private play({ seatId }: TakenMatchSeat, move: Move, randomInt: RandomInt): boolean {
        const { table, engine, nowMs } = this;
        const step = engine.play(table.state!, move, table.rules, randomInt);
        if (step === null) {
            return false;
        }
        table.state = step.state;
        table.moveNumber += 1;
        table.turnStartsAtMs = nowMs + Math.ceil(step.showMs);
        table.turnDeadlineMs = null;
        table.computerMovesAtMs = null;
        this.played = { seatId, move };
        if (engine.turnOf(step.state) === null) {
            const winner = engine.winnerOf(step.state);
            this.endMatch("played", winner === null ? null : table.players[winner]);
        }
        return true;
    }

    private moveByComputer(randomInt: RandomInt): void {
        const seat = this.turnSeat;
        if (seat !== null) {
            this.playChosen(seat, seat.computer ?? STAND_IN_LEVEL, randomInt);
        }
    }

    private moveForSlowPlayer(randomInt: RandomInt): void {
        const seat = this.turnSeat;
        if (seat === null) {
            return;
        }
        seat.missedMoves += 1;
        if (seat.missedMoves >= MISSED_MOVES_LIMIT) {
            seat.waitUntilMs = this.nowMs;
        }
        this.playChosen(seat, STAND_IN_LEVEL, randomInt);
    }

    private playChosen(seat: TakenMatchSeat, level: MatchLevel, randomInt: RandomInt): void {
        const { table, engine } = this;
        const move = engine.chooseMove(table.state!, table.rules, level, randomInt);
        if (!this.play(seat, move, randomInt)) {
            // Only a fault in the game brings this about. Without an end, the match would try it for ever.
            this.endMatch("stopped", null);
        }
    }

    private endMatch(ending: MatchEnding, winnerSeatId: string | null): void {
        const { table, nowMs } = this;
        Object.assign(table, {
            phase: "Waiting",
            result: { ending, winnerSeatId },
            turnDeadlineMs: null,
            computerMovesAtMs: null,
            pausedAtMs: null,
        });
        for (const seat of table.seats) {
            seat.isReady = false;
            seat.hasStandIn = false;
            seat.missedMoves = 0;
            seat.waitUntilMs = seat.status === "disconnected" ? nowMs + MATCH_WAIT_MS : null;
        }
    }

    /**
     * Keeps the table moving after any change to who is there.
     * @param randomInt Left out where no match can start.
     */
    private carryOn(randomInt: RandomInt | null): void {
        const { table } = this;
        const people = peopleAt(table);
        if (people.length === 0) {
            this.empty();
            return;
        }
        if (!people.some(({ seatId }) => seatId === table.hostSeatId)) {
            table.hostSeatId = people[0].seatId;
        }
        if (table.phase === "Waiting") {
            this.waitForReady(people, randomInt);
        }
        if (table.phase === "Playing") {
            this.runClock();
        }
    }

    private empty(): void {
        const { table, nowMs } = this;
        if (table.phase === "Empty") {
            return;
        }
        Object.assign(table, {
            phase: "Empty",
            seats: table.seats.map(({ seatIndex }) => newMatchSeat(seatIndex)),
            hostSeatId: null,
            players: [],
            state: null,
            result: null,
            turnStartsAtMs: null,
            readyDeadlineMs: null,
            emptyCloseTimerId: table.seq,
            emptyCloseDeadlineMs: nowMs + EMPTY_TABLE_CLOSE_MS,
        });
    }

    private waitForReady(people: readonly TakenMatchSeat[], randomInt: RandomInt | null): void {
        const { table, engine } = this;
        const hasPlayers = takenMatchSeats(table).length >= engine.fewestPlayers;
        if (randomInt !== null && hasPlayers && people.every(({ isReady }) => isReady)) {
            this.startMatch(randomInt);
            return;
        }
        const isSomebodyKept = hasPlayers && people.some(({ isReady }) => isReady);
        table.readyDeadlineMs = isSomebodyKept ? (table.readyDeadlineMs ?? this.nowMs + READY_WINDOW_MS) : null;
    }

    private startMatch(randomInt: RandomInt): void {
        const { table, engine, nowMs } = this;
        const seats = takenMatchSeats(table);
        const { firstSeatIndex } = table;
        const first =
            firstSeatIndex === null
                ? randomInt(seats.length)
                : Math.max(
                      0,
                      seats.findIndex(({ seatIndex }) => seatIndex > firstSeatIndex),
                  );
        Object.assign(table, {
            phase: "Playing",
            players: seats.map(({ seatId }) => seatId),
            firstSeatIndex: seats[first].seatIndex,
            matchNumber: table.matchNumber + 1,
            moveNumber: 0,
            state: engine.newMatch(table.rules, seats.length, first, randomInt),
            result: null,
            turnStartsAtMs: nowMs,
            readyDeadlineMs: null,
        });
        seats.forEach((seat) => (seat.isReady = false));
    }

    /** Starts, stops or keeps the time for whoever has to move, by who is there now. */
    private runClock(): void {
        const { table, nowMs } = this;
        const seat = this.turnSeat!;
        const startsAtMs = Math.max(nowMs, table.turnStartsAtMs ?? 0);
        const isWatched = peopleAt(table).some(({ status }) => status === "occupied");
        const isPaused = !isWatched || isAway(seat);
        const isComputer = !isPaused && (seat.computer !== null || seat.hasStandIn);
        const isTimed = !isPaused && !isComputer && this.hasClock;
        table.pausedAtMs = isPaused ? (table.pausedAtMs ?? nowMs) : null;
        table.computerMovesAtMs = isComputer ? (table.computerMovesAtMs ?? startsAtMs + COMPUTER_THINKS_MS) : null;
        table.turnDeadlineMs = isTimed ? (table.turnDeadlineMs ?? startsAtMs + this.engine.moveMs) : null;
    }

    private finish(hasChanged: boolean): Extract<MatchTableResult, { ok: true }> {
        const { table, nowMs, played } = this;
        const events: MatchEvent[] = [];
        if (hasChanged) {
            table.seq += 1;
            const { seq, tableId, serverNowMs, ...view } = viewMatchTable(this.engine, table, nowMs);
            events.push({ type: "match_updated", seq, tableId, serverNowMs, table: view, played });
        }
        return {
            ok: true,
            events,
            ledgerDeltas: [],
            nextDeadlineMs: nextMatchDeadlineMs(table),
            ...(this.shouldCloseTable ? { shouldCloseTable: true } : {}),
        };
    }
}

export function viewMatchTable<State extends object, Move extends object, Rules extends RuleSet<Rules>>(
    engine: MatchEngine<State, Move, Rules>,
    table: MatchTable<State, Rules>,
    nowMs: number,
): MatchSnapshot {
    const player = table.phase === "Playing" && table.state !== null ? engine.turnOf(table.state) : null;
    return {
        protocolVersion: PROTOCOL_VERSION,
        game: table.game,
        tableId: table.tableId,
        maxSeats: table.seats.length,
        seq: table.seq,
        phase: table.phase,
        roundId: matchRoundId(table),
        serverNowMs: nowMs,
        rules: table.rules as Readonly<Record<string, RuleValue>>,
        seats: takenMatchSeats(table).map(viewSeat),
        hostSeatId: table.hostSeatId,
        players: [...table.players],
        state: table.state,
        turnSeatId: player === null ? null : table.players[player],
        turnStartsAtMs: table.turnStartsAtMs,
        turnDeadlineMs: table.turnDeadlineMs,
        readyDeadlineMs: table.readyDeadlineMs,
        result: table.result,
    };
}
