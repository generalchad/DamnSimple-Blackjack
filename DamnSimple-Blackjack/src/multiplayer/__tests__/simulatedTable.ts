import type { RuleSet } from "../../core/RuleOptions";
import { ChipBets, SharedBetState, stakeCents } from "../../core/SharedBets";
import type { SharedBetViews } from "../Protocol";
import type { SharedBetDeed, SharedBetEvent, SharedBetSnapshot } from "../SharedBetProtocol";
import { applySharedBetEvent } from "../SharedBetSnapshotReducer";
import type { SharedBetTable } from "../SharedBetTable";
import type { TableAction, TableGame, TableMutationResult } from "../TableGame";
import { ServerShoe } from "../ServerShoe";

export const STARTING_CENTS = 100_000;

type Outcome = TableMutationResult;

/**
 * A table with a clock and wallets, but no server. After every change it checks what must always hold: no ledger entry
 * comes twice, nobody goes below zero, a browser that follows the events sees the table as it is, and the table
 * survives being saved.
 */
export class SimulatedTable<State extends SharedBetState<ChipBets>, Rules extends RuleSet<Rules>> {
    public nowMs = 1_000_000;
    public table: SharedBetTable<State, Rules>;
    public events: SharedBetEvent[] = [];
    /** Hears of every change as it happens, as the players' browsers do. */
    public onChange: () => void = () => undefined;
    public readonly balances = new Map<string, number>();
    private readonly entryIds = new Set<string>();
    private readonly connections = new Map<string, string>();
    private connectionCount = 0;
    private mirror: SharedBetSnapshot;

    public constructor(
        private readonly game: TableGame<SharedBetTable<State, Rules>, SharedBetViews>,
        private readonly randomInt: (maxExclusive: number) => number,
        maxSeats = 7,
    ) {
        this.table = game.createTable("table-1", null, {
            tableConfig: { maxSeats },
            createShoe: () => ServerShoe.fromFixedDraws([], () => 0),
            randomInt,
        });
        this.mirror = this.snapshot;
    }

    public get snapshot(): SharedBetSnapshot {
        return this.game.buildPublicSnapshot(this.table, this.nowMs);
    }

    public sit(guestId: string): Outcome {
        this.connectionCount += 1;
        const connectionId = `c-${this.connectionCount}`;
        const result = this.game.seatGuest(this.table, guestId, connectionId, this.nowMs);
        if (result.ok) {
            this.connections.set(guestId, connectionId);
            this.balances.set(guestId, this.balanceOf(guestId));
        }
        return this.apply(result);
    }

    public drop(guestId: string): Outcome {
        const connectionId = this.connections.get(guestId) ?? "none";
        return this.apply(this.game.markDisconnected(this.table, guestId, connectionId, this.nowMs));
    }

    public act(guestId: string, deed: SharedBetDeed | TableAction): Outcome {
        const ids = { requestId: "q", roundId: this.snapshot.roundId, seatId: this.seatIdOf(guestId) ?? "none" };
        const balanceCents = this.balanceOf(guestId);
        const context = { balanceCents, nowMs: this.nowMs, randomInt: this.randomInt };
        return this.apply(this.game.act(this.table, guestId, { ...ids, ...deed }, context));
    }

    public bet(guestId: string, bets: ChipBets): Outcome {
        return this.act(guestId, { type: "place_bets", bets });
    }

    public leave(guestId: string): Outcome {
        const seatId = this.seatIdOf(guestId) ?? "none";
        return this.act(guestId, { type: "leave_table", requestId: "q", roundId: "any", seatId });
    }

    /** Lets time pass, doing each thing when it is due, as the server's timer does. */
    public wait(ms: number): void {
        const untilMs = this.nowMs + ms;
        for (let steps = 0; ; steps += 1) {
            const dueMs = this.game.computeNextDeadlineMs(this.table);
            if (dueMs === null || dueMs > untilMs) {
                break;
            }
            expect(steps).toBeLessThan(1_000);
            this.nowMs = Math.max(this.nowMs, dueMs);
            this.apply(this.game.advanceTimers(this.table, this.nowMs, this.randomInt));
        }
        this.nowMs = untilMs;
    }

    /** Does only what is due now. */
    public tick(): void {
        this.wait(0);
    }

    /** Stops the service and starts it again after a while. */
    public restart(downMs: number, change: (json: string) => string = (json) => json): void {
        const json = change(this.game.serialize(this.table));
        this.nowMs += downMs;
        this.table = this.game.deserialize(json, this.randomInt);
        this.game.prepareForReconnect(this.table, this.nowMs);
        this.mirror = this.snapshot;
    }

    public balanceOf(guestId: string): number {
        return this.balances.get(guestId) ?? STARTING_CENTS;
    }

    public seatIdOf(guestId: string): string | null {
        return this.table.seats.find((seat) => seat.guestId === guestId)?.seatId ?? null;
    }

    public statusOf(guestId: string): string | null {
        return this.table.seats.find((seat) => seat.guestId === guestId)?.status ?? null;
    }

    public stakeOf(guestId: string): number {
        return stakeCents(this.table.state, this.seatIdOf(guestId) ?? "none");
    }

    /** Whose turn it is to throw, by guest. */
    public get thrower(): string | null {
        const seatId = this.snapshot.thrower?.seatId;
        return this.table.seats.find((seat) => seat.seatId === seatId && seatId !== undefined)?.guestId ?? null;
    }

    public privateState(guestId: string) {
        const meta = { hasRecoveryCode: false, resetCooldownEndsAtMs: null, conciergeCooldownEndsAtMs: null };
        const balanceCents = this.balanceOf(guestId);
        return this.game.buildPrivatePlayerState(this.table, guestId, balanceCents, meta, this.nowMs);
    }

    private apply(result: TableMutationResult<never, SharedBetEvent> | Outcome): Outcome {
        if (result.ok) {
            for (const { entryId, guestId, deltaCents } of result.ledgerDeltas) {
                expect(this.entryIds.has(entryId)).toBe(false);
                this.entryIds.add(entryId);
                this.balances.set(guestId, this.balanceOf(guestId) + deltaCents);
                expect(this.balanceOf(guestId)).toBeGreaterThanOrEqual(0);
            }
            this.events = result.events as SharedBetEvent[];
            this.mirror = this.events.reduce(applySharedBetEvent, this.mirror);
        }
        const withoutClock = { ...this.snapshot, serverNowMs: 0 };
        expect({ ...this.mirror, serverNowMs: 0 }).toEqual(withoutClock);
        const json = this.game.serialize(this.table);
        const isOwing = Object.keys(this.table.owedCents).length > 0;
        if (this.keepsBetsWhenSaved && !isOwing) {
            expect(this.game.serialize(this.game.deserialize(json, () => 0))).toBe(json);
        }
        if (result.ok) {
            this.onChange();
        }
        return result as Outcome;
    }

    /** Baccarat pays waiting bets back instead. */
    private get keepsBetsWhenSaved(): boolean {
        return this.table.game === "craps";
    }
}
