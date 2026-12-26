import { Rank, Suit } from "../../game/Card";
import { GameResult } from "../../game/GameState";
import { DEFAULT_RULES_CONFIG } from "../../game/rules/RulesConfig";
import { TableEvent } from "../Protocol";
import { SerializedCard, ServerShoe } from "../ServerShoe";
import { advanceTimers, computeNextDeadlineMs, findSeatByGuest, placeBet, seatGuest } from "../TableEngine";
import {
    TurnRequest,
    declineInsurance,
    playerDouble,
    playerHit,
    playerSplit,
    playerStand,
    takeInsurance,
} from "../TableRoundFlow";
import {
    SERIALIZED_TABLE_VERSION,
    deserializeTable,
    prepareRestoredTableForReconnect,
    serializeTable,
} from "../TableSerializer";
import {
    InternalHand,
    InternalSeat,
    LedgerDelta,
    TableConfig,
    TableMutationResult,
    TableRecord,
    createEmptyTableRecord,
} from "../TableTypes";

const T0 = 1_000_000;
const STARTING_CENTS = 100_000;
const FILLER_CARDS = 120;
const SUITS: Record<string, Suit> = { h: Suit.Hearts, d: Suit.Diamonds, c: Suit.Clubs, s: Suit.Spades };

function card(code: string): SerializedCard {
    const suit = SUITS[code.slice(-1)];
    return { suit, rank: code.slice(0, -1) as Rank };
}

/** A shoe that deals the given cards first and then plain twos, so capacity checks never reshuffle it. */
function fixedShoe(codes: readonly string[]): ServerShoe {
    const filler = Array.from({ length: FILLER_CARDS }, () => card("2c"));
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

    public hit(guestId: string, handIndex = 0): Ok {
        return this.run(playerHit(this.table, this.turn(guestId, handIndex), this.nowMs));
    }

    public stand(guestId: string, handIndex = 0): Ok {
        return this.run(playerStand(this.table, this.turn(guestId, handIndex), this.nowMs));
    }

    public double(guestId: string, handIndex = 0): Ok {
        const balance = this.balances.get(guestId) as number;
        return this.run(playerDouble(this.table, this.turn(guestId, handIndex), balance, this.nowMs));
    }

    public split(guestId: string, handIndex = 0): Ok {
        const balance = this.balances.get(guestId) as number;
        return this.run(playerSplit(this.table, this.turn(guestId, handIndex), balance, this.nowMs));
    }

    public takeInsurance(guestId: string): Ok {
        const balance = this.balances.get(guestId) as number;
        return this.run(takeInsurance(this.table, this.turn(guestId), balance, this.nowMs));
    }

    public declineInsurance(guestId: string): Ok {
        return this.run(declineInsurance(this.table, this.turn(guestId), this.nowMs));
    }

    /** Joins every guest, bets 10 chips each and runs the deal interval. */
    public startRound(guests: readonly string[], betChips = 10): void {
        guests.forEach((guest) => this.join(guest));
        guests.forEach((guest) => this.bet(guest, betChips));
        this.tick();
    }
}

function tableSnapshot(table: TableRecord): unknown {
    return { ...table, shoe: table.shoe.serialize() };
}

function expectRoundTrip(table: TableRecord): TableRecord {
    const json = serializeTable(table);
    const envelope = JSON.parse(json) as { version: number; table: unknown };
    expect(envelope.version).toBe(SERIALIZED_TABLE_VERSION);
    const restored = deserializeTable(json, () => 0);
    expect(restored.shoe).toBeInstanceOf(ServerShoe);
    expect(tableSnapshot(restored)).toEqual(tableSnapshot(table));
    return restored;
}

function cardDealtEvents(events: readonly TableEvent[]): TableEvent[] {
    return events.filter((event) => event.type === "card_dealt");
}

const ACE_UP = ["10s", "9h", "8h", "As", "7c", "8c"];

describe("round-trip", () => {
    it("round-trips mid-Betting including custom rules and betting state", () => {
        const h = Harness.create([], { rules: { ...DEFAULT_RULES_CONFIG, ALLOW_DOUBLE_AFTER_SPLIT: false } });
        h.join("a");
        h.join("b");
        h.bet("a", 15);
        expect(h.table.phase).toBe("Betting");

        const restored = expectRoundTrip(h.table);

        expect(restored.config.rules.ALLOW_DOUBLE_AFTER_SPLIT).toBe(false);
        expect(restored.seats[0].lastBetChips).toBe(15);
        expect(restored.seats[0].betDecisionId).not.toBeNull();
    });

    it("round-trips mid-Insurance and continues with identical cards, events and ledger deltas", () => {
        const original = Harness.create(ACE_UP);
        original.startRound(["a", "b"]);
        original.takeInsurance("a");
        expect(original.table.phase).toBe("Insurance");
        expect(original.seat("a").insuranceDecision).toBe("taken");
        expect(original.seat("b").insuranceDecision).toBe("pending");

        const restoredTable = expectRoundTrip(original.table);
        const copy = Harness.restored(restoredTable, original);
        const eventStart = original.events.length;
        const deltaStart = original.deltas.length;

        for (const h of [original, copy]) h.declineInsurance("b");
        for (const h of [original, copy]) h.hit("a");
        for (const h of [original, copy]) h.stand("a");
        for (const h of [original, copy]) h.hit("b");
        for (const h of [original, copy]) h.stand("b");

        expect(copy.table.phase).toBe("Settlement");
        expect(cardDealtEvents(copy.events)).toEqual(cardDealtEvents(original.events.slice(eventStart)));
        expect(cardDealtEvents(copy.events).length).toBeGreaterThan(0);
        expect(copy.events).toEqual(original.events.slice(eventStart));
        expect(copy.deltas).toEqual(original.deltas.slice(deltaStart));
        expect(copy.balances).toEqual(original.balances);
        expect(tableSnapshot(copy.table)).toEqual(tableSnapshot(original.table));
    });

    it("round-trips mid-PlayerTurns with a split hand and continues with identical draws and events", () => {
        const original = Harness.create(["10s", "8h", "6d", "8c", "3d"]);
        original.startRound(["a"]);
        original.split("a");
        expect(original.table.phase).toBe("PlayerTurns");
        expect(original.seat("a").hands).toHaveLength(2);
        expect(original.hand("a", 1).cards).toHaveLength(1);

        const restoredTable = expectRoundTrip(original.table);
        expect(restoredTable.seats[0].hands).toHaveLength(2);
        expect(restoredTable.seats[0].hands[1].cards).toHaveLength(1);
        expect(restoredTable.actingHandId).toBe(original.hand("a", 0).handId);
        const copy = Harness.restored(restoredTable, original);
        const eventStart = original.events.length;
        const deltaStart = original.deltas.length;

        for (const h of [original, copy]) h.hit("a", 0);
        for (const h of [original, copy]) h.stand("a", 0);
        for (const h of [original, copy]) h.hit("a", 1);
        for (const h of [original, copy]) h.stand("a", 1);

        expect(copy.table.phase).toBe("Settlement");
        expect(cardDealtEvents(copy.events)).toEqual(cardDealtEvents(original.events.slice(eventStart)));
        expect(cardDealtEvents(copy.events).length).toBeGreaterThan(0);
        expect(copy.events).toEqual(original.events.slice(eventStart));
        expect(copy.deltas).toEqual(original.deltas.slice(deltaStart));
        expect(copy.balances).toEqual(original.balances);
        expect(tableSnapshot(copy.table)).toEqual(tableSnapshot(original.table));
    });

    it("round-trips in Settlement with resolved hands and payouts", () => {
        const h = Harness.create(["9s", "5h", "7d", "6c", "10c"]);
        h.startRound(["a"]);
        h.hit("a");
        expect(h.table.phase).toBe("Settlement");
        expect(h.hand("a")).toMatchObject({ result: GameResult.PlayerWins, payoutCents: 2000 });

        const restored = expectRoundTrip(h.table);

        expect(restored.phase).toBe("Settlement");
        expect(restored.seats[0].hands[0]).toMatchObject({ result: GameResult.PlayerWins, payoutCents: 2000 });
        expect(restored.dealerCards.every((c) => c.faceUp)).toBe(true);
    });

    it("preserves the face-down hole card id, suit and rank", () => {
        const h = Harness.create(["10s", "9h", "6d", "8c"]);
        h.startRound(["a"]);
        expect(h.table.phase).toBe("PlayerTurns");
        expect(h.table.dealerHoleCardId).toBe("c-1");
        expect(h.table.dealerCards[0]).toEqual({ id: "c-1", suit: Suit.Spades, rank: Rank.Ten, faceUp: false });

        const restored = expectRoundTrip(h.table);

        expect(restored.dealerHoleCardId).toBe("c-1");
        expect(restored.dealerCards[0]).toEqual({ id: "c-1", suit: Suit.Spades, rank: Rank.Ten, faceUp: false });
    });
});

type MutableEnvelope = {
    version: number;
    table: Record<string, unknown>;
};

function mutatedEnvelope(table: TableRecord): MutableEnvelope {
    return JSON.parse(serializeTable(table)) as MutableEnvelope;
}

function tableMidTurn(): TableRecord {
    const h = Harness.create(["10s", "9h", "6d", "8c"]);
    h.startRound(["a"]);
    return h.table;
}

/** Rewrites a snapshot the way version 1 stored it: `*HalfChips` fields at 50 cents each. */
function asHalfChipSnapshot(table: TableRecord): string {
    const envelope = JSON.parse(serializeTable(table), (_key, value: unknown) => {
        if (typeof value !== "object" || value === null || Array.isArray(value)) {
            return value;
        }
        return Object.fromEntries(
            Object.entries(value).map(([key, field]) =>
                key.endsWith("Cents")
                    ? [key.replace(/Cents$/, "HalfChips"), typeof field === "number" ? field / 50 : field]
                    : [key, field],
            ),
        );
    }) as MutableEnvelope;
    envelope.version = 1;
    return JSON.stringify(envelope);
}

it("restores a table saved before seats recorded their extra time", () => {
    const table = tableMidTurn();
    const envelope = mutatedEnvelope(table);
    for (const seat of envelope.table.seats as Array<Record<string, unknown>>) {
        delete seat.turnGraceRoundId;
    }
    expect(tableSnapshot(deserializeTable(JSON.stringify(envelope), () => 0))).toEqual(tableSnapshot(table));
});

describe("where a table stands on the casino floor", () => {
    const save = (change: (table: Record<string, unknown>) => void): string => {
        const place = { room: 2, stationId: "blackjack-1" };
        const table = createEmptyTableRecord("table-1", ServerShoe.fromFixedDraws([]), {}, place);
        const envelope = JSON.parse(serializeTable(table)) as { table: Record<string, unknown> };
        change(envelope.table);
        return JSON.stringify(envelope);
    };
    const restore = (json: string) => deserializeTable(json, () => 0);

    it("survives a restart", () => {
        expect(restore(save(() => undefined)).place).toEqual({ room: 2, stationId: "blackjack-1" });
    });

    it("is unknown for a table saved before the shared floor", () => {
        expect(restore(save((table) => delete table.place)).place).toBeNull();
    });

    it.each([{ room: 0, stationId: "blackjack-1" }, { room: 1 }, "blackjack-1"])("rejects %j", (place) => {
        expect(() => restore(save((table) => (table.place = place)))).toThrow("table.place");
    });
});

describe("snapshots saved in half-chips", () => {
    it("restores a round in progress with every wager and payout intact", () => {
        const h = Harness.create(["10s", "9h", "6d", "Ah", "8c", "7d"]);
        h.startRound(["a", "b"]);
        const seat = h.seat("a");
        seat.insuranceCents = 550;
        seat.insurancePayoutCents = 1650;
        seat.hands[0].payoutCents = 3750;
        const json = asHalfChipSnapshot(h.table);
        expect(json).toContain('"insuranceHalfChips":11');
        expect(json).toContain('"startingBalanceHalfChips":2000');
        expect(json).not.toContain("Cents");

        const restored = deserializeTable(json, () => 0);

        expect(tableSnapshot(restored)).toEqual(tableSnapshot(h.table));
        expect(restored.seats[0].hands[0].payoutCents).toBe(3750);
    });

    it("saves the restored table in the current version", () => {
        const restored = deserializeTable(asHalfChipSnapshot(tableMidTurn()), () => 0);
        expect(mutatedEnvelope(restored).version).toBe(SERIALIZED_TABLE_VERSION);
    });

    it.each([
        ["a string", "10"],
        ["a fraction", 0.505],
        ["a negative number", -1],
        ["null", null],
    ])("still rejects %s where an amount belongs", (_what, amount) => {
        const envelope = JSON.parse(asHalfChipSnapshot(tableMidTurn())) as MutableEnvelope;
        (envelope.table.seats as Array<Record<string, unknown>>)[0].insuranceHalfChips = amount;
        expect(() => deserializeTable(JSON.stringify(envelope), () => 0)).toThrow(/seats\[0\]\.insuranceCents/);
    });
});

describe("validation", () => {
    it("rejects an unknown schema version", () => {
        const envelope = mutatedEnvelope(tableMidTurn());
        envelope.version = SERIALIZED_TABLE_VERSION + 1;
        expect(() => deserializeTable(JSON.stringify(envelope), () => 0)).toThrow(
            /Unsupported table snapshot version 3/,
        );
    });

    it("rejects invalid JSON", () => {
        expect(() => deserializeTable("{not valid json", () => 0)).toThrow(/Invalid table snapshot JSON/);
    });

    it("rejects a card with a bad suit or rank", () => {
        const badSuit = mutatedEnvelope(tableMidTurn());
        const dealerCards = badSuit.table.dealerCards as Array<Record<string, unknown>>;
        dealerCards[0].suit = "Stars";
        expect(() => deserializeTable(JSON.stringify(badSuit), () => 0)).toThrow(/dealerCards\[0\]\.suit/);

        const badRank = mutatedEnvelope(tableMidTurn());
        const seats = badRank.table.seats as Array<{ hands: Array<{ cards: Array<Record<string, unknown>> }> }>;
        seats[0].hands[0].cards[0].rank = "1";
        expect(() => deserializeTable(JSON.stringify(badRank), () => 0)).toThrow(/rank/);
    });

    it("rejects a missing seats array", () => {
        const envelope = mutatedEnvelope(tableMidTurn());
        delete envelope.table.seats;
        expect(() => deserializeTable(JSON.stringify(envelope), () => 0)).toThrow(/table\.seats/);
    });

    it("rejects unknown phase and seat status strings", () => {
        const badPhase = mutatedEnvelope(tableMidTurn());
        badPhase.table.phase = "Warp";
        expect(() => deserializeTable(JSON.stringify(badPhase), () => 0)).toThrow(/table\.phase/);

        const badStatus = mutatedEnvelope(tableMidTurn());
        const seats = badStatus.table.seats as Array<Record<string, unknown>>;
        seats[0].status = "asleep";
        expect(() => deserializeTable(JSON.stringify(badStatus), () => 0)).toThrow(/seats\[0\]\.status/);
    });

    it("rejects a missing required field", () => {
        const envelope = mutatedEnvelope(tableMidTurn());
        delete envelope.table.seq;
        expect(() => deserializeTable(JSON.stringify(envelope), () => 0)).toThrow(/table\.seq/);
    });

    it("rejects an unsupported seat count", () => {
        const envelope = mutatedEnvelope(tableMidTurn());
        const config = envelope.table.config as Record<string, unknown>;
        config.maxSeats = 5;
        const seats = envelope.table.seats as unknown[];
        seats.splice(5);
        expect(() => deserializeTable(JSON.stringify(envelope), () => 0)).toThrow(
            /table\.config\.maxSeats: unsupported seat count 5/,
        );
    });

    it("rejects a seats array that does not match maxSeats", () => {
        const envelope = mutatedEnvelope(tableMidTurn());
        (envelope.table.seats as unknown[]).pop();
        expect(() => deserializeTable(JSON.stringify(envelope), () => 0)).toThrow(
            /table\.seats: expected 7 seats, found 6/,
        );
    });

    it("rejects seats out of seat order", () => {
        const envelope = mutatedEnvelope(tableMidTurn());
        const seats = envelope.table.seats as Array<Record<string, unknown>>;
        [seats[1], seats[2]] = [seats[2], seats[1]];
        expect(() => deserializeTable(JSON.stringify(envelope), () => 0)).toThrow(
            /table\.seats\[1\]\.seatIndex: expected 1, found 2/,
        );
    });

    it("accepts a 6-seat table", () => {
        const h = Harness.create(["10s", "9h", "6d", "8c"], { maxSeats: 6 });
        h.startRound(["a"]);
        expect(expectRoundTrip(h.table).seats).toHaveLength(6);
    });
});

describe("prepareRestoredTableForReconnect", () => {
    it("disconnects occupied seats with reconnect grace while keeping wagers and cards", () => {
        const h = Harness.create(["10s", "9h", "8h", "6d", "7c", "8c"], { disconnectGraceMs: 5_000 });
        h.startRound(["a", "b"]);
        expect(h.table.phase).toBe("PlayerTurns");
        const restored = deserializeTable(serializeTable(h.table), () => 0);
        const betsBefore = restored.seats.map((seat) => seat.betChips);
        const handsBefore = JSON.parse(JSON.stringify(restored.seats.map((seat) => seat.hands))) as InternalHand[][];
        const seatIdBefore = restored.seats[0].seatId;
        const restartNowMs = (restored.phaseDeadlineMs as number) + 100_000;

        prepareRestoredTableForReconnect(restored, restartNowMs);

        for (const seat of restored.seats.slice(0, 2)) {
            expect(seat.status).toBe("disconnected");
            expect(seat.disconnectedAtMs).toBe(restartNowMs);
            expect(seat.connectionId).toBeNull();
        }
        expect(restored.seats[2].status).toBe("empty");
        expect(restored.phaseDeadlineMs).toBe(restartNowMs + 5_000);
        expect(restored.seats.map((seat) => seat.betChips)).toEqual(betsBefore);
        expect(restored.seats.map((seat) => seat.hands)).toEqual(handsBefore);

        const reconnected = seatGuest(restored, "a", "conn-reconnect", restartNowMs + 1_000);

        expect(reconnected.ok).toBe(true);
        if (reconnected.ok) {
            expect(reconnected.isReconnect).toBe(true);
            expect(reconnected.seatId).toBe(seatIdBefore);
        }
        const seatA = findSeatByGuest(restored, "a");
        expect(seatA?.status).toBe("occupied");
        expect(seatA?.connectionId).toBe("conn-reconnect");
        expect(seatA?.disconnectedAtMs).toBeNull();
        expect(seatA?.betChips).toBe(betsBefore[0]);
        expect(seatA?.hands).toEqual(handsBefore[0]);
    });

    it("keeps seats that are already leaving or disconnected and never shortens the deadline", () => {
        const h = Harness.create(["10s", "9h", "8h", "6d", "7c", "8c"], { disconnectGraceMs: 1_000 });
        h.startRound(["a", "b"]);
        const restored = deserializeTable(serializeTable(h.table), () => 0);
        const deadlineBefore = restored.phaseDeadlineMs as number;
        restored.seats[0].status = "leaving";
        restored.seats[1].status = "disconnected";
        restored.seats[1].disconnectedAtMs = T0;

        prepareRestoredTableForReconnect(restored, T0);

        expect(restored.seats[0].status).toBe("leaving");
        expect(restored.seats[1].status).toBe("disconnected");
        expect(restored.seats[1].disconnectedAtMs).toBe(T0);
        expect(restored.phaseDeadlineMs).toBe(deadlineBefore);
    });

    it("stretches Betting and Insurance deadlines to the grace window", () => {
        const betting = Harness.create([], { disconnectGraceMs: 60_000 });
        betting.join("a");
        expect(betting.table.phase).toBe("Betting");
        prepareRestoredTableForReconnect(betting.table, T0);
        expect(betting.table.phaseDeadlineMs).toBe(T0 + 60_000);

        const insurance = Harness.create(["10s", "9h", "As", "7c"], { disconnectGraceMs: 60_000 });
        insurance.startRound(["a"]);
        expect(insurance.table.phase).toBe("Insurance");
        prepareRestoredTableForReconnect(insurance.table, insurance.nowMs);
        expect(insurance.table.phaseDeadlineMs).toBe(insurance.nowMs + 60_000);
    });

    it("leaves Dealing and Settlement display deadlines unstretched", () => {
        const dealing = Harness.create(["10s", "9h", "6d", "8c"], { disconnectGraceMs: 60_000 });
        dealing.join("a");
        dealing.bet("a", 10);
        expect(dealing.table.phase).toBe("Dealing");
        const dealDeadline = dealing.table.phaseDeadlineMs;
        prepareRestoredTableForReconnect(dealing.table, dealing.nowMs);
        expect(dealing.table.phaseDeadlineMs).toBe(dealDeadline);

        const settlement = Harness.create(["10s", "As", "9d", "Kh"], { disconnectGraceMs: 60_000 });
        settlement.startRound(["a"]);
        expect(settlement.table.phase).toBe("Settlement");
        const displayDeadline = settlement.table.phaseDeadlineMs;
        prepareRestoredTableForReconnect(settlement.table, settlement.nowMs);
        expect(settlement.table.phaseDeadlineMs).toBe(displayDeadline);
    });
});
