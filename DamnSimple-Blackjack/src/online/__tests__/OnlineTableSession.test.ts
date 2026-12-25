import { CasinoStationSession } from "../../core/CasinoStationSession";
import { BlackjackCommand } from "../../game/BlackjackStation";
import { Rank, Suit } from "../../game/Card";
import { GameResult, GameState } from "../../game/GameState";
import { DEFAULT_RULES_CONFIG } from "../../game/rules/RulesConfig";
import {
    OnlineClient,
    OnlineClientOptions,
    TimerFunctions,
    WebSocketCloseEventLike,
    WebSocketLike,
    WebSocketMessageEventLike,
    WEBSOCKET_CLOSED,
    WEBSOCKET_CONNECTING,
    WEBSOCKET_OPEN,
} from "../OnlineClient";
import { OnlineTableSession } from "../OnlineTableSession";
import {
    LegalActions,
    PrivatePlayerState,
    PROTOCOL_VERSION,
    PublicCardDto,
    PublicHandView,
    PublicSeatView,
    PublicTableSnapshot,
    ServerMessage,
    TableEvent,
} from "../../multiplayer/Protocol";

interface ScheduledTimer {
    readonly id: number;
    readonly callback: () => void;
    readonly delayMs: number;
    readonly atMs: number;
}

class FakeTimers implements TimerFunctions {
    public readonly scheduledDelays: number[] = [];
    private currentMs = 1_000;
    private nextId = 1;
    private readonly timers = new Map<number, ScheduledTimer>();

    public setTimeout(callback: () => void, delayMs: number): unknown {
        const id = this.nextId++;
        this.timers.set(id, { id, callback, delayMs, atMs: this.currentMs + delayMs });
        this.scheduledDelays.push(delayMs);
        return id;
    }

    public clearTimeout(handle: unknown): void {
        this.timers.delete(handle as number);
    }

    public now(): number {
        return this.currentMs;
    }

    public advanceBy(ms: number): void {
        this.currentMs += ms;
    }
}

class FakeSocket implements WebSocketLike {
    public readyState = WEBSOCKET_CONNECTING;
    public onopen: (() => void) | null = null;
    public onmessage: ((event: WebSocketMessageEventLike) => void) | null = null;
    public onerror: ((event?: unknown) => void) | null = null;
    public onclose: ((event: WebSocketCloseEventLike) => void) | null = null;
    public readonly sent: string[] = [];

    public constructor(public readonly url: string) {}

    public send(data: string): void {
        if (this.readyState !== WEBSOCKET_OPEN) {
            throw new Error("Socket is not open");
        }
        this.sent.push(data);
    }

    public close(): void {
        this.readyState = WEBSOCKET_CLOSED;
    }

    public open(): void {
        this.readyState = WEBSOCKET_OPEN;
        this.onopen?.();
    }

    public receive(message: ServerMessage): void {
        this.onmessage?.({ data: JSON.stringify(message) });
    }
}

interface FetchCall {
    readonly url: string;
    readonly init: RequestInit | undefined;
}

interface SessionHarness {
    readonly client: OnlineClient;
    readonly session: OnlineTableSession;
    readonly socket: FakeSocket;
    readonly timers: FakeTimers;
    readonly fetchCalls: FetchCall[];
    setHttpResponse(response: () => Response | Promise<Response>): void;
}

function jsonResponse(body: unknown, status = 200): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body,
    } as unknown as Response;
}

function sessionBody(): Record<string, unknown> {
    return {
        guestId: "guest-1",
        balanceCents: 98050,
        hasRecoveryCode: false,
        protocolVersion: PROTOCOL_VERSION,
        maxSeats: 7,
    };
}

async function createSessionHarness(): Promise<SessionHarness> {
    const timers = new FakeTimers();
    const fetchCalls: FetchCall[] = [];
    const sockets: FakeSocket[] = [];
    let httpResponse: () => Response | Promise<Response> = () => jsonResponse({ error: "UNEXPECTED" }, 500);
    const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        fetchCalls.push({ url, init });
        if (url.endsWith("/api/session")) {
            return jsonResponse(sessionBody());
        }
        return httpResponse();
    }) as typeof fetch;
    const options: OnlineClientOptions = {
        serviceUrl: "https://game.example/mp",
        pageOrigin: "https://game.example",
        fetchFn,
        webSocketFactory: (url: string) => {
            const socket = new FakeSocket(url);
            sockets.push(socket);
            return socket;
        },
        timers,
        randomFn: () => 0,
        requestTimeoutMs: 5000,
    };
    const client = new OnlineClient(options);
    await client.connect();
    const socket = sockets[0];
    socket.open();
    socket.receive({
        type: "welcome",
        protocolVersion: PROTOCOL_VERSION,
        guestId: "guest-1",
        tableId: "table-1",
        serverNowMs: timers.now(),
    });
    const session = new OnlineTableSession(client);
    return {
        client,
        session,
        socket,
        timers,
        fetchCalls,
        setHttpResponse: (response) => {
            httpResponse = response;
        },
    };
}

const EMPTY_LEGAL_ACTIONS: LegalActions = {
    canBet: false,
    canPass: false,
    canSameBet: false,
    canHit: false,
    canStand: false,
    canDouble: false,
    canSplit: false,
    canTakeInsurance: false,
    canDeclineInsurance: false,
    canLeave: false,
    leaveRequiresWarning: false,
    canResetChips: false,
};

function legalActions(overrides: Partial<LegalActions> = {}): LegalActions {
    return { ...EMPTY_LEGAL_ACTIONS, ...overrides };
}

function faceUpCard(id: string, rank: Rank, suit: Suit = Suit.Spades): PublicCardDto {
    return { kind: "faceUp", id, suit, rank };
}

function hiddenCard(id: string): PublicCardDto {
    return { kind: "hidden", id };
}

function makeHand(overrides: Partial<PublicHandView> = {}): PublicHandView {
    return {
        handId: "hand-1",
        cards: [faceUpCard("card-1", Rank.Ten), faceUpCard("card-2", Rank.Seven)],
        betChips: 25,
        score: 17,
        isSoft: false,
        result: GameResult.InProgress,
        isResolved: false,
        isBlackjack: false,
        isSplitAces: false,
        isSplitHand: false,
        payoutCents: null,
        ...overrides,
    };
}

function makeSeat(overrides: Partial<PublicSeatView> = {}): PublicSeatView {
    return {
        seatIndex: 0,
        seatId: "seat-1",
        label: "Seat 1",
        status: "occupied",
        isSittingOut: false,
        hasBetThisRound: true,
        passedThisRound: false,
        betChips: 25,
        insuranceCents: 0,
        insuranceDecision: "ineligible",
        insurancePayoutCents: null,
        hands: [makeHand()],
        activeHandId: null,
        ...overrides,
    };
}

function makeSnapshot(overrides: Partial<PublicTableSnapshot> = {}): PublicTableSnapshot {
    return {
        protocolVersion: PROTOCOL_VERSION,
        tableId: "table-1",
        maxSeats: 7,
        seq: 1,
        phase: "Betting",
        roundId: "round-1",
        roundNumber: 1,
        shoeCardsRemaining: 200,
        rules: DEFAULT_RULES_CONFIG,
        dealer: { cards: [], visibleScore: 0, visibleIsSoft: false, holeCardRevealed: false },
        seats: [makeSeat()],
        actingSeatIndex: null,
        actingHandId: null,
        phaseDeadlineMs: null,
        serverNowMs: 10_000,
        ...overrides,
    };
}

function makePrivateState(overrides: Partial<PrivatePlayerState> = {}): PrivatePlayerState {
    return {
        guestId: "guest-1",
        tableId: "table-1",
        seatIndex: 0,
        seatId: "seat-1",
        balanceCents: 98050,
        lastBetChips: 25,
        betDecisionId: "decision-1",
        legalActions: legalActions(),
        resetCooldownEndsAtMs: null,
        hasRecoveryCode: false,
        ...overrides,
    };
}

function sendState(
    harness: SessionHarness,
    snapshot: PublicTableSnapshot,
    privateState: PrivatePlayerState | null = null,
): void {
    harness.socket.receive({ type: "snapshot", snapshot });
    if (privateState !== null) {
        harness.socket.receive({ type: "private_state", state: privateState });
    }
}

function sendEvent(socket: FakeSocket, event: TableEvent): void {
    socket.receive({ type: "event", event });
}

function lastSentMessage(socket: FakeSocket): Record<string, unknown> {
    return JSON.parse(socket.sent[socket.sent.length - 1]) as Record<string, unknown>;
}

describe("OnlineTableSession phase mapping", () => {
    it("returns GameState.Initial before any snapshot arrives", async () => {
        const harness = await createSessionHarness();
        expect(harness.session.getGameState()).toBe(GameState.Initial);
        harness.session.dispose();
    });

    it.each([
        ["Empty", GameState.Initial],
        ["Idle", GameState.Initial],
        ["Betting", GameState.Betting],
        ["Dealing", GameState.Dealing],
        ["Insurance", GameState.PlayerTurn],
        ["PlayerTurns", GameState.PlayerTurn],
        ["DealerTurn", GameState.DealerTurn],
        ["Settlement", GameState.GameOver],
    ] as const)("maps table phase %s to %s", async (phase, expected) => {
        const harness = await createSessionHarness();
        harness.socket.receive({ type: "snapshot", snapshot: makeSnapshot({ phase }) });
        expect(harness.session.getGameState()).toBe(expected);
        harness.session.dispose();
    });
});

describe("OnlineTableSession funds, chips and insurance views", () => {
    it("plays by the rules the table sends", async () => {
        const harness = await createSessionHarness();
        const rules = { ...DEFAULT_RULES_CONFIG, DEALER_HITS_SOFT_17: true };
        sendState(harness, makeSnapshot({ rules }), makePrivateState());
        expect(harness.session.getRulesConfig()).toEqual(rules);
        harness.session.dispose();
    });

    it("is whole-chip only, converts cent balances, and exposes insurance amounts", async () => {
        const harness = await createSessionHarness();
        const seat = makeSeat({ insuranceCents: 550, insurancePayoutCents: null });
        sendState(
            harness,
            makeSnapshot({ seats: [seat], phase: "PlayerTurns" }),
            makePrivateState({ balanceCents: 98050 }),
        );
        expect(harness.session.isWholeChipBettingOnly()).toBe(true);
        expect(harness.session.getPlayerFunds()).toBe(980.5);
        expect(harness.session.getInsuranceBetAmount()).toBe(5.5);
        expect(harness.session.getInsuranceResultMessage()).toBe("");
        harness.session.dispose();
    });

    it("formats insurance win and loss messages", async () => {
        const harness = await createSessionHarness();
        sendState(
            harness,
            makeSnapshot({
                phase: "Settlement",
                seats: [
                    makeSeat({
                        insuranceCents: 1000,
                        insuranceDecision: "taken",
                        insurancePayoutCents: 3000,
                    }),
                ],
            }),
            makePrivateState(),
        );
        expect(harness.session.getInsuranceResultMessage()).toBe("Insurance Paid 2:1 (+20)");

        sendState(
            harness,
            makeSnapshot({
                phase: "Settlement",
                seats: [
                    makeSeat({
                        insuranceCents: 1000,
                        insuranceDecision: "taken",
                        insurancePayoutCents: 0,
                    }),
                ],
            }),
        );
        expect(harness.session.getInsuranceResultMessage()).toBe("Insurance Forfeited");
        harness.session.dispose();
    });

    it("maps local hands to PlayerHandInfo and exposes only face-up cards", async () => {
        const harness = await createSessionHarness();
        sendState(
            harness,
            makeSnapshot({
                phase: "PlayerTurns",
                seats: [
                    makeSeat({
                        activeHandId: "hand-1",
                        hands: [
                            makeHand({
                                handId: "hand-1",
                                cards: [faceUpCard("c1", Rank.Ace), hiddenCard("hidden-1")],
                                betChips: 25,
                                isSplitHand: true,
                            }),
                        ],
                    }),
                ],
            }),
            makePrivateState({
                legalActions: legalActions({ canHit: true, canStand: true, canDouble: true, canSplit: true }),
            }),
        );
        const hands = harness.session.getPlayerHands();
        expect(hands).toHaveLength(1);
        expect(hands[0].id).toBe("hand-1");
        expect(hands[0].bet).toBe(25);
        expect(hands[0].cards).toHaveLength(1);
        expect(hands[0].cards[0].getRank()).toBe(Rank.Ace);
        expect(hands[0].cards[0].isFaceUp()).toBe(true);
        expect(hands[0].canHit).toBe(true);
        expect(hands[0].isSplitHand).toBe(true);
        expect(harness.session.getActivePlayerHandIndex()).toBe(0);
        expect(harness.session.getActivePlayerHandInfo()?.id).toBe("hand-1");
        expect(harness.session.canHit()).toBe(true);
        expect(harness.session.canStand()).toBe(true);
        expect(harness.session.canDoubleDown()).toBe(true);
        expect(harness.session.canSplit()).toBe(true);
        harness.session.dispose();
    });
});

describe("OnlineTableSession actions", () => {
    it("offers its bet zone and buttons through the station contract, and sends the command pressed", async () => {
        const harness = await createSessionHarness();
        const station: CasinoStationSession<BlackjackCommand> = harness.session;
        sendState(harness, makeSnapshot(), makePrivateState());
        const [zone] = station.getBetZones();
        station.setBets({ [zone.id]: 40 });
        expect(harness.session.getCurrentBet()).toBe(40);

        sendState(
            harness,
            makeSnapshot({
                phase: "PlayerTurns",
                seats: [makeSeat({ activeHandId: "hand-1", hands: [makeHand({ handId: "hand-1" })] })],
            }),
            makePrivateState({ legalActions: legalActions({ canHit: true, canStand: true }) }),
        );
        const enabled = station.getActions(false).filter((action) => action.isEnabled);
        expect(enabled.map((action) => action.command)).toEqual(["hit", "stand", "leave"]);

        station.performAction("stand");
        expect(lastSentMessage(harness.socket)).toMatchObject({ type: "stand", handId: "hand-1" });
        harness.session.dispose();
    });

    it("sends place_bet with decisionId and tracks the local pending bet", async () => {
        const harness = await createSessionHarness();
        sendState(harness, makeSnapshot(), makePrivateState());
        harness.session.setCurrentBet(30.9);
        expect(harness.session.getCurrentBet()).toBe(30);
        expect(harness.session.confirmBet(12.9)).toBe(true);
        expect(lastSentMessage(harness.socket)).toEqual({
            type: "place_bet",
            requestId: expect.any(String),
            roundId: "round-1",
            seatId: "seat-1",
            decisionId: "decision-1",
            betChips: 12,
        });
        expect(harness.session.getCurrentBet()).toBe(12);

        sendState(harness, makeSnapshot({ phase: "PlayerTurns" }));
        const sentBefore = harness.socket.sent.length;
        expect(harness.session.confirmBet(10)).toBe(false);
        expect(harness.socket.sent.length).toBe(sentBefore);
        harness.session.dispose();
    });

    it("sends pass_bet with round, seat and decision IDs", async () => {
        const harness = await createSessionHarness();
        sendState(harness, makeSnapshot(), makePrivateState({ legalActions: legalActions({ canPass: true }) }));
        harness.session.passBet();
        expect(lastSentMessage(harness.socket)).toEqual({
            type: "pass_bet",
            requestId: expect.any(String),
            roundId: "round-1",
            seatId: "seat-1",
            decisionId: "decision-1",
        });
        harness.session.dispose();
    });

    it("only allows sameBet in Betting when canSameBet is true and lastBetChips is positive", async () => {
        const harness = await createSessionHarness();
        sendState(
            harness,
            makeSnapshot({ phase: "Betting" }),
            makePrivateState({
                lastBetChips: 25,
                legalActions: legalActions({ canBet: true, canSameBet: true }),
            }),
        );
        expect(harness.session.sameBet()).toBe(true);
        expect(lastSentMessage(harness.socket)).toEqual({
            type: "place_bet",
            requestId: expect.any(String),
            roundId: "round-1",
            seatId: "seat-1",
            decisionId: "decision-1",
            betChips: 25,
        });

        const sentBeforeWrongPhase = harness.socket.sent.length;
        sendState(harness, makeSnapshot({ phase: "PlayerTurns" }));
        expect(harness.session.sameBet()).toBe(false);
        expect(harness.socket.sent.length).toBe(sentBeforeWrongPhase);

        const sentBeforeDisabled = harness.socket.sent.length;
        sendState(
            harness,
            makeSnapshot({ phase: "Betting" }),
            makePrivateState({ lastBetChips: 25, legalActions: legalActions({ canSameBet: false }) }),
        );
        expect(harness.session.sameBet()).toBe(false);
        expect(harness.socket.sent.length).toBe(sentBeforeDisabled);

        const sentBeforeZeroBet = harness.socket.sent.length;
        sendState(
            harness,
            makeSnapshot({ phase: "Betting" }),
            makePrivateState({ lastBetChips: 0, legalActions: legalActions({ canSameBet: true }) }),
        );
        expect(harness.session.sameBet()).toBe(false);
        expect(harness.socket.sent.length).toBe(sentBeforeZeroBet);
        harness.session.dispose();
    });

    it("sends turn actions with the active hand ID", async () => {
        const harness = await createSessionHarness();
        sendState(
            harness,
            makeSnapshot({
                phase: "PlayerTurns",
                actingSeatIndex: 0,
                actingHandId: "hand-1",
                seats: [makeSeat({ activeHandId: "hand-1" })],
            }),
            makePrivateState({
                legalActions: legalActions({ canHit: true, canStand: true, canDouble: true, canSplit: true }),
            }),
        );

        await harness.session.hit();
        expect(lastSentMessage(harness.socket)).toEqual({
            type: "hit",
            requestId: expect.any(String),
            roundId: "round-1",
            seatId: "seat-1",
            handId: "hand-1",
        });

        await harness.session.stand();
        expect(lastSentMessage(harness.socket)).toMatchObject({
            type: "stand",
            roundId: "round-1",
            seatId: "seat-1",
            handId: "hand-1",
        });

        expect(harness.session.doubleDown()).toBe(true);
        expect(lastSentMessage(harness.socket)).toMatchObject({
            type: "double_down",
            roundId: "round-1",
            seatId: "seat-1",
            handId: "hand-1",
        });

        await harness.session.split();
        expect(lastSentMessage(harness.socket)).toMatchObject({
            type: "split",
            roundId: "round-1",
            seatId: "seat-1",
            handId: "hand-1",
        });
        expect(harness.session.isActionInProgress()).toBe(true);
        harness.session.dispose();
    });

    it("sends insurance decisions with the first hand ID", async () => {
        const harness = await createSessionHarness();
        sendState(
            harness,
            makeSnapshot({
                phase: "Insurance",
                seats: [makeSeat({ insuranceDecision: "pending", hands: [makeHand({ handId: "hand-1" })] })],
            }),
            makePrivateState({
                legalActions: legalActions({ canTakeInsurance: true, canDeclineInsurance: true }),
            }),
        );
        expect(harness.session.isInsuranceOfferOpen()).toBe(true);
        expect(harness.session.canTakeInsurance()).toBe(true);
        expect(harness.session.canDeclineInsurance()).toBe(true);

        harness.session.takeInsurance();
        expect(lastSentMessage(harness.socket)).toEqual({
            type: "take_insurance",
            requestId: expect.any(String),
            roundId: "round-1",
            seatId: "seat-1",
            handId: "hand-1",
        });

        harness.session.declineInsurance();
        expect(lastSentMessage(harness.socket)).toEqual({
            type: "decline_insurance",
            requestId: expect.any(String),
            roundId: "round-1",
            seatId: "seat-1",
            handId: "hand-1",
        });
        harness.session.dispose();
    });

    it("sends leave_table with a non-empty roundId even when the snapshot roundId is empty", async () => {
        const harness = await createSessionHarness();
        sendState(harness, makeSnapshot({ phase: "Empty", roundId: "", seats: [] }), makePrivateState());
        harness.session.leaveTable();
        expect(lastSentMessage(harness.socket)).toEqual({
            type: "leave_table",
            requestId: expect.any(String),
            roundId: "none",
            seatId: "seat-1",
        });

        sendState(harness, makeSnapshot({ phase: "PlayerTurns", roundId: "round-9" }));
        harness.session.leaveTable();
        expect(lastSentMessage(harness.socket)).toMatchObject({
            type: "leave_table",
            roundId: "round-9",
            seatId: "seat-1",
        });
        harness.session.dispose();
    });

    it("stores chip reset errors and clears them on a successful reset", async () => {
        const harness = await createSessionHarness();
        sendState(harness, makeSnapshot(), makePrivateState({ balanceCents: 98050 }));

        harness.setHttpResponse(() => jsonResponse({ error: "ACTIVE_WAGER" }, 409));
        await harness.session.requestOnlineChipReset();
        expect(harness.session.getOnlineTableView().lastErrorMessage).toBe("ACTIVE_WAGER");

        harness.setHttpResponse(() => jsonResponse({ balanceCents: 100_000 }));
        await harness.session.requestOnlineChipReset();
        expect(harness.session.getPlayerFunds()).toBe(1000);
        expect(harness.session.getOnlineTableView().lastErrorMessage).toBeNull();
        harness.session.dispose();
    });
});

describe("OnlineTableSession live countdown and HUD state", () => {
    it("adjusts phaseRemainingMs by the server clock offset", async () => {
        const harness = await createSessionHarness();
        const serverNow = harness.timers.now() + 10_000;
        sendState(
            harness,
            makeSnapshot({ phaseDeadlineMs: serverNow + 5_000, serverNowMs: serverNow }),
            makePrivateState(),
        );
        expect(harness.session.getOnlineTableView().phaseRemainingMs).toBe(5_000);
        harness.timers.advanceBy(2_000);
        expect(harness.session.getOnlineTableView().phaseRemainingMs).toBe(3_000);
        harness.timers.advanceBy(5_000);
        expect(harness.session.getOnlineTableView().phaseRemainingMs).toBe(0);

        sendState(harness, makeSnapshot({ phaseDeadlineMs: null }));
        expect(harness.session.getOnlineTableView().phaseRemainingMs).toBeNull();
        harness.session.dispose();
    });

    it("maps seats, acting label and legal HUD flags", async () => {
        const harness = await createSessionHarness();
        sendState(
            harness,
            makeSnapshot({
                phase: "PlayerTurns",
                actingSeatIndex: 0,
                actingHandId: "hand-1",
                seats: [
                    makeSeat({
                        seatIndex: 0,
                        seatId: "seat-1",
                        label: "Seat 1",
                        activeHandId: "hand-1",
                        betChips: 25,
                        insuranceDecision: "taken",
                        insuranceCents: 500,
                        hands: [
                            makeHand({
                                handId: "hand-1",
                                score: 20,
                                isSoft: true,
                                result: GameResult.InProgress,
                            }),
                        ],
                    }),
                    makeSeat({
                        seatIndex: 1,
                        seatId: "seat-2",
                        label: "Seat 2",
                        status: "disconnected",
                        isSittingOut: true,
                        betChips: 18,
                        activeHandId: "hand-2",
                        hands: [
                            makeHand({
                                handId: "hand-2",
                                betChips: 18,
                                score: 22,
                                result: GameResult.DealerWins,
                                isResolved: true,
                            }),
                        ],
                    }),
                ],
            }),
            makePrivateState({
                legalActions: legalActions({
                    canPass: false,
                    canSameBet: false,
                    canBet: false,
                    canResetChips: true,
                    leaveRequiresWarning: true,
                }),
                resetCooldownEndsAtMs: 12345,
                hasRecoveryCode: true,
            }),
        );
        const view = harness.session.getOnlineTableView();
        expect(view.phase).toBe("PlayerTurns");
        expect(view.connectionStatus).toBe("connected");
        expect(view.localSeatIndex).toBe(0);
        expect(view.actingSeatIndex).toBe(0);
        expect(view.actingSeatLabel).toBe("Seat 1");
        expect(view.watchingUntilNextRound).toBe(false);
        expect(view.seats).toHaveLength(2);
        expect(view.seats[0]).toMatchObject({
            seatIndex: 0,
            seatId: "seat-1",
            label: "Seat 1",
            isLocal: true,
            isActing: true,
            betChips: 25,
            score: 20,
            isSoft: true,
            handCount: 1,
            activeHandResult: GameResult.InProgress,
            isBlackjack: false,
            isBusted: false,
            insuranceDecision: "taken",
            insuranceCents: 500,
        });
        expect(view.seats[1]).toMatchObject({
            seatIndex: 1,
            seatId: "seat-2",
            isLocal: false,
            isActing: false,
            status: "disconnected",
            isSittingOut: true,
            betChips: 18,
            score: 22,
            activeHandResult: GameResult.DealerWins,
            handResults: [GameResult.DealerWins],
            isBusted: true,
        });
        expect(view.canPass).toBe(false);
        expect(view.canSameBet).toBe(false);
        expect(view.canBet).toBe(false);
        expect(view.canResetOnlineChips).toBe(true);
        expect(view.resetCooldownRemainingMs).toBe(2345);
        expect(view.leaveRequiresWarning).toBe(true);
        expect(view.hasRecoveryCode).toBe(true);
        expect(view.lastErrorMessage).toBeNull();
        harness.session.dispose();
    });

    it("reports watchingUntilNextRound and betting flags from the current phase", async () => {
        const harness = await createSessionHarness();
        sendState(
            harness,
            makeSnapshot({
                phase: "PlayerTurns",
                seats: [makeSeat({ isSittingOut: true })],
            }),
            makePrivateState({
                legalActions: legalActions({ canPass: true, canSameBet: true, canBet: true }),
            }),
        );
        const sittingView = harness.session.getOnlineTableView();
        expect(sittingView.watchingUntilNextRound).toBe(true);
        expect(sittingView.canPass).toBe(false);
        expect(sittingView.canSameBet).toBe(false);
        expect(sittingView.canBet).toBe(false);

        sendState(harness, makeSnapshot({ phase: "Betting", seats: [makeSeat({ isSittingOut: true })] }));
        const bettingView = harness.session.getOnlineTableView();
        expect(bettingView.watchingUntilNextRound).toBe(false);
        expect(bettingView.canPass).toBe(true);
        expect(bettingView.canSameBet).toBe(true);
        expect(bettingView.canBet).toBe(true);
        harness.session.dispose();
    });

    it("exposes action errors on the HUD and clears them through the client", async () => {
        const harness = await createSessionHarness();
        sendState(harness, makeSnapshot(), makePrivateState());
        harness.socket.receive({
            type: "action_error",
            requestId: null,
            code: "RATE_LIMITED",
            message: "Slow down.",
            serverNowMs: harness.timers.now(),
        });
        expect(harness.session.getOnlineTableView().lastErrorMessage).toBe("Slow down.");
        harness.client.clearLastError();
        expect(harness.session.getOnlineTableView().lastErrorMessage).toBeNull();
        harness.session.dispose();
    });
});

describe("OnlineTableSession readouts outside the local turn", () => {
    const natural = makeHand({
        cards: [faceUpCard("n1", Rank.Ace), faceUpCard("n2", Rank.King)],
        score: 21,
        isSoft: true,
        isBlackjack: true,
        isResolved: true,
    });
    const doubled = makeHand({
        cards: [faceUpCard("d1", Rank.Six), faceUpCard("d2", Rank.Five), faceUpCard("d3", Rank.Nine)],
        betChips: 50,
        score: 20,
        isResolved: true,
    });
    const splitFirst = makeHand({
        handId: "hand-1",
        cards: [faceUpCard("s1", Rank.Eight), faceUpCard("s2", Rank.Ten)],
        score: 18,
        isSplitHand: true,
        isResolved: true,
    });
    const splitSecond = makeHand({
        handId: "hand-2",
        cards: [faceUpCard("s3", Rank.Eight), faceUpCard("s4", Rank.Ten), faceUpCard("s5", Rank.Nine)],
        betChips: 50,
        score: 27,
        isSplitHand: true,
        isResolved: true,
    });
    const rounds: [string, PublicHandView[], number][] = [
        ["natural", [natural], 25],
        ["doubled", [doubled], 50],
        ["split", [splitFirst, splitSecond], 75],
    ];
    const phases = [
        ["Dealing", null],
        ["Insurance", null],
        ["PlayerTurns", 1],
        ["DealerTurn", null],
        ["Settlement", null],
    ] as const;
    const cases = phases.flatMap(([phase, actingSeatIndex]) =>
        rounds.map(([label, hands, stake]) => ({ phase, actingSeatIndex, label, hands, stake })),
    );

    it.each(cases)(
        "keeps the $label hand and whole stake on screen in $phase",
        async ({ phase, actingSeatIndex, hands, stake }) => {
            const harness = await createSessionHarness();
            sendState(
                harness,
                makeSnapshot({
                    phase,
                    actingSeatIndex,
                    actingHandId: actingSeatIndex === null ? null : "neighbor-hand",
                    seats: [makeSeat({ hands, betChips: 25, activeHandId: null })],
                }),
                makePrivateState({ legalActions: legalActions({ canHit: true }) }),
            );

            expect(harness.session.getActivePlayerHandIndex()).toBe(0);
            expect(harness.session.getActivePlayerHandInfo()?.id).toBe(hands[0].handId);
            expect(harness.session.getPlayerHands().some((hand) => hand.canHit)).toBe(false);
            expect(harness.session.getCurrentBet()).toBe(stake);
            expect(harness.session.getOnlineTableView().seats[0]).toMatchObject({
                score: hands[0].score,
                betChips: stake,
                handCount: hands.length,
                isBusted: false,
            });
            harness.session.dispose();
        },
    );

    it("follows the hand being played and returns to the first once the turn passes on", async () => {
        const harness = await createSessionHarness();
        sendState(
            harness,
            makeSnapshot({
                phase: "PlayerTurns",
                actingSeatIndex: 0,
                actingHandId: "hand-2",
                seats: [makeSeat({ hands: [splitFirst, splitSecond], activeHandId: "hand-2" })],
            }),
            makePrivateState(),
        );
        expect(harness.session.getActivePlayerHandIndex()).toBe(1);

        sendEvent(harness.socket, {
            type: "phase_changed",
            seq: 2,
            tableId: "table-1",
            serverNowMs: 10_500,
            phase: "PlayerTurns",
            roundId: "round-1",
            roundNumber: 1,
            phaseDeadlineMs: 25_500,
            actingSeatIndex: 1,
            actingHandId: "neighbor-hand",
        });
        expect(harness.session.getActivePlayerHandIndex()).toBe(0);
        await harness.session.hit();
        expect(harness.socket.sent.some((sent) => sent.includes('"hit"'))).toBe(false);
        harness.session.dispose();
    });

    it("has no hand to show and reports the opening bet before any card is dealt", async () => {
        const harness = await createSessionHarness();
        sendState(
            harness,
            makeSnapshot({ phase: "Dealing", seats: [makeSeat({ hands: [], betChips: 25 })] }),
            makePrivateState(),
        );
        expect(harness.session.getActivePlayerHandIndex()).toBe(-1);
        expect(harness.session.getActivePlayerHandInfo()).toBeNull();
        expect(harness.session.getCurrentBet()).toBe(25);
        harness.session.dispose();
    });

    it("marks a split seat bust only when every hand busted and lists each result", async () => {
        const harness = await createSessionHarness();
        const lost = { ...splitSecond, result: GameResult.DealerWins };
        const won = { ...splitFirst, result: GameResult.PlayerWins };
        sendState(harness, makeSnapshot({ phase: "Settlement", seats: [makeSeat({ hands: [lost, won] })] }));
        expect(harness.session.getOnlineTableView().seats[0]).toMatchObject({
            isBusted: false,
            handResults: [GameResult.DealerWins, GameResult.PlayerWins],
        });

        sendState(harness, makeSnapshot({ phase: "Settlement", seats: [makeSeat({ hands: [lost, lost] })] }));
        expect(harness.session.getOnlineTableView().seats[0].isBusted).toBe(true);
        harness.session.dispose();
    });

    it("counts the chip-reset cooldown on the server's clock when the browser's is wrong", async () => {
        const harness = await createSessionHarness();
        const serverNow = harness.timers.now() + 3_600_000;
        sendState(
            harness,
            makeSnapshot({ serverNowMs: serverNow }),
            makePrivateState({ resetCooldownEndsAtMs: serverNow + 60_000 }),
        );
        expect(harness.session.getOnlineTableView().resetCooldownRemainingMs).toBe(60_000);
        harness.timers.advanceBy(45_000);
        expect(harness.session.getOnlineTableView().resetCooldownRemainingMs).toBe(15_000);
        harness.timers.advanceBy(45_000);
        expect(harness.session.getOnlineTableView().resetCooldownRemainingMs).toBe(0);
        harness.session.dispose();
    });
});

describe("OnlineTableSession incremental event patching", () => {
    it("patches phase_changed and clears the dealer for a new betting window", async () => {
        const harness = await createSessionHarness();
        sendState(
            harness,
            makeSnapshot({
                phase: "DealerTurn",
                dealer: {
                    cards: [faceUpCard("d1", Rank.Ten), faceUpCard("d2", Rank.Seven)],
                    visibleScore: 17,
                    visibleIsSoft: false,
                    holeCardRevealed: true,
                },
            }),
            makePrivateState(),
        );
        sendEvent(harness.socket, {
            type: "phase_changed",
            seq: 2,
            tableId: "table-1",
            serverNowMs: 10_500,
            phase: "Betting",
            roundId: "round-2",
            roundNumber: 2,
            phaseDeadlineMs: 25_500,
            actingSeatIndex: null,
            actingHandId: null,
        });
        expect(harness.session.getGameState()).toBe(GameState.Betting);
        expect(harness.session.getDealerHand()).toEqual([]);
        expect(harness.session.getDealerScore()).toBe(0);
        expect(harness.session.getOnlineTableView().phase).toBe("Betting");
        harness.session.dispose();
    });

    it("patches card_dealt and dealer_hole_revealed without exposing hidden cards", async () => {
        const harness = await createSessionHarness();
        sendState(
            harness,
            makeSnapshot({
                phase: "Dealing",
                seats: [
                    makeSeat({
                        hands: [makeHand({ handId: "hand-1", cards: [faceUpCard("p1", Rank.Ten)], score: 10 })],
                    }),
                ],
            }),
            makePrivateState(),
        );

        sendEvent(harness.socket, {
            type: "card_dealt",
            seq: 2,
            tableId: "table-1",
            serverNowMs: 10_200,
            seatIndex: null,
            handId: null,
            card: faceUpCard("d1", Rank.Ten),
        });
        expect(harness.session.getDealerHand()).toHaveLength(1);
        expect(harness.session.getDealerScore()).toBe(10);

        sendEvent(harness.socket, {
            type: "card_dealt",
            seq: 3,
            tableId: "table-1",
            serverNowMs: 10_300,
            seatIndex: null,
            handId: null,
            card: hiddenCard("d2"),
        });
        expect(harness.session.getDealerHand()).toHaveLength(1);
        expect(harness.session.getDealerScore()).toBe(10);

        sendEvent(harness.socket, {
            type: "card_dealt",
            seq: 4,
            tableId: "table-1",
            serverNowMs: 10_400,
            seatIndex: 0,
            handId: "hand-1",
            card: faceUpCard("p2", Rank.Seven),
        });
        expect(harness.session.getPlayerHands()[0].cards).toHaveLength(2);

        sendEvent(harness.socket, {
            type: "dealer_hole_revealed",
            seq: 5,
            tableId: "table-1",
            serverNowMs: 10_500,
            card: faceUpCard("d2", Rank.Ace, Suit.Hearts),
        });
        const dealerCards = harness.session.getDealerHand();
        expect(dealerCards).toHaveLength(2);
        expect(dealerCards[1].getRank()).toBe(Rank.Ace);
        expect(harness.session.getDealerScore()).toBe(21);
        expect(harness.session.getDealerFullScore()).toBe(21);
        harness.session.dispose();
    });

    it("patches hand_split into two hands with the shared stake", async () => {
        const harness = await createSessionHarness();
        sendState(
            harness,
            makeSnapshot({
                phase: "PlayerTurns",
                actingSeatIndex: 0,
                actingHandId: "hand-1",
                seats: [
                    makeSeat({
                        activeHandId: "hand-1",
                        hands: [
                            makeHand({
                                handId: "hand-1",
                                cards: [
                                    faceUpCard("c1", Rank.Eight, Suit.Hearts),
                                    faceUpCard("c2", Rank.Eight, Suit.Spades),
                                ],
                                betChips: 25,
                                score: 16,
                            }),
                        ],
                    }),
                ],
            }),
            makePrivateState({ legalActions: legalActions({ canSplit: true }) }),
        );
        sendEvent(harness.socket, {
            type: "hand_split",
            seq: 2,
            tableId: "table-1",
            serverNowMs: 10_200,
            seatIndex: 0,
            seatId: "seat-1",
            sourceHandId: "hand-1",
            newHandId: "hand-2",
            movedCard: faceUpCard("c2", Rank.Eight, Suit.Spades),
        });
        const hands = harness.session.getPlayerHands();
        expect(hands).toHaveLength(2);
        expect(hands[0].id).toBe("hand-1");
        expect(hands[0].cards).toHaveLength(1);
        expect(hands[0].isSplitHand).toBe(true);
        expect(hands[1].id).toBe("hand-2");
        expect(hands[1].bet).toBe(25);
        expect(hands[1].cards).toHaveLength(1);
        expect(hands[1].cards[0].getRank()).toBe(Rank.Eight);
        expect(hands[1].isSplitHand).toBe(true);
        harness.session.dispose();
    });

    it("patches hand_updated, round_settled and seat_updated", async () => {
        const harness = await createSessionHarness();
        sendState(
            harness,
            makeSnapshot({
                phase: "PlayerTurns",
                actingSeatIndex: 0,
                actingHandId: "hand-1",
                seats: [
                    makeSeat({
                        seatIndex: 0,
                        seatId: "seat-1",
                        activeHandId: "hand-1",
                        hands: [makeHand({ handId: "hand-1" })],
                    }),
                    makeSeat({
                        seatIndex: 1,
                        seatId: "seat-2",
                        label: "Seat 2",
                        betChips: 10,
                        hands: [makeHand({ handId: "hand-2", score: 15 })],
                    }),
                ],
            }),
            makePrivateState({ legalActions: legalActions({ canStand: true, canHit: true }) }),
        );

        sendEvent(harness.socket, {
            type: "hand_updated",
            seq: 2,
            tableId: "table-1",
            serverNowMs: 10_200,
            seatIndex: 0,
            seatId: "seat-1",
            hand: makeHand({
                handId: "hand-1",
                result: GameResult.PlayerWins,
                isResolved: true,
                payoutCents: 2500,
            }),
        });
        expect(harness.session.getPlayerHands()[0].result).toBe(GameResult.PlayerWins);
        expect(harness.session.getPlayerHands()[0].isResolved).toBe(true);
        expect(harness.session.getGameResult()).toBe(GameResult.PlayerWins);

        const settledSeat = makeSeat({
            seatIndex: 0,
            seatId: "seat-1",
            activeHandId: null,
            hands: [
                makeHand({
                    handId: "hand-1",
                    result: GameResult.PlayerWins,
                    isResolved: true,
                    payoutCents: 2500,
                }),
            ],
        });
        sendEvent(harness.socket, {
            type: "round_settled",
            seq: 3,
            tableId: "table-1",
            serverNowMs: 10_300,
            roundId: "round-1",
            roundNumber: 1,
            dealer: {
                cards: [faceUpCard("d1", Rank.Ten), faceUpCard("d2", Rank.Seven)],
                visibleScore: 17,
                visibleIsSoft: false,
                holeCardRevealed: true,
            },
            seats: [settledSeat],
        });
        expect(harness.session.getDealerScore()).toBe(17);
        expect(harness.session.getDealerHand()).toHaveLength(2);
        expect(harness.session.getPlayerHands()[0].result).toBe(GameResult.PlayerWins);

        sendEvent(harness.socket, {
            type: "phase_changed",
            seq: 4,
            tableId: "table-1",
            serverNowMs: 10_400,
            phase: "Settlement",
            roundId: "round-1",
            roundNumber: 1,
            phaseDeadlineMs: null,
            actingSeatIndex: null,
            actingHandId: null,
        });
        expect(harness.session.getGameState()).toBe(GameState.GameOver);
        expect(harness.session.getOnlineTableView().phase).toBe("Settlement");

        sendEvent(harness.socket, {
            type: "seat_updated",
            seq: 5,
            tableId: "table-1",
            serverNowMs: 10_500,
            seat: makeSeat({
                seatIndex: 1,
                seatId: "seat-2",
                label: "Seat 2",
                betChips: 20,
                passedThisRound: true,
                hands: [makeHand({ handId: "hand-2", betChips: 20, score: 19 })],
            }),
        });
        let viewSeat = harness.session.getOnlineTableView().seats.find((seat) => seat.seatIndex === 1);
        expect(viewSeat).toMatchObject({
            label: "Seat 2",
            betChips: 20,
            passedThisRound: true,
            score: 19,
        });

        sendEvent(harness.socket, {
            type: "seat_updated",
            seq: 6,
            tableId: "table-1",
            serverNowMs: 10_600,
            seat: makeSeat({
                seatIndex: 1,
                seatId: "seat-2",
                label: "Seat 2",
                status: "empty",
                hands: [],
            }),
        });
        viewSeat = harness.session.getOnlineTableView().seats.find((seat) => seat.seatIndex === 1);
        expect(viewSeat).toBeUndefined();
        expect(harness.session.getOnlineTableView().seats).toHaveLength(1);
        harness.session.dispose();
    });
});

describe("OnlineTableSession dispose", () => {
    it("unsubscribes from client snapshot and event updates", async () => {
        const harness = await createSessionHarness();
        sendState(harness, makeSnapshot({ phase: "Betting" }), makePrivateState());
        expect(harness.session.getGameState()).toBe(GameState.Betting);
        harness.session.dispose();
        harness.socket.receive({ type: "snapshot", snapshot: makeSnapshot({ phase: "Settlement", seq: 2 }) });
        expect(harness.session.getGameState()).toBe(GameState.Betting);
        harness.socket.receive({
            type: "event",
            event: {
                type: "phase_changed",
                seq: 3,
                tableId: "table-1",
                serverNowMs: 10_500,
                phase: "Dealing",
                roundId: "round-2",
                roundNumber: 2,
                phaseDeadlineMs: null,
                actingSeatIndex: null,
                actingHandId: null,
            },
        });
        expect(harness.session.getGameState()).toBe(GameState.Betting);
        harness.client.disconnect();
    });
});
