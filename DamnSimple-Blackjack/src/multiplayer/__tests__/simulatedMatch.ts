import { PebbleMove, PebbleRules, PEBBLES, PebbleState } from "../../core/__tests__/pebbles";
import type { MatchEngine } from "../../core/Match";
import type { RuleSet } from "../../core/RuleOptions";
import { MatchDeed, MatchEvent, MatchSeatView, MatchSnapshot, PlayedMove } from "../MatchProtocol";
import type { MatchTable } from "../MatchTable";
import { createMatchTableGame } from "../MatchTableGame";
import type { TableAction } from "../TableGame";
import { ServerShoe } from "../ServerShoe";

/**
 * A table of a match game with a clock, but no server. After every change it checks what must always hold: the event
 * tells the whole table, and the table survives being saved.
 */
export class SimulatedMatch<
    State extends object = PebbleState,
    Move extends object = PebbleMove,
    Rules extends RuleSet<Rules> = PebbleRules,
> {
    public nowMs = 1_000_000;
    public readonly moves: PlayedMove[] = [];
    public isClosed = false;
    public table: MatchTable<State, Rules>;
    private readonly game;
    private connections = 0;

    public constructor(
        engine: MatchEngine<State, Move, Rules>,
        private readonly randomInt: (maxExclusive: number) => number = () => 0,
    ) {
        this.game = createMatchTableGame(engine);
        const createShoe = () => ServerShoe.fromFixedDraws([], () => 0);
        this.table = this.game.createTable("table-1", null, { tableConfig: {}, createShoe, randomInt });
    }

    public static ofPebbles(): SimulatedMatch {
        return new SimulatedMatch(PEBBLES);
    }

    public get view(): MatchSnapshot {
        return this.game.buildPublicSnapshot(this.table, this.nowMs);
    }

    public sit(guestId: string): string {
        this.connections += 1;
        const result = this.game.seatGuest(this.table, guestId, `c-${this.connections}`, this.nowMs);
        return this.check(result);
    }

    public drop(guestId: string): string {
        const connectionId = this.table.seats.find((seat) => seat.guestId === guestId)?.connectionId ?? "none";
        return this.check(this.game.markDisconnected(this.table, guestId, connectionId, this.nowMs));
    }

    /** "ok", or why the table refused. */
    public act(guestId: string, deed: MatchDeed | { type: "leave_table" }, roundId = this.view.roundId): string {
        const action = { ...deed, requestId: "q", roundId, seatId: this.idOf(guestId) } as TableAction;
        const context = { balanceCents: 0, nowMs: this.nowMs, randomInt: this.randomInt };
        return this.check(this.game.act(this.table, guestId, action, context));
    }

    public ready(...guestIds: string[]): void {
        guestIds.forEach((guestId) => expect(this.act(guestId, { type: "press_ready" })).toBe("ok"));
    }

    public move(guestId: string, move: Move): string {
        return this.act(guestId, { type: "match_move", move });
    }

    public wait(ms: number): void {
        const untilMs = this.nowMs + ms;
        for (let steps = 0; ; steps += 1) {
            const dueMs = this.game.computeNextDeadlineMs(this.table);
            if (dueMs === null || dueMs > untilMs) {
                break;
            }
            expect(steps).toBeLessThan(5_000);
            this.nowMs = Math.max(this.nowMs, dueMs);
            this.check(this.game.advanceTimers(this.table, this.nowMs, this.randomInt));
        }
        this.nowMs = untilMs;
    }

    /** Stops the service and starts it again after a while. */
    public restart(downMs: number, change: (json: string) => string = (json) => json): void {
        const json = change(this.game.serialize(this.table));
        this.nowMs += downMs;
        this.table = this.game.deserialize(json, this.randomInt);
        this.game.prepareForReconnect(this.table, this.nowMs);
    }

    public idOf(guestId: string): string {
        return this.table.seats.find((seat) => seat.guestId === guestId)?.seatId ?? "none";
    }

    public seat(guestId: string): MatchSeatView | undefined {
        const seatId = this.idOf(guestId);
        return this.view.seats.find((seat) => seat.seatId === seatId);
    }

    /** Whose turn it is, by guest, or "computer". */
    public get turn(): string | null {
        const { turnSeatId } = this.view;
        const seat = this.table.seats.find(({ seatId }) => turnSeatId !== null && seatId === turnSeatId);
        return seat === undefined ? null : (seat.guestId ?? "computer");
    }

    private check(
        result: { ok: true; events: MatchEvent[]; shouldCloseTable?: boolean } | { ok: false; code: string },
    ): string {
        if (!result.ok) {
            return result.code;
        }
        this.isClosed ||= result.shouldCloseTable === true;
        expect(result.events.length).toBeLessThanOrEqual(1);
        for (const { table, seq, played } of result.events) {
            expect({ ...this.view }).toMatchObject({ ...table, seq });
            if (played !== null) {
                this.moves.push(played);
            }
        }
        const json = this.game.serialize(this.table);
        expect(this.game.serialize(this.game.deserialize(json, this.randomInt))).toBe(json);
        return "ok";
    }
}
