import { Rank, Suit } from "../../game/Card";
import { GameResult } from "../../game/GameState";
import { PrivatePlayerState, PublicTableSnapshot, TableEvent } from "../Protocol";
import { SerializedCard, ServerShoe } from "../ServerShoe";
import {
    advanceTimers,
    computeNextDeadlineMs,
    findSeatByGuest,
    markDisconnected,
    placeBet,
    seatGuest,
} from "../TableEngine";
import { TurnRequest, playerDouble, takeInsurance } from "../TableRoundFlow";
import { deserializeTable, serializeTable } from "../TableSerializer";
import {
    InternalHand,
    InternalSeat,
    LedgerDelta,
    TableConfig,
    TableMutationResult,
    TableRecord,
    createEmptyTableRecord,
} from "../TableTypes";
import { buildPrivatePlayerState, buildPublicSnapshot } from "../TableViewBuilder";

const T0 = 1_000_000;
const STARTING_CENTS = 100_000;
const SHOE_SIZE = 128;
const BET_CHIPS = 20;
const SUITS: Record<string, Suit> = { h: Suit.Hearts, d: Suit.Diamonds, c: Suit.Clubs, s: Suit.Spades };

const RUN_A_DRAWS = ["10s", "Ah", "6c", "Ad", "Kh", "5c", "9d"];
const RUN_B_DRAWS = ["4s", "Ah", "6c", "Ad", "Kh", "5c", "9d", "5s"];

function card(code: string): SerializedCard {
    const suit = SUITS[code.slice(-1)];
    return { suit, rank: code.slice(0, -1) as Rank };
}

/** Deals the given cards first, then plain twos up to a fixed size so both runs report equal remaining counts. */
function fixedShoe(codes: readonly string[]): ServerShoe {
    const filler = Array.from({ length: SHOE_SIZE - codes.length }, () => card("2c"));
    return ServerShoe.fromFixedDraws([...codes.map(card), ...filler]);
}

type Ok = Extract<TableMutationResult, { ok: true }>;

class Harness {
    public readonly table: TableRecord;
    public nowMs: number;
    public readonly balances: Map<string, number>;
    public readonly events: TableEvent[] = [];
    public readonly deltas: LedgerDelta[] = [];

    private constructor(table: TableRecord, nowMs: number, balances: Map<string, number>) {
        this.table = table;
        this.nowMs = nowMs;
        this.balances = new Map(balances);
    }

    public static create(draws: readonly string[], config: Partial<TableConfig> = {}): Harness {
        return new Harness(createEmptyTableRecord("t1", fixedShoe(draws), config), T0, new Map());
    }

    public static restored(table: TableRecord, source: Harness): Harness {
        return new Harness(table, source.nowMs, source.balances);
    }

    public run(result: TableMutationResult): Ok {
        if (!result.ok) {
            throw new Error(`Unexpected ${result.code}: ${result.message}`);
        }
        this.events.push(...result.events);
        this.deltas.push(...result.ledgerDeltas);
        for (const delta of result.ledgerDeltas) {
            this.balances.set(delta.guestId, (this.balances.get(delta.guestId) ?? 0) + delta.deltaCents);
        }
        return result;
    }

    public join(guestId: string, balance = STARTING_CENTS): void {
        this.balances.set(guestId, balance);
        const result = seatGuest(this.table, guestId, `conn-${guestId}`, this.nowMs);
        if (!result.ok) {
            throw new Error(result.message);
        }
        this.run(result);
    }

    public seat(guestId: string): InternalSeat {
        const seat = findSeatByGuest(this.table, guestId);
        if (seat === null) {
            throw new Error(`${guestId} is not seated`);
        }
        return seat;
    }

    public hand(guestId: string, index = 0): InternalHand {
        return this.seat(guestId).hands[index];
    }

    public bet(guestId: string, chips: number): void {
        const seat = this.seat(guestId);
        this.run(
            placeBet(
                this.table,
                {
                    guestId,
                    seatId: seat.seatId as string,
                    roundId: this.table.roundId as string,
                    decisionId: seat.betDecisionId as string,
                    betChips: chips,
                },
                this.balances.get(guestId) as number,
                this.nowMs,
            ),
        );
    }

    /** Moves the clock to the next deadline and runs the timers. */
    public tick(): Ok {
        const next = computeNextDeadlineMs(this.table);
        if (next === null) {
            throw new Error("No deadline pending");
        }
        this.nowMs = Math.max(this.nowMs, next);
        return this.run(advanceTimers(this.table, this.nowMs));
    }

    public turn(guestId: string, handIndex = 0): TurnRequest {
        return {
            guestId,
            seatId: this.seat(guestId).seatId as string,
            roundId: this.table.roundId as string,
            handId: this.hand(guestId, handIndex).handId,
        };
    }

    public double(guestId: string, handIndex = 0): Ok {
        const balance = this.balances.get(guestId) as number;
        return this.run(playerDouble(this.table, this.turn(guestId, handIndex), balance, this.nowMs));
    }

    public takeInsurance(guestId: string): Ok {
        const balance = this.balances.get(guestId) as number;
        return this.run(takeInsurance(this.table, this.turn(guestId), balance, this.nowMs));
    }

    public disconnect(guestId: string): void {
        this.run(markDisconnected(this.table, guestId, `conn-${guestId}`, this.nowMs));
    }

    public reconnect(guestId: string): void {
        const result = seatGuest(this.table, guestId, `conn-${guestId}`, this.nowMs);
        if (!result.ok) {
            throw new Error(result.message);
        }
        this.run(result);
    }
}

interface CapturedViews {
    readonly public: unknown;
    readonly private: { readonly g1: unknown; readonly g2: unknown };
    readonly publicSnapshot: PublicTableSnapshot;
    readonly publicJson: string;
}

interface ScenarioRun {
    readonly harness: Harness;
    readonly afterDeal: CapturedViews;
    readonly afterInsurance: CapturedViews;
    readonly beforeDouble: CapturedViews;
    readonly preRevealEvents: TableEvent[];
}

function withoutServerNowMs(value: unknown): unknown {
    return JSON.parse(JSON.stringify(value), (key, field) => (key === "serverNowMs" ? undefined : field));
}

function captureViews(harness: Harness): CapturedViews {
    const meta = { hasRecoveryCode: false, resetCooldownEndsAtMs: null, conciergeCooldownEndsAtMs: null };
    const snapshot = buildPublicSnapshot(harness.table, harness.nowMs);
    const privateOf = (guestId: string): PrivatePlayerState =>
        buildPrivatePlayerState(harness.table, guestId, harness.balances.get(guestId) as number, meta, harness.nowMs);
    return {
        public: withoutServerNowMs(snapshot),
        private: {
            g1: withoutServerNowMs(privateOf("g1")),
            g2: withoutServerNowMs(privateOf("g2")),
        },
        publicSnapshot: snapshot,
        publicJson: JSON.stringify(snapshot),
    };
}

function comparableViews(capture: CapturedViews): { public: unknown; private: { g1: unknown; g2: unknown } } {
    return { public: capture.public, private: capture.private };
}

/** Seats both guests, bets 20 each and runs the deal interval to the insurance window. */
function dealToInsuranceWindow(draws: readonly string[]): Harness {
    const harness = Harness.create(draws);
    harness.join("g1");
    harness.join("g2");
    harness.bet("g1", BET_CHIPS);
    harness.bet("g2", BET_CHIPS);
    harness.tick();
    return harness;
}

/** Runs the documented correctness scenario to settlement, capturing every view still pre-reveal. */
function playCorrectnessScenario(draws: readonly string[]): ScenarioRun {
    const harness = dealToInsuranceWindow(draws);
    const afterDeal = captureViews(harness);
    harness.takeInsurance("g2");
    const afterInsurance = captureViews(harness);
    const preRevealEvents = harness.events.slice();
    const beforeDouble = captureViews(harness);
    harness.double("g2");
    return { harness, afterDeal, afterInsurance, beforeDouble, preRevealEvents };
}

function expectUniqueEntryIds(...deltasGroups: ReadonlyArray<readonly LedgerDelta[]>): void {
    const allDeltas = deltasGroups.flat();
    expect(new Set(allDeltas.map((delta) => delta.entryId)).size).toBe(allDeltas.length);
}

function expectBalanceMatchesDeltas(
    harness: Harness,
    guestId: string,
    deltas: readonly LedgerDelta[] = harness.deltas,
): void {
    const net = deltas.filter((delta) => delta.guestId === guestId).reduce((sum, delta) => sum + delta.deltaCents, 0);
    expect(harness.balances.get(guestId)).toBe(STARTING_CENTS + net);
}

describe("multiplayer correctness scenario", () => {
    it("shows identical public and private views and events before reveal for either hole card", () => {
        const runA = playCorrectnessScenario(RUN_A_DRAWS);
        const runB = playCorrectnessScenario(RUN_B_DRAWS);

        expect(runA.harness.table.dealerCards[0].rank).toBe(Rank.Ten);
        expect(runB.harness.table.dealerCards[0].rank).toBe(Rank.Four);

        for (const step of ["afterDeal", "afterInsurance", "beforeDouble"] as const) {
            expect(comparableViews(runB[step])).toEqual(comparableViews(runA[step]));
        }
        expect(withoutServerNowMs(runB.preRevealEvents)).toEqual(withoutServerNowMs(runA.preRevealEvents));

        const cases = [
            { run: runA, suit: Suit.Spades, rank: Rank.Ten },
            { run: runB, suit: Suit.Spades, rank: Rank.Four },
        ];
        for (const { run, suit, rank } of cases) {
            const hiddenHole = { kind: "hidden", id: expect.any(String) };
            for (const step of ["afterDeal", "afterInsurance", "beforeDouble"] as const) {
                const captured = run[step];
                expect(captured.publicSnapshot.dealer.cards[0]).toEqual(hiddenHole);
                expect(captured.publicJson).not.toContain(JSON.stringify(suit));
                expect(captured.publicJson).not.toContain(JSON.stringify(rank));
            }
            const preRevealJson = JSON.stringify(run.preRevealEvents);
            expect(preRevealJson).not.toContain(JSON.stringify(suit));
            expect(preRevealJson).not.toContain(JSON.stringify(rank));
        }
    });

    it("settles Run A with a dealer natural at exactly 1000 and 980 chips", () => {
        const { harness } = playCorrectnessScenario(RUN_A_DRAWS);

        expect(harness.table.phase).toBe("Settlement");
        expect(harness.table.dealerCards.map((dealt) => dealt.rank)).toEqual([Rank.Ten, Rank.Ace]);
        expect(harness.hand("g1")).toMatchObject({ result: GameResult.Push, payoutCents: 2000 });
        expect(harness.hand("g2")).toMatchObject({ result: GameResult.DealerWins, payoutCents: 0 });
        expect(harness.deltas.filter((delta) => delta.kind === "insurance_payout")).toMatchObject([
            { guestId: "g2", deltaCents: 3000 },
        ]);

        expect(harness.balances.get("g1")).toBe(100_000);
        expect(harness.balances.get("g2")).toBe(98000);
        expectBalanceMatchesDeltas(harness, "g1");
        expectBalanceMatchesDeltas(harness, "g2");
        expectUniqueEntryIds(harness.deltas);
    });

    it("settles Run B against a dealer 20 consistently with every ledger delta", () => {
        const { harness } = playCorrectnessScenario(RUN_B_DRAWS);

        expect(harness.table.phase).toBe("Settlement");
        expect(harness.table.dealerCards.map((dealt) => dealt.rank)).toEqual([Rank.Four, Rank.Ace, Rank.Five]);
        expect(harness.hand("g1")).toMatchObject({ result: GameResult.PlayerBlackjack, payoutCents: 5000 });
        expect(harness.hand("g2")).toMatchObject({ result: GameResult.Push, payoutCents: 4000 });

        expect(harness.balances.get("g1")).toBe(103_000);
        expect(harness.balances.get("g2")).toBe(99000);
        expectBalanceMatchesDeltas(harness, "g1");
        expectBalanceMatchesDeltas(harness, "g2");
        expectUniqueEntryIds(harness.deltas);
    });

    it("auto-completes Run A when g2 disconnects right after doubling", () => {
        const { harness } = playCorrectnessScenario(RUN_A_DRAWS);
        expect(harness.table.phase).toBe("Settlement");

        harness.disconnect("g2");

        expect(harness.seat("g2").status).toBe("disconnected");
        expect(harness.hand("g1")).toMatchObject({ result: GameResult.Push, payoutCents: 2000 });
        expect(harness.hand("g2")).toMatchObject({ result: GameResult.DealerWins, isResolved: true });
        expect(harness.balances.get("g1")).toBe(100_000);
        expect(harness.balances.get("g2")).toBe(98000);

        harness.tick();
        expect(harness.table.phase).toBe("Betting");
        expect(harness.balances.get("g1")).toBe(100_000);
        expect(harness.balances.get("g2")).toBe(98000);
        expectUniqueEntryIds(harness.deltas);
    });

    it("lets g2 reconnect within grace after dropping during the deal and finish Run A exactly", () => {
        const harness = Harness.create(RUN_A_DRAWS);
        harness.join("g1");
        harness.join("g2");
        harness.bet("g1", BET_CHIPS);
        harness.bet("g2", BET_CHIPS);
        expect(harness.table.phase).toBe("Dealing");
        harness.disconnect("g2");

        harness.tick();

        expect(harness.table.phase).toBe("Insurance");
        expect(harness.seat("g2").insuranceDecision).toBe("pending");
        harness.reconnect("g2");
        harness.takeInsurance("g2");
        harness.double("g2");

        expect(harness.table.phase).toBe("Settlement");
        expect(harness.balances.get("g1")).toBe(100_000);
        expect(harness.balances.get("g2")).toBe(98000);
        expectBalanceMatchesDeltas(harness, "g1");
        expectBalanceMatchesDeltas(harness, "g2");
        expectUniqueEntryIds(harness.deltas);
    });

    it("stands g2's unresolved hand when g2 drops mid-turn and does not return", () => {
        const harness = dealToInsuranceWindow(RUN_B_DRAWS);
        harness.takeInsurance("g2");
        expect(harness.table.phase).toBe("PlayerTurns");
        expect(harness.table.actingSeatIndex).toBe(harness.seat("g2").seatIndex);

        harness.disconnect("g2");

        expect(harness.seat("g2").status).toBe("disconnected");
        expect(harness.table.phase).toBe("PlayerTurns");
        // The seat empties once the round settles, so keep hold of the hand.
        const hand = harness.hand("g2");
        expect(hand.isResolved).toBe(false);

        harness.tick();

        expect(harness.table.phase).toBe("Settlement");
        expect(hand.cards).toHaveLength(2);
        expect(harness.table.dealerCards.map((dealt) => dealt.rank)).toEqual([
            Rank.Four,
            Rank.Ace,
            Rank.Nine,
            Rank.Five,
        ]);
        expect(harness.hand("g1")).toMatchObject({ result: GameResult.PlayerBlackjack, payoutCents: 5000 });
        expect(hand).toMatchObject({ result: GameResult.DealerWins, payoutCents: 0 });
        expect(harness.balances.get("g1")).toBe(103_000);
        expect(harness.balances.get("g2")).toBe(97000);
        expectBalanceMatchesDeltas(harness, "g1");
        expectBalanceMatchesDeltas(harness, "g2");
        expectUniqueEntryIds(harness.deltas);
    });

    it("does not repeat credits when continuing from a post-settlement snapshot", () => {
        const { harness: settled } = playCorrectnessScenario(RUN_A_DRAWS);
        const restoredTable = deserializeTable(serializeTable(settled.table), () => 0);
        const restored = Harness.restored(restoredTable, settled);
        expect(restored.table.phase).toBe("Settlement");

        restored.tick();

        expect(restored.table.phase).toBe("Betting");
        expect(restored.deltas).toHaveLength(0);
        expect(restored.balances.get("g1")).toBe(100_000);
        expect(restored.balances.get("g2")).toBe(98000);

        restored.tick();
        expect(restored.deltas).toHaveLength(0);
        expect(restored.balances.get("g1")).toBe(100_000);
        expect(restored.balances.get("g2")).toBe(98000);
        expectUniqueEntryIds(settled.deltas, restored.deltas);
    });

    it("continues from a snapshot taken right after insurance to the same final balances", () => {
        const original = dealToInsuranceWindow(RUN_A_DRAWS);
        original.takeInsurance("g2");
        expect(original.table.phase).toBe("PlayerTurns");

        const restoredTable = deserializeTable(serializeTable(original.table), () => 0);
        const restored = Harness.restored(restoredTable, original);
        restored.double("g2");

        expect(restored.table.phase).toBe("Settlement");
        expect(restored.balances.get("g1")).toBe(100_000);
        expect(restored.balances.get("g2")).toBe(98000);
        expectBalanceMatchesDeltas(restored, "g1", [...original.deltas, ...restored.deltas]);
        expectBalanceMatchesDeltas(restored, "g2", [...original.deltas, ...restored.deltas]);
        expectUniqueEntryIds(original.deltas, restored.deltas);
    });
});
