import { Rank, Suit } from "../../game/Card";
import { GameResult } from "../../game/GameState";
import { DEFAULT_RULES_CONFIG } from "../../game/rules/RulesConfig";
import { InsuranceDecision } from "../Protocol";
import { SerializedCard, ServerShoe } from "../ServerShoe";
import {
    InternalCard,
    InternalHand,
    InternalSeat,
    TableConfig,
    TableRecord,
    createEmptyTableRecord,
    nextCardId,
    nextDecisionId,
    nextHandId,
    nextSeatId,
} from "../TableTypes";
import {
    buildPrivatePlayerState,
    buildPublicDealerView,
    buildPublicHandView,
    buildPublicSeatView,
    buildPublicSnapshot,
    computeLegalActions,
    scoreVisibleCards,
    seatHasLiveWager,
    liveStakeCents,
    toPublicCard,
} from "../TableViewBuilder";

const NOW_MS = 50_000;

function makeTable(config: Partial<TableConfig> = {}, draws: SerializedCard[] = []): TableRecord {
    return createEmptyTableRecord("table-1", ServerShoe.fromFixedDraws(draws), config);
}

function seatGuest(table: TableRecord, seatIndex: number, guestId: string): InternalSeat {
    const seat = table.seats[seatIndex];
    seat.seatId = nextSeatId(table);
    seat.guestId = guestId;
    seat.connectionId = `connection-${guestId}`;
    seat.status = "occupied";
    return seat;
}

function makeCard(table: TableRecord, suit: Suit, rank: Rank, faceUp = true): InternalCard {
    return { id: nextCardId(table), suit, rank, faceUp };
}

function makeHand(table: TableRecord, cards: InternalCard[], overrides: Partial<InternalHand> = {}): InternalHand {
    return {
        handId: nextHandId(table),
        cards,
        betChips: 10,
        result: GameResult.InProgress,
        isResolved: false,
        isBlackjack: false,
        isSplitAces: false,
        isSplitHand: false,
        isDoubled: false,
        payoutCents: null,
        ...overrides,
    };
}

it("counts the opening stake once, then each split hand, double and insurance until settlement", () => {
    const table = makeTable();
    const seat = seatGuest(table, 0, "guest");
    table.phase = "Betting";
    seat.betChips = 15;
    expect(liveStakeCents(table, seat)).toBe(1500);
    table.phase = "PlayerTurns";
    seat.insuranceCents = 750;
    seat.hands = [makeHand(table, [], { betChips: 30, isDoubled: true }), makeHand(table, [], { betChips: 15 })];
    expect(liveStakeCents(table, seat)).toBe(5250);
    table.phase = "Settlement";
    expect(liveStakeCents(table, seat)).toBe(0);
});

interface LeakFixtureOptions {
    readonly phase: "PlayerTurns" | "Insurance";
    readonly holeCard: { readonly suit: Suit; readonly rank: Rank };
    readonly faceSuit?: Suit;
    readonly naturalTenRank?: Rank;
}

function buildLeakFixture(options: LeakFixtureOptions): TableRecord {
    const faceSuit = options.faceSuit ?? Suit.Hearts;
    const naturalTenRank = options.naturalTenRank ?? Rank.King;
    const table = makeTable({}, [
        { suit: Suit.Hearts, rank: Rank.Seven },
        { suit: Suit.Hearts, rank: Rank.Seven },
    ]);
    table.phase = options.phase;
    table.roundId = "r-1";
    table.roundNumber = 1;
    table.seq = 7;
    table.phaseDeadlineMs = NOW_MS + 1_000;

    const seat0 = seatGuest(table, 0, "guest-alpha");
    const seat1 = seatGuest(table, 1, "guest-beta");

    seat0.betChips = 10;
    const naturalHand = makeHand(
        table,
        [makeCard(table, faceSuit, Rank.Ace, true), makeCard(table, faceSuit, naturalTenRank, true)],
        {
            betChips: 10,
            result: GameResult.PlayerBlackjack,
            isResolved: true,
            isBlackjack: true,
            payoutCents: 1750,
        },
    );
    seat0.hands = [naturalHand];

    seat1.betChips = 10;
    const actingHand = makeHand(
        table,
        [makeCard(table, faceSuit, Rank.Six, true), makeCard(table, faceSuit, Rank.Five, true)],
        { betChips: 10 },
    );
    seat1.hands = [actingHand];

    if (options.phase === "Insurance") {
        seat1.insuranceDecision = "pending";
        seat1.insuranceCents = 500;
    } else {
        table.actingSeatIndex = 1;
        table.actingHandId = actingHand.handId;
    }

    const holeCard = makeCard(table, options.holeCard.suit, options.holeCard.rank, false);
    const upCard = makeCard(table, faceSuit, Rank.Ace, true);
    table.dealerCards = [upCard, holeCard];
    table.dealerHoleCardId = holeCard.id;

    return table;
}

function createBettingTable(): { table: TableRecord; seat: InternalSeat } {
    const table = makeTable();
    table.phase = "Betting";
    const seat = seatGuest(table, 0, "guest-alpha");
    seat.betDecisionId = nextDecisionId(table);
    seat.lastBetChips = 20;
    return { table, seat };
}

function createTurnTable(
    cards: ReadonlyArray<{ rank: Rank; suit?: Suit }>,
    options: {
        config?: Partial<TableConfig>;
        handOverrides?: Partial<InternalHand>;
    } = {},
): { table: TableRecord; seat: InternalSeat; hand: InternalHand } {
    const table = makeTable(options.config);
    table.phase = "PlayerTurns";
    const seat = seatGuest(table, 0, "guest-alpha");
    const hand = makeHand(
        table,
        cards.map((card) => makeCard(table, card.suit ?? Suit.Hearts, card.rank, true)),
        options.handOverrides,
    );
    seat.hands = [hand];
    table.actingSeatIndex = 0;
    table.actingHandId = hand.handId;
    return { table, seat, hand };
}

function createInsuranceTable(decision: InsuranceDecision, betChips = 20): { table: TableRecord; seat: InternalSeat } {
    const table = makeTable();
    table.phase = "Insurance";
    const seat = seatGuest(table, 0, "guest-alpha");
    seat.betChips = betChips;
    seat.insuranceDecision = decision;
    return { table, seat };
}

describe("toPublicCard", () => {
    it("hides face-down cards with exactly kind and id", () => {
        const table = makeTable();
        const hidden = makeCard(table, Suit.Spades, Rank.King, false);

        const dto = toPublicCard(hidden);

        expect(dto).toEqual({ kind: "hidden", id: hidden.id });
        expect(Object.keys(dto).sort()).toEqual(["id", "kind"]);
    });

    it("exposes suit and rank of face-up cards", () => {
        const table = makeTable();
        const card = makeCard(table, Suit.Diamonds, Rank.Queen, true);

        expect(toPublicCard(card)).toEqual({
            kind: "faceUp",
            id: card.id,
            suit: Suit.Diamonds,
            rank: Rank.Queen,
        });
    });
});

describe("scoreVisibleCards", () => {
    it("scores only face-up cards", () => {
        const table = makeTable();
        const cards = [makeCard(table, Suit.Hearts, Rank.Seven, true), makeCard(table, Suit.Spades, Rank.King, false)];

        expect(scoreVisibleCards(cards)).toEqual({ score: 7, isSoft: false });
    });

    it("returns zero and not soft when no cards are face up", () => {
        const table = makeTable();
        const cards = [makeCard(table, Suit.Spades, Rank.Ace, false)];

        expect(scoreVisibleCards(cards)).toEqual({ score: 0, isSoft: false });
        expect(scoreVisibleCards([])).toEqual({ score: 0, isSoft: false });
    });
});

describe("buildPublicHandView", () => {
    it("copies public fields and omits isDoubled", () => {
        const table = makeTable();
        const cardUp = makeCard(table, Suit.Hearts, Rank.Six, true);
        const cardDown = makeCard(table, Suit.Spades, Rank.King, false);
        const hand = makeHand(table, [cardUp, cardDown], {
            handId: "h-custom",
            betChips: 25,
            result: GameResult.PlayerWins,
            isResolved: true,
            isBlackjack: false,
            isSplitAces: false,
            isSplitHand: true,
            isDoubled: true,
            payoutCents: 2500,
        });

        const view = buildPublicHandView(hand);

        expect(view).toEqual({
            handId: "h-custom",
            cards: [
                { kind: "faceUp", id: cardUp.id, suit: Suit.Hearts, rank: Rank.Six },
                { kind: "hidden", id: cardDown.id },
            ],
            betChips: 25,
            score: 6,
            isSoft: false,
            result: GameResult.PlayerWins,
            isResolved: true,
            isBlackjack: false,
            isSplitAces: false,
            isSplitHand: true,
            payoutCents: 2500,
        });
        expect(view).not.toHaveProperty("isDoubled");
    });
});

describe("buildPublicDealerView", () => {
    it("scores only face-up dealer cards", () => {
        const table = makeTable();
        const upCard = makeCard(table, Suit.Hearts, Rank.Ace, true);
        const holeCard = makeCard(table, Suit.Spades, Rank.King, false);
        table.dealerCards = [upCard, holeCard];
        table.dealerHoleCardId = holeCard.id;

        const view = buildPublicDealerView(table);

        expect(view.visibleScore).toBe(11);
        expect(view.visibleIsSoft).toBe(true);
        expect(view.cards).toEqual([
            { kind: "faceUp", id: upCard.id, suit: Suit.Hearts, rank: Rank.Ace },
            { kind: "hidden", id: holeCard.id },
        ]);
    });

    it("reports the hole card as revealed only once it is face up", () => {
        const table = makeTable();
        const upCard = makeCard(table, Suit.Hearts, Rank.Ace, true);
        const holeCard = makeCard(table, Suit.Spades, Rank.King, false);
        table.dealerCards = [upCard, holeCard];
        table.dealerHoleCardId = holeCard.id;

        expect(buildPublicDealerView(table).holeCardRevealed).toBe(false);

        holeCard.faceUp = true;

        expect(buildPublicDealerView(table).holeCardRevealed).toBe(true);
    });

    it("reports no revealed hole card on an empty table or a missing card", () => {
        const empty = makeTable();
        expect(buildPublicDealerView(empty)).toEqual({
            cards: [],
            visibleScore: 0,
            visibleIsSoft: false,
            holeCardRevealed: false,
        });

        const missing = makeTable();
        missing.dealerCards = [makeCard(missing, Suit.Hearts, Rank.Ace, true)];
        missing.dealerHoleCardId = "c-missing";
        expect(buildPublicDealerView(missing).holeCardRevealed).toBe(false);
    });
});

describe("seatHasLiveWager", () => {
    it("is true only for a positive bet in a live-wager phase", () => {
        const table = makeTable();
        const seat = table.seats[0];
        seat.betChips = 10;

        for (const phase of ["Betting", "Dealing", "Insurance", "PlayerTurns", "DealerTurn"] as const) {
            table.phase = phase;
            expect(seatHasLiveWager(table, seat)).toBe(true);
        }

        table.phase = "Settlement";
        expect(seatHasLiveWager(table, seat)).toBe(false);

        table.phase = "PlayerTurns";
        seat.betChips = 0;
        expect(seatHasLiveWager(table, seat)).toBe(false);
    });
});

describe("buildPublicSeatView", () => {
    it("throws for an empty seat without a seatId", () => {
        const table = makeTable();

        expect(() => buildPublicSeatView(table, table.seats[0])).toThrow(Error);
    });

    it("projects public fields and never copies private ones", () => {
        const table = makeTable();
        table.phase = "PlayerTurns";
        const seat = seatGuest(table, 1, "guest-alpha");
        seat.connectionId = "connection-alpha";
        seat.disconnectedAtMs = 1234;
        seat.missedBetWindows = 3;
        seat.lastBetChips = 20;
        seat.betDecisionId = "d-1";
        seat.betChips = 20;
        seat.insuranceCents = 500;
        seat.insuranceDecision = "taken";
        seat.insurancePayoutCents = 1000;
        seat.passedThisRound = true;
        seat.isSittingOut = true;
        const hand = makeHand(table, [makeCard(table, Suit.Hearts, Rank.Eight, true)]);
        seat.hands = [hand];
        table.actingSeatIndex = 1;
        table.actingHandId = hand.handId;

        const view = buildPublicSeatView(table, seat);

        expect(view).toMatchObject({
            seatIndex: 1,
            seatId: seat.seatId,
            label: "Seat 2",
            status: "occupied",
            isSittingOut: true,
            hasBetThisRound: true,
            passedThisRound: true,
            betChips: 20,
            insuranceCents: 500,
            insuranceDecision: "taken",
            insurancePayoutCents: 1000,
            activeHandId: hand.handId,
        });
        expect(view.hands).toHaveLength(1);
        for (const field of [
            "guestId",
            "connectionId",
            "disconnectedAtMs",
            "missedBetWindows",
            "lastBetChips",
            "betDecisionId",
        ]) {
            expect(view).not.toHaveProperty(field);
        }
    });
});

describe("buildPublicSnapshot", () => {
    it.each(["PlayerTurns", "Insurance"] as const)(
        "is byte-identical in %s when only the hidden hole card differs",
        (phase) => {
            const tableA = buildLeakFixture({
                phase,
                holeCard: { suit: Suit.Spades, rank: Rank.King },
            });
            const tableB = buildLeakFixture({
                phase,
                holeCard: { suit: Suit.Clubs, rank: Rank.Four },
            });
            const meta = { hasRecoveryCode: true, resetCooldownEndsAtMs: null, conciergeCooldownEndsAtMs: null };

            expect(JSON.stringify(buildPublicSnapshot(tableA, NOW_MS))).toBe(
                JSON.stringify(buildPublicSnapshot(tableB, NOW_MS)),
            );
            for (const guestId of ["guest-alpha", "guest-beta"]) {
                expect(JSON.stringify(buildPrivatePlayerState(tableA, guestId, 100_000, meta, NOW_MS))).toBe(
                    JSON.stringify(buildPrivatePlayerState(tableB, guestId, 100_000, meta, NOW_MS)),
                );
            }
        },
    );

    it("serializes no secrets, private identifiers, or shoe cards", () => {
        const table = buildLeakFixture({
            phase: "PlayerTurns",
            holeCard: { suit: Suit.Spades, rank: Rank.King },
            faceSuit: Suit.Clubs,
            naturalTenRank: Rank.Queen,
        });
        const snapshot = buildPublicSnapshot(table, NOW_MS);
        const serialized = JSON.stringify(snapshot);

        expect(serialized).not.toContain(Suit.Spades);
        expect(serialized).not.toContain('"rank":"K"');
        expect(serialized).not.toContain("guest-alpha");
        expect(serialized).not.toContain("guest-beta");
        expect(serialized).not.toContain("connection-");
        expect(serialized).not.toContain("dealerHoleCardId");
        expect(serialized).not.toContain('"shoe"');
        expect(serialized).not.toContain(Suit.Hearts);
        expect(snapshot).not.toHaveProperty("shoe");
        expect(snapshot.shoeCardsRemaining).toBe(table.shoe.getRemainingCount());
    });

    it("omits empty seats, numbers labels from one, and activates only the acting seat's hand", () => {
        const table = makeTable();
        table.phase = "PlayerTurns";
        const seat0 = seatGuest(table, 0, "guest-alpha");
        const seat2 = seatGuest(table, 2, "guest-beta");
        const hand0 = makeHand(table, [makeCard(table, Suit.Hearts, Rank.Ten, true)]);
        const hand2 = makeHand(table, [makeCard(table, Suit.Diamonds, Rank.Nine, true)]);
        seat0.hands = [hand0];
        seat2.hands = [hand2];
        table.actingSeatIndex = 0;
        table.actingHandId = hand0.handId;

        const snapshot = buildPublicSnapshot(table, NOW_MS);

        expect(snapshot.seats.map((seat) => seat.seatIndex)).toEqual([0, 2]);
        expect(snapshot.seats.map((seat) => seat.label)).toEqual(["Seat 1", "Seat 3"]);
        expect(snapshot.seats[0].activeHandId).toBe(hand0.handId);
        expect(snapshot.seats[1].activeHandId).toBeNull();
    });
});

describe("buildPrivatePlayerState", () => {
    it("returns the seated guest's private fields and legal actions", () => {
        const { table, seat } = createBettingTable();

        const state = buildPrivatePlayerState(
            table,
            "guest-alpha",
            100_000,
            { hasRecoveryCode: true, resetCooldownEndsAtMs: 9_000, conciergeCooldownEndsAtMs: null },
            NOW_MS,
        );

        expect(state).toMatchObject({
            guestId: "guest-alpha",
            tableId: "table-1",
            seatIndex: 0,
            seatId: seat.seatId,
            balanceCents: 100_000,
            lastBetChips: 20,
            betDecisionId: seat.betDecisionId,
            resetCooldownEndsAtMs: 9_000,
            hasRecoveryCode: true,
        });
        expect(state.legalActions).toMatchObject({
            canPass: true,
            canBet: true,
            canSameBet: true,
        });
    });

    it("says when the Chip Runner may come, counting the bets on the table", () => {
        const { table, seat } = createBettingTable();
        const runnerAt = (balanceCents: number, conciergeCooldownEndsAtMs: number | null = null) =>
            buildPrivatePlayerState(
                table,
                "guest-alpha",
                balanceCents,
                { hasRecoveryCode: false, resetCooldownEndsAtMs: null, conciergeCooldownEndsAtMs },
                NOW_MS,
            ).runnerAvailableAtMs;

        expect(runnerAt(10_000)).toBeNull();
        expect(runnerAt(9_999)).toBe(NOW_MS);
        expect(runnerAt(9_999, NOW_MS + 5_000)).toBe(NOW_MS + 5_000);
        seat.betChips = 10;
        expect(runnerAt(9_000)).toBeNull();
        expect(runnerAt(8_999)).toBe(NOW_MS);
    });

    it("throws for a guest who is not seated", () => {
        const table = makeTable();
        seatGuest(table, 0, "guest-alpha");

        expect(() =>
            buildPrivatePlayerState(
                table,
                "guest-missing",
                100_000,
                { hasRecoveryCode: false, resetCooldownEndsAtMs: null, conciergeCooldownEndsAtMs: null },
                NOW_MS,
            ),
        ).toThrow(/guest-missing.*table-1/);

        const withoutSeatId = makeTable();
        withoutSeatId.seats[0].guestId = "guest-ghost";

        expect(() =>
            buildPrivatePlayerState(
                withoutSeatId,
                "guest-ghost",
                100_000,
                { hasRecoveryCode: false, resetCooldownEndsAtMs: null, conciergeCooldownEndsAtMs: null },
                NOW_MS,
            ),
        ).toThrow(/guest-ghost.*table-1/);
    });
});

describe("computeLegalActions", () => {
    describe("Betting", () => {
        it("allows passing, betting, and repeating an affordable last bet", () => {
            const { table, seat } = createBettingTable();

            expect(computeLegalActions(table, seat, 100_000, null, NOW_MS)).toMatchObject({
                canPass: true,
                canBet: true,
                canSameBet: true,
            });
        });

        it("disables same-bet when lastBetChips is above the affordable maximum", () => {
            const { table, seat } = createBettingTable();
            seat.lastBetChips = 60;

            expect(computeLegalActions(table, seat, 5000, null, NOW_MS)).toMatchObject({
                canPass: true,
                canBet: true,
                canSameBet: false,
            });
        });

        it("disables same-bet when lastBetChips is zero", () => {
            const { table, seat } = createBettingTable();
            seat.lastBetChips = 0;

            expect(computeLegalActions(table, seat, 100_000, null, NOW_MS)).toMatchObject({
                canPass: true,
                canBet: true,
                canSameBet: false,
            });
        });

        it("blocks betting but still allows passing when the balance is below the minimum bet", () => {
            const { table, seat } = createBettingTable();

            expect(computeLegalActions(table, seat, 500, null, NOW_MS)).toMatchObject({
                canPass: true,
                canBet: false,
                canSameBet: false,
            });
        });

        it.each([
            ["after betting", (seat: InternalSeat) => (seat.betChips = 20)],
            ["after passing", (seat: InternalSeat) => (seat.passedThisRound = true)],
            ["when sitting out", (seat: InternalSeat) => (seat.isSittingOut = true)],
            ["without a decision id", (seat: InternalSeat) => (seat.betDecisionId = null)],
            ["when disconnected", (seat: InternalSeat) => (seat.status = "disconnected")],
        ])("disables all betting actions %s", (_label, mutate) => {
            const { table, seat } = createBettingTable();
            mutate(seat);

            expect(computeLegalActions(table, seat, 100_000, null, NOW_MS)).toMatchObject({
                canPass: false,
                canBet: false,
                canSameBet: false,
            });
        });
    });

    describe("PlayerTurns", () => {
        it("allows hit, stand, and double but not split on a non-pair hand", () => {
            const { table, seat } = createTurnTable([{ rank: Rank.Six }, { rank: Rank.Five }]);

            expect(computeLegalActions(table, seat, 100_000, null, NOW_MS)).toMatchObject({
                canStand: true,
                canHit: true,
                canDouble: true,
                canSplit: false,
            });
        });

        it("allows split on a pair", () => {
            const { table, seat } = createTurnTable([{ rank: Rank.Eight }, { rank: Rank.Eight }]);

            expect(computeLegalActions(table, seat, 100_000, null, NOW_MS)).toMatchObject({
                canStand: true,
                canHit: true,
                canDouble: true,
                canSplit: true,
            });
        });

        it("blocks split at MAX_SPLIT_HANDS hands", () => {
            const { table, seat } = createTurnTable([{ rank: Rank.Eight }, { rank: Rank.Eight }], {
                config: { rules: { ...DEFAULT_RULES_CONFIG, MAX_SPLIT_HANDS: 2 } },
            });
            seat.hands.push(makeHand(table, [makeCard(table, Suit.Diamonds, Rank.Eight, true)]));

            expect(seat.hands).toHaveLength(table.config.rules.MAX_SPLIT_HANDS);
            expect(computeLegalActions(table, seat, 100_000, null, NOW_MS).canSplit).toBe(false);
        });

        it("blocks double when funds are below the hand bet", () => {
            const { table, seat } = createTurnTable([{ rank: Rank.Six }, { rank: Rank.Five }], {
                handOverrides: { betChips: 20 },
            });

            expect(computeLegalActions(table, seat, 1500, null, NOW_MS)).toMatchObject({
                canStand: true,
                canHit: true,
                canDouble: false,
            });
        });

        it.each([
            [true, true],
            [false, false],
        ])(
            "follows ALLOW_DOUBLE_AFTER_SPLIT=%s by returning canDouble=%s",
            (allowDoubleAfterSplit, expectedCanDouble) => {
                const { table, seat } = createTurnTable([{ rank: Rank.Six }, { rank: Rank.Five }], {
                    config: {
                        rules: { ...DEFAULT_RULES_CONFIG, ALLOW_DOUBLE_AFTER_SPLIT: allowDoubleAfterSplit },
                    },
                    handOverrides: { isSplitHand: true },
                });

                expect(computeLegalActions(table, seat, 100_000, null, NOW_MS).canDouble).toBe(expectedCanDouble);
            },
        );

        it("blocks hit at score 21", () => {
            const { table, seat } = createTurnTable([{ rank: Rank.Ace }, { rank: Rank.Queen }]);

            expect(computeLegalActions(table, seat, 100_000, null, NOW_MS)).toMatchObject({
                canStand: true,
                canHit: false,
            });
        });

        it("disables turn actions for a non-acting seat", () => {
            const table = makeTable();
            table.phase = "PlayerTurns";
            const actingSeat = seatGuest(table, 0, "guest-alpha");
            const waitingSeat = seatGuest(table, 1, "guest-beta");
            const actingHand = makeHand(table, [
                makeCard(table, Suit.Hearts, Rank.Six, true),
                makeCard(table, Suit.Hearts, Rank.Five, true),
            ]);
            const waitingHand = makeHand(table, [
                makeCard(table, Suit.Diamonds, Rank.Six, true),
                makeCard(table, Suit.Diamonds, Rank.Five, true),
            ]);
            actingSeat.hands = [actingHand];
            waitingSeat.hands = [waitingHand];
            table.actingSeatIndex = 0;
            table.actingHandId = actingHand.handId;

            expect(computeLegalActions(table, waitingSeat, 100_000, null, NOW_MS)).toMatchObject({
                canStand: false,
                canHit: false,
                canDouble: false,
                canSplit: false,
            });
            expect(computeLegalActions(table, actingSeat, 100_000, null, NOW_MS)).toMatchObject({
                canStand: true,
                canHit: true,
            });
        });

        it("disables turn actions for a resolved acting hand", () => {
            const { table, seat } = createTurnTable([{ rank: Rank.Six }, { rank: Rank.Five }], {
                handOverrides: { isResolved: true },
            });

            expect(computeLegalActions(table, seat, 100_000, null, NOW_MS)).toMatchObject({
                canStand: false,
                canHit: false,
                canDouble: false,
                canSplit: false,
            });
        });
    });

    describe("Insurance", () => {
        it("allows taking and declining insurance while a decision is pending", () => {
            const { table, seat } = createInsuranceTable("pending");

            expect(computeLegalActions(table, seat, 100_000, null, NOW_MS)).toMatchObject({
                canTakeInsurance: true,
                canDeclineInsurance: true,
            });
        });

        it("blocks taking insurance when the balance is below the stake", () => {
            const { table, seat } = createInsuranceTable("pending");

            expect(computeLegalActions(table, seat, 950, null, NOW_MS)).toMatchObject({
                canTakeInsurance: false,
                canDeclineInsurance: true,
            });
        });

        it.each(["taken", "declined", "ineligible"] as const)(
            "closes insurance actions when the decision is %s",
            (decision) => {
                const { table, seat } = createInsuranceTable(decision);

                expect(computeLegalActions(table, seat, 100_000, null, NOW_MS)).toMatchObject({
                    canTakeInsurance: false,
                    canDeclineInsurance: false,
                });
            },
        );
    });

    describe("Leaving and chips", () => {
        it.each(["Betting", "Dealing", "Insurance", "PlayerTurns", "DealerTurn"] as const)(
            "warns about leaving with a live wager in %s",
            (phase) => {
                const table = makeTable();
                table.phase = phase;
                const seat = seatGuest(table, 0, "guest-alpha");
                seat.betChips = 10;

                expect(computeLegalActions(table, seat, 100_000, null, NOW_MS).leaveRequiresWarning).toBe(true);
            },
        );

        it.each(["Settlement", "Idle"] as const)("does not warn about a settled wager in %s", (phase) => {
            const table = makeTable();
            table.phase = phase;
            const seat = seatGuest(table, 0, "guest-alpha");
            seat.betChips = 10;

            expect(computeLegalActions(table, seat, 100_000, null, NOW_MS).leaveRequiresWarning).toBe(false);
        });

        it("does not warn when there is no bet", () => {
            const table = makeTable();
            table.phase = "PlayerTurns";
            const seat = seatGuest(table, 0, "guest-alpha");
            seat.betChips = 0;

            expect(computeLegalActions(table, seat, 100_000, null, NOW_MS).leaveRequiresWarning).toBe(false);
        });

        it("cannot leave when the seat is already leaving", () => {
            const table = makeTable();
            table.phase = "Betting";
            const seat = seatGuest(table, 0, "guest-alpha");

            expect(computeLegalActions(table, seat, 100_000, null, NOW_MS).canLeave).toBe(true);

            seat.status = "leaving";

            expect(computeLegalActions(table, seat, 100_000, null, NOW_MS).canLeave).toBe(false);
        });

        it("resets chips when broke with no live wager and no cooldown", () => {
            const table = makeTable();
            table.phase = "Idle";
            const seat = seatGuest(table, 0, "guest-alpha");

            expect(computeLegalActions(table, seat, 0, null, NOW_MS).canResetChips).toBe(true);
            expect(computeLegalActions(table, seat, 950, null, NOW_MS).canResetChips).toBe(true);
        });

        it("does not reset chips while a wager is live", () => {
            const table = makeTable();
            table.phase = "PlayerTurns";
            const seat = seatGuest(table, 0, "guest-alpha");
            seat.betChips = 10;

            expect(computeLegalActions(table, seat, 0, null, NOW_MS).canResetChips).toBe(false);
        });

        it("respects the reset cooldown boundary", () => {
            const table = makeTable();
            table.phase = "Idle";
            const seat = seatGuest(table, 0, "guest-alpha");
            const cooldownEndsAtMs = 5_000;

            expect(computeLegalActions(table, seat, 0, cooldownEndsAtMs, cooldownEndsAtMs - 1).canResetChips).toBe(
                false,
            );
            expect(computeLegalActions(table, seat, 0, cooldownEndsAtMs, cooldownEndsAtMs).canResetChips).toBe(true);
            expect(computeLegalActions(table, seat, 0, cooldownEndsAtMs, cooldownEndsAtMs + 1).canResetChips).toBe(
                true,
            );
        });

        it("does not reset chips when the balance covers the minimum bet", () => {
            const table = makeTable();
            table.phase = "Idle";
            const seat = seatGuest(table, 0, "guest-alpha");

            expect(computeLegalActions(table, seat, 1000, null, NOW_MS).canResetChips).toBe(false);
            expect(computeLegalActions(table, seat, 2000, null, NOW_MS).canResetChips).toBe(false);
        });
    });
});

describe("builders do not mutate the table", () => {
    function jsonWithoutShoe(table: TableRecord): string {
        return JSON.stringify({ ...table, shoe: undefined });
    }

    it("leaves every table field except the shoe unchanged", () => {
        const table = buildLeakFixture({
            phase: "PlayerTurns",
            holeCard: { suit: Suit.Spades, rank: Rank.King },
        });
        const before = jsonWithoutShoe(table);
        const player = table.seats[1];

        toPublicCard(table.dealerCards[0]);
        scoreVisibleCards(table.dealerCards);
        buildPublicHandView(player.hands[0]);
        buildPublicDealerView(table);
        seatHasLiveWager(table, player);
        buildPublicSeatView(table, player);
        buildPublicSnapshot(table, NOW_MS);
        buildPrivatePlayerState(
            table,
            "guest-beta",
            100_000,
            { hasRecoveryCode: false, resetCooldownEndsAtMs: null, conciergeCooldownEndsAtMs: null },
            NOW_MS,
        );
        computeLegalActions(table, player, 100_000, null, NOW_MS);

        expect(jsonWithoutShoe(table)).toBe(before);
    });
});
