/** One set of fakes. Each Babylon file the code imports gets the same function. */
function mockBabylon(): object {
    class Vector3 {
        constructor(
            public x = 0,
            public y = 0,
            public z = 0,
        ) {}
        public clone(): Vector3 {
            return new Vector3(this.x, this.y, this.z);
        }
        public copyFrom(other: Vector3): Vector3 {
            this.x = other.x;
            this.y = other.y;
            this.z = other.z;
            return this;
        }
        public set(x: number, y: number, z: number): Vector3 {
            this.x = x;
            this.y = y;
            this.z = z;
            return this;
        }
        public equalsWithEpsilon(other: Vector3, epsilon = 0.001): boolean {
            return (
                Math.abs(this.x - other.x) < epsilon &&
                Math.abs(this.y - other.y) < epsilon &&
                Math.abs(this.z - other.z) < epsilon
            );
        }
        public static One(): Vector3 {
            return new Vector3(1, 1, 1);
        }
        public static get UpReadOnly(): Vector3 {
            return new Vector3(0, 1, 0);
        }
    }
    class Quaternion {
        public clone(): Quaternion {
            return new Quaternion();
        }
        public multiply(): Quaternion {
            return new Quaternion();
        }
        public equalsWithEpsilon(): boolean {
            return true;
        }
        public static RotationAxis(): Quaternion {
            return new Quaternion();
        }
    }
    class Color3 {}
    return {
        Vector3,
        Quaternion,
        Color3,
        Material: { MATERIAL_ALPHABLEND: 2 },
        MeshBuilder: { CreateBox: () => ({ dispose: () => undefined }) },
        PointerEventTypes: { POINTERTAP: 1 },
        StandardMaterial: class {},
    };
}
jest.mock("@babylonjs/core/Events/pointerEvents", mockBabylon);
jest.mock("@babylonjs/core/Materials/material", mockBabylon);
jest.mock("@babylonjs/core/Materials/standardMaterial", mockBabylon);
jest.mock("@babylonjs/core/Maths/math.color", mockBabylon);
jest.mock("@babylonjs/core/Maths/math.vector", mockBabylon);
jest.mock("@babylonjs/core/Meshes/mesh", mockBabylon);
jest.mock("@babylonjs/core/Meshes/meshBuilder", mockBabylon);
jest.mock("../CardLayout", () => ({
    FACE_DOWN_FLAT_QUAT: { clone: () => ({}) },
    FACE_UP_FLAT_QUAT: { clone: () => ({}) },
    QUATERNION_EPSILON: 0.001,
}));
jest.mock("../CardAnimator", () => ({
    CardAnimator: jest.fn().mockImplementation(() => ({
        animateDeal: jest.fn(() => Promise.resolve()),
        animateFlip: jest.fn(() => Promise.resolve()),
        animateMeshToTransform: jest.fn(() => Promise.resolve()),
        clear: jest.fn(),
    })),
}));
jest.mock("../CardTextureCache", () => ({
    CardTextureCache: jest.fn().mockImplementation(() => ({
        getCardFaceMaterial: jest.fn(() => Promise.resolve({})),
        setQualityLevel: jest.fn(),
        disposeCaches: jest.fn(),
        dispose: jest.fn(),
    })),
}));
jest.mock("../CardMeshFactory", () => {
    function fakeVector() {
        return {
            x: 0,
            y: 0,
            z: 0,
            copyFrom(other: { x: number; y: number; z: number }) {
                this.x = other.x;
                this.y = other.y;
                this.z = other.z;
                return this;
            },
            set(x: number, y: number, z: number) {
                this.x = x;
                this.y = y;
                this.z = z;
                return this;
            },
            equalsWithEpsilon(other: { x: number; y: number; z: number }, epsilon = 0.001) {
                return (
                    Math.abs(this.x - other.x) < epsilon &&
                    Math.abs(this.y - other.y) < epsilon &&
                    Math.abs(this.z - other.z) < epsilon
                );
            },
        };
    }
    function fakeMesh() {
        return {
            position: fakeVector(),
            scaling: fakeVector(),
            rotationQuaternion: null,
            isDisposed: () => false,
        };
    }
    return {
        CardMeshFactory: jest.fn().mockImplementation(() => ({
            createCardMesh: jest.fn(() => fakeMesh()),
            createHiddenCardMesh: jest.fn(() => fakeMesh()),
            setCardFaceMaterial: jest.fn(),
            disposeCardMesh: jest.fn(),
            disposeSharedMaterials: jest.fn(),
            getOrCreateErrorMaterial: jest.fn(() => ({})),
        })),
    };
});

import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Rank, Suit } from "../../../game/Card";
import { LogLevel, Logger } from "../../../utils/Logger";
import { applyEventToSnapshot } from "../../../multiplayer/OnlineSnapshotReducer";
import { PublicTableSnapshot, TableEvent } from "../../../multiplayer/Protocol";
import { SerializedCard, ServerShoe } from "../../../multiplayer/ServerShoe";
import { advanceTimers, computeNextDeadlineMs, placeBet, seatGuest } from "../../../multiplayer/TableEngine";
import { TurnRequest, playerDouble, playerHit, playerSplit, playerStand } from "../../../multiplayer/TableRoundFlow";
import { TableMutationResult, TableRecord, createEmptyTableRecord } from "../../../multiplayer/TableTypes";
import { buildPublicSnapshot } from "../../../multiplayer/TableViewBuilder";
import { CardAnimator } from "../CardAnimator";
import { MultiSeatCardVisualizer } from "../MultiSeatCardVisualizer";
import {
    DEALER_DRAW_PACING_MS,
    DEALER_FLIP_PACING_MS,
    MAX_DEALER_PACING_SPAN_MS,
    MIN_SETTLEMENT_REMAINING_MS,
    OnlineEventPacer,
    PLAYER_CARD_LEAD_IN_MS,
    maxPendingDealQueueMs,
    shouldSnapOnTableEvent,
} from "../OnlineEventPacer";

const T0 = 1_000_000;
const GUEST = "g1";
const FILLER_CARDS = 120;
const SUITS: Record<string, Suit> = { h: Suit.Hearts, d: Suit.Diamonds, c: Suit.Clubs, s: Suit.Spades };

function card(code: string): SerializedCard {
    return { suit: SUITS[code.slice(-1)], rank: code.slice(0, -1) as Rank };
}

/** Deals the given cards first, then plain twos. Order: hole, player, upcard, player, then draws. */
function fixedShoe(codes: readonly string[]): ServerShoe {
    const filler = Array.from({ length: FILLER_CARDS }, () => card("2c"));
    return ServerShoe.fromFixedDraws([...codes.map(card), ...filler]);
}

function unwrap(result: TableMutationResult): Extract<TableMutationResult, { ok: true }> {
    if (!result.ok) {
        throw new Error(`Unexpected ${result.code}: ${result.message}`);
    }
    return result;
}

/** One guest at a real table, brought to its first turn, whose actions yield the server's real event bursts. */
class Round {
    public readonly table: TableRecord;
    public nowMs = T0;

    public constructor(draws: readonly string[]) {
        this.table = createEmptyTableRecord("t1", fixedShoe(draws), {});
        unwrap(seatGuest(this.table, GUEST, "conn-1", this.nowMs));
        const seat = this.table.seats.find((candidate) => candidate.guestId === GUEST);
        if (seat === undefined) {
            throw new Error("guest was not seated");
        }
        unwrap(
            placeBet(
                this.table,
                {
                    guestId: GUEST,
                    seatId: seat.seatId as string,
                    roundId: this.table.roundId as string,
                    decisionId: seat.betDecisionId as string,
                    betChips: 10,
                },
                2_000,
                this.nowMs,
            ),
        );
        for (let step = 0; step < 6 && this.table.phase !== "PlayerTurns"; step++) {
            this.tick();
        }
        expect(this.table.phase).toBe("PlayerTurns");
    }

    public get seatIndex(): number {
        return this.table.seats.findIndex((candidate) => candidate.guestId === GUEST);
    }

    public snapshot(): PublicTableSnapshot {
        return buildPublicSnapshot(this.table, this.nowMs);
    }

    public hit(): TableEvent[] {
        return unwrap(playerHit(this.table, this.turn(), this.nowMs)).events;
    }

    public stand(): TableEvent[] {
        return unwrap(playerStand(this.table, this.turn(), this.nowMs)).events;
    }

    public double(): TableEvent[] {
        return unwrap(playerDouble(this.table, this.turn(), 2_000, this.nowMs)).events;
    }

    public split(): TableEvent[] {
        return unwrap(playerSplit(this.table, this.turn(), 2_000, this.nowMs)).events;
    }

    private tick(): void {
        const next = computeNextDeadlineMs(this.table);
        if (next === null) {
            throw new Error("No deadline pending");
        }
        this.nowMs = Math.max(this.nowMs, next);
        unwrap(advanceTimers(this.table, this.nowMs));
    }

    private turn(): TurnRequest {
        const seat = this.table.seats.find((candidate) => candidate.guestId === GUEST);
        if (seat === undefined) {
            throw new Error("guest is not seated");
        }
        return {
            guestId: GUEST,
            seatId: seat.seatId as string,
            roundId: this.table.roundId as string,
            handId: this.table.actingHandId as string,
        };
    }
}

// Player 17 against a dealer 16 that draws one card to 18.
const STAND_WITH_DRAW = ["10h", "10c", "6d", "7s"];
// Player 17 against a dealer 18 that does not draw.
const STAND_NO_DRAW = ["10h", "10c", "8d", "7s"];
const HIT_NO_BUST = ["10h", "2c", "6d", "3c", "4s"];
const DOUBLE_TO_21 = ["10h", "5c", "6d", "6c", "10s"];
const SPLIT_EIGHTS = ["10h", "8c", "6d", "8d", "3h"];
const SPLIT_ACES = ["10h", "Ac", "6d", "Ad", "5h"];

interface Delivery {
    readonly atMs: number;
    readonly event: TableEvent;
    readonly snap: boolean;
}

function deliveryOf(deliveries: readonly Delivery[], type: string, phase?: string): Delivery {
    const found = deliveries.find(
        (delivery) =>
            delivery.event.type === type &&
            (phase === undefined || (delivery.event.type === "phase_changed" && delivery.event.phase === phase)),
    );
    if (found === undefined) {
        throw new Error(`No ${type} ${phase ?? ""} delivered`);
    }
    return found;
}

function dealerDraws(events: readonly TableEvent[]): TableEvent[] {
    return events.filter((event) => event.type === "card_dealt" && event.seatIndex === null);
}

function phaseEvent(base: TableEvent, phase: "Betting" | "Idle" | "Empty"): TableEvent {
    return {
        seq: base.seq + 1000,
        tableId: base.tableId,
        serverNowMs: base.serverNowMs,
        type: "phase_changed",
        phase,
        roundId: "r-next",
        roundNumber: 2,
        phaseDeadlineMs: null,
        actingSeatIndex: null,
        actingHandId: null,
    };
}

interface PacerRun {
    readonly pacer: OnlineEventPacer;
    readonly deliveries: Delivery[];
}

function startPacer(options: { isHidden?: () => boolean; getServerNowMs?: () => number } = {}): PacerRun {
    const start = Date.now();
    const deliveries: Delivery[] = [];
    const pacer = new OnlineEventPacer({
        onDeliver: (event, snap) => deliveries.push({ atMs: Date.now() - start, event, snap }),
        ...options,
    });
    return { pacer, deliveries };
}

function play(pacer: OnlineEventPacer, events: readonly TableEvent[]): void {
    for (const event of events) {
        pacer.enqueue(event);
    }
}

beforeAll(() => {
    Logger.setLevel(LogLevel.Error);
});

beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(T0);
});

afterEach(() => {
    jest.useRealTimers();
    delete (globalThis as { document?: unknown }).document;
});

describe("OnlineEventPacer dealer pacing", () => {
    it("spaces the hole-card flip, each dealer draw and the settlement after a stand", () => {
        const round = new Round(STAND_WITH_DRAW);
        const events = round.stand();
        expect(dealerDraws(events)).toHaveLength(1);
        const { pacer, deliveries } = startPacer();

        play(pacer, events);
        jest.advanceTimersByTime(10_000);

        expect(deliveries.map((delivery) => delivery.event)).toEqual(events);
        expect(deliveries.every((delivery) => !delivery.snap)).toBe(true);
        expect(deliveryOf(deliveries, "phase_changed", "DealerTurn").atMs).toBe(0);
        expect(deliveryOf(deliveries, "dealer_hole_revealed").atMs).toBe(0);
        expect(deliveries.find((delivery) => delivery.event.type === "card_dealt")?.atMs).toBe(DEALER_FLIP_PACING_MS);
        expect(deliveryOf(deliveries, "round_settled").atMs).toBe(DEALER_FLIP_PACING_MS + DEALER_DRAW_PACING_MS);
        expect(deliveryOf(deliveries, "phase_changed", "Settlement").atMs).toBe(
            DEALER_FLIP_PACING_MS + DEALER_DRAW_PACING_MS,
        );
    });

    it("shows the dealer turn on the HUD until the last dealer step has played", () => {
        const round = new Round(STAND_WITH_DRAW);
        let view = round.snapshot();
        const events = round.stand();
        const phases: Array<{ atMs: number; phase: string; dealerCards: number }> = [];
        const start = Date.now();
        const pacer = new OnlineEventPacer({
            onDeliver: (event) => {
                view = applyEventToSnapshot(view, event);
                phases.push({ atMs: Date.now() - start, phase: view.phase, dealerCards: view.dealer.cards.length });
            },
        });

        play(pacer, events);
        jest.advanceTimersByTime(10_000);

        const settlementAt = DEALER_FLIP_PACING_MS + DEALER_DRAW_PACING_MS;
        expect(
            phases
                .slice(1)
                .filter((entry) => entry.atMs < settlementAt)
                .every((entry) => entry.phase === "DealerTurn"),
        ).toBe(true);
        expect(phases.find((entry) => entry.atMs === 0 && entry.dealerCards === 2)).toBeDefined();
        expect(phases.find((entry) => entry.dealerCards === 3)?.atMs).toBe(DEALER_FLIP_PACING_MS);
        expect(phases[phases.length - 1]).toEqual({ atMs: settlementAt, phase: "Settlement", dealerCards: 3 });
        expect(view.phase).toBe("Settlement");
    });

    it("keeps the dealer turn up for one flip when the dealer does not draw", () => {
        const round = new Round(STAND_NO_DRAW);
        const events = round.stand();
        expect(dealerDraws(events)).toHaveLength(0);
        const { pacer, deliveries } = startPacer();

        play(pacer, events);
        jest.advanceTimersByTime(10_000);

        expect(deliveryOf(deliveries, "dealer_hole_revealed").atMs).toBe(0);
        expect(deliveryOf(deliveries, "round_settled").atMs).toBe(DEALER_FLIP_PACING_MS);
        expect(deliveryOf(deliveries, "phase_changed", "Settlement").atMs).toBe(DEALER_FLIP_PACING_MS);
    });

    it("lets a doubled card land before the hole card turns", () => {
        const round = new Round(DOUBLE_TO_21);
        const events = round.double();
        expect(dealerDraws(events)).toHaveLength(1);
        const { pacer, deliveries } = startPacer();

        play(pacer, events);
        jest.advanceTimersByTime(10_000);

        const playerCard = deliveries.find((delivery) => delivery.event.type === "card_dealt");
        expect(playerCard?.atMs).toBe(0);
        expect(deliveryOf(deliveries, "dealer_hole_revealed").atMs).toBe(PLAYER_CARD_LEAD_IN_MS);
        const draw = deliveries.filter((delivery) => delivery.event.type === "card_dealt")[1];
        expect(draw.atMs).toBe(PLAYER_CARD_LEAD_IN_MS + DEALER_FLIP_PACING_MS);
        expect(deliveryOf(deliveries, "phase_changed", "Settlement").atMs).toBe(
            PLAYER_CARD_LEAD_IN_MS + DEALER_FLIP_PACING_MS + DEALER_DRAW_PACING_MS,
        );
    });

    it("snaps the next round's reset after a settled round", () => {
        const round = new Round(STAND_NO_DRAW);
        const events = round.stand();
        const { pacer, deliveries } = startPacer();
        play(pacer, events);
        jest.advanceTimersByTime(10_000);

        const after = deliveries.length;
        pacer.enqueue(phaseEvent(events[0], "Betting"));

        expect(deliveries).toHaveLength(after + 1);
        expect(deliveries[after].snap).toBe(true);
        expect(pacer.getPendingCount()).toBe(0);
    });
});

describe("OnlineEventPacer snapping", () => {
    it("flushes queued events as snaps, in order, when a new round starts", () => {
        const round = new Round(STAND_WITH_DRAW);
        const events = round.stand();
        const { pacer, deliveries } = startPacer();
        play(pacer, events);
        jest.advanceTimersByTime(200);
        const delivered = deliveries.length;
        expect(pacer.getPendingCount()).toBeGreaterThan(0);

        const reset = phaseEvent(events[0], "Betting");
        pacer.enqueue(reset);

        const flushed = deliveries.slice(delivered);
        expect(flushed.map((delivery) => delivery.event)).toEqual([...events.slice(delivered), reset]);
        expect(flushed.every((delivery) => delivery.snap)).toBe(true);
        expect(pacer.getPendingCount()).toBe(0);
        jest.advanceTimersByTime(10_000);
        expect(deliveries).toHaveLength(delivered + flushed.length);
    });

    it.each(["Idle", "Empty"] as const)("snaps on a %s phase", (phase) => {
        const round = new Round(STAND_NO_DRAW);
        const events = round.stand();
        const { pacer, deliveries } = startPacer();

        pacer.enqueue(phaseEvent(events[0], phase));

        expect(deliveries).toHaveLength(1);
        expect(deliveries[0].snap).toBe(true);
    });

    it("snaps every event while the tab is hidden", () => {
        const round = new Round(STAND_WITH_DRAW);
        const events = round.stand();
        const { pacer, deliveries } = startPacer({ isHidden: () => true });

        play(pacer, events);

        expect(deliveries.map((delivery) => delivery.event)).toEqual(events);
        expect(deliveries.every((delivery) => delivery.snap && delivery.atMs === 0)).toBe(true);
        expect(pacer.getPendingCount()).toBe(0);
    });

    it("flushAndSnap hands over the queue immediately", () => {
        const round = new Round(STAND_WITH_DRAW);
        const events = round.stand();
        const { pacer, deliveries } = startPacer();
        play(pacer, events);
        const delivered = deliveries.length;

        pacer.flushAndSnap();

        expect(deliveries.slice(delivered).every((delivery) => delivery.snap)).toBe(true);
        expect(deliveries.map((delivery) => delivery.event)).toEqual(events);
        expect(pacer.getPendingCount()).toBe(0);
    });

    it("drops queued events on reset, as when a snapshot replaces the view", () => {
        const round = new Round(STAND_WITH_DRAW);
        const events = round.stand();
        const { pacer, deliveries } = startPacer();
        play(pacer, events);
        const delivered = deliveries.length;

        pacer.reset();
        jest.advanceTimersByTime(10_000);

        expect(deliveries).toHaveLength(delivered);
        expect(pacer.getPendingCount()).toBe(0);
    });

    it("flushTo gives the queue to a plain consumer in order", () => {
        const round = new Round(STAND_WITH_DRAW);
        const events = round.stand();
        const { pacer, deliveries } = startPacer();
        play(pacer, events);
        const delivered = deliveries.length;
        const received: TableEvent[] = [];

        pacer.flushTo((event) => received.push(event));

        expect(received).toEqual(events.slice(delivered));
        jest.advanceTimersByTime(10_000);
        expect(deliveries).toHaveLength(delivered);
    });

    it("snaps when the settlement would leave too little time to read the result", () => {
        const round = new Round(STAND_WITH_DRAW);
        const events = round.stand();
        const settlement = deliveryOfEvent(events, "Settlement");
        const nowServerMs = (settlement.phaseDeadlineMs as number) - (MIN_SETTLEMENT_REMAINING_MS - 1);
        const { pacer, deliveries } = startPacer({ getServerNowMs: () => nowServerMs });

        play(pacer, events);

        expect(deliveries.map((delivery) => delivery.event)).toEqual(events);
        expect(deliveries.some((delivery) => delivery.snap)).toBe(true);
        expect(deliveries.every((delivery) => delivery.atMs === 0)).toBe(true);
        expect(pacer.getPendingCount()).toBe(0);
    });

    it("snaps instead of queueing a dealer sequence longer than the pacing span", () => {
        const round = new Round(STAND_WITH_DRAW);
        const events = round.stand();
        const draw = dealerDraws(events)[0];
        const extraDraws = Array.from({ length: 8 }, (_, index) => ({ ...draw, seq: draw.seq + index + 1 }));
        const { pacer, deliveries } = startPacer();

        play(pacer, [...events.slice(0, 3), ...extraDraws]);
        jest.advanceTimersByTime(MAX_DEALER_PACING_SPAN_MS * 2);

        expect(deliveries).toHaveLength(3 + extraDraws.length);
        expect(deliveries.some((delivery) => delivery.snap)).toBe(true);
        expect(deliveries.every((delivery) => delivery.atMs === 0)).toBe(true);
    });
});

function deliveryOfEvent(events: readonly TableEvent[], phase: string): Extract<TableEvent, { type: "phase_changed" }> {
    const found = events.find(
        (event): event is Extract<TableEvent, { type: "phase_changed" }> =>
            event.type === "phase_changed" && event.phase === phase,
    );
    if (found === undefined) {
        throw new Error(`No ${phase} phase event`);
    }
    return found;
}

describe("pure pacing decisions", () => {
    it("snaps only on a hidden tab, a new round, or a reset change", () => {
        const round = new Round(STAND_NO_DRAW);
        const events = round.stand();
        const phase = (name: string) => deliveryOfEvent(events, name);

        for (const name of ["DealerTurn", "Settlement"]) {
            expect(shouldSnapOnTableEvent(phase(name), [], false)).toBe(false);
        }
        expect(shouldSnapOnTableEvent(phaseEvent(events[0], "Betting"), [], false)).toBe(true);
        expect(shouldSnapOnTableEvent(events[0], [], true)).toBe(true);
        expect(shouldSnapOnTableEvent(events[0], [{ kind: "reset" }], false)).toBe(true);
    });

    it("keeps one backlog budget for every seat count", () => {
        expect(maxPendingDealQueueMs(7)).toBeGreaterThan(maxPendingDealQueueMs(6));
    });
});

interface AnimatorMock {
    animateDeal: jest.Mock;
    animateFlip: jest.Mock;
}

function createVisualizer(round: Round): {
    visualizer: MultiSeatCardVisualizer;
    animator: AnimatorMock;
    pacer: OnlineEventPacer;
} {
    const scene = {
        onPointerObservable: { add: () => null, remove: () => undefined },
        stopAnimation: () => undefined,
        getAllAnimatablesByTarget: () => [],
    };
    const table = { getScene: () => scene } as unknown as TransformNode;
    const visualizer = new MultiSeatCardVisualizer(table, new Vector3(4, 0, -2));
    const results = (CardAnimator as unknown as jest.Mock).mock.results;
    const animator = results[results.length - 1].value as AnimatorMock;
    visualizer.applySnapshot(round.snapshot(), round.seatIndex);
    const pacer = new OnlineEventPacer({ onDeliver: (event, snap) => visualizer.applyEvent(event, snap) });
    return { visualizer, animator, pacer };
}

describe("MultiSeatCardVisualizer driven by the pacer", () => {
    it.each([
        ["a hit", HIT_NO_BUST, (round: Round) => round.hit(), 1],
        ["a double", DOUBLE_TO_21, (round: Round) => round.double(), 2],
        ["a split", SPLIT_EIGHTS, (round: Round) => round.split(), 1],
    ])("deals %s card instead of cancelling it on the following phase change", (_name, draws, act, minDeals) => {
        const round = new Round(draws);
        const { visualizer, animator, pacer } = createVisualizer(round);
        const events = act(round);

        play(pacer, events);
        jest.advanceTimersByTime(10_000);

        expect(animator.animateDeal.mock.calls.length).toBeGreaterThanOrEqual(minDeals);
        expect(visualizer.getPendingDealCount()).toBe(0);
        visualizer.dispose();
    });

    it("keeps a queued deal when the private seat arrives after the public snapshot", () => {
        const round = new Round(HIT_NO_BUST);
        const { visualizer, animator } = createVisualizer(round);
        visualizer.applySnapshot(round.snapshot(), null);
        visualizer.applyEvent(round.hit()[0]);
        expect(visualizer.getPendingDealCount()).toBe(1);
        visualizer.setViewer(round.seatIndex);
        jest.advanceTimersByTime(10_000);
        expect(animator.animateDeal).toHaveBeenCalledTimes(1);
        visualizer.dispose();
    });

    it("deals every card of a split of Aces, including the dealer's draw", () => {
        const round = new Round(SPLIT_ACES);
        const { visualizer, animator, pacer } = createVisualizer(round);
        const events = round.split();
        const dealt = events.filter((event) => event.type === "card_dealt").length;

        play(pacer, events);
        jest.advanceTimersByTime(10_000);

        expect(dealt).toBeGreaterThanOrEqual(3);
        expect(animator.animateDeal).toHaveBeenCalledTimes(dealt);
        visualizer.dispose();
    });

    it("turns the hole card and plays the dealer draw before the settlement", () => {
        const round = new Round(STAND_WITH_DRAW);
        const { visualizer, animator, pacer } = createVisualizer(round);
        const events = round.stand();

        play(pacer, events);
        expect(animator.animateFlip).toHaveBeenCalledTimes(1);
        jest.advanceTimersByTime(10_000);

        expect(animator.animateFlip).toHaveBeenCalledTimes(1);
        expect(animator.animateDeal).toHaveBeenCalledTimes(1);
        visualizer.dispose();
    });

    it.each(["Betting", "Idle", "Empty"] as const)("cancels pending deals on a %s phase", (phase) => {
        const round = new Round(HIT_NO_BUST);
        const { visualizer, animator, pacer } = createVisualizer(round);
        const events = round.hit();
        visualizer.applyEvent(events[0]);
        expect(visualizer.getPendingDealCount()).toBe(1);

        pacer.enqueue(phaseEvent(events[0], phase));
        jest.advanceTimersByTime(10_000);

        expect(visualizer.getPendingDealCount()).toBe(0);
        expect(animator.animateDeal).not.toHaveBeenCalled();
        visualizer.dispose();
    });

    it("snaps instead of animating while the tab is hidden", () => {
        (globalThis as { document?: unknown }).document = {
            visibilityState: "hidden",
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
        };
        const round = new Round(HIT_NO_BUST);
        const { visualizer, animator } = createVisualizer(round);
        const events = round.hit();

        for (const event of events) {
            visualizer.applyEvent(event);
        }
        jest.advanceTimersByTime(10_000);

        expect(animator.animateDeal).not.toHaveBeenCalled();
        expect(visualizer.getPendingDealCount()).toBe(0);
        visualizer.dispose();
    });
});
