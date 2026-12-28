import type { AddressInfo } from "node:net";
import { WebSocket, WebSocketServer } from "ws";
import { GameResult } from "../../../DamnSimple-Blackjack/src/game/GameState";
import { DEFAULT_RULES_CONFIG } from "../../../DamnSimple-Blackjack/src/game/rules/RulesConfig";
import {
    ClientMessage,
    LegalActions,
    PROTOCOL_VERSION,
    PrivatePlayerState,
    PublicHandView,
    PublicSeatView,
    PublicTableSnapshot,
    ServerMessage,
} from "../../../DamnSimple-Blackjack/src/multiplayer/Protocol";
import { BlackjackBot } from "../../scripts/loadtest/BlackjackBot";
import { BotStats, LoadBot } from "../../scripts/loadtest/LoadBot";

const BALANCE_CENTS = 100_000;
const NO_ACTIONS: LegalActions = {
    canBet: false,
    canPass: false,
    canSameBet: false,
    canHit: false,
    canStand: false,
    canDouble: false,
    canSplit: false,
    canTakeInsurance: false,
    canDeclineInsurance: false,
    canLeave: true,
    leaveRequiresWarning: false,
    canResetChips: false,
};
const MAY_BET: Partial<LegalActions> = { canBet: true, canPass: true };

function hand(overrides: Partial<PublicHandView> = {}): PublicHandView {
    return {
        handId: "h-1",
        cards: [],
        betChips: 10,
        score: 12,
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

function seat(overrides: Partial<PublicSeatView> = {}): PublicSeatView {
    return {
        seatIndex: 0,
        seatId: "s-1",
        label: "Seat 1",
        status: "occupied",
        isSittingOut: false,
        hasBetThisRound: true,
        passedThisRound: false,
        betChips: 10,
        insuranceCents: 0,
        insuranceDecision: "ineligible",
        insurancePayoutCents: null,
        hands: [hand()],
        activeHandId: null,
        ...overrides,
    };
}

function snapshot(overrides: Partial<PublicTableSnapshot> = {}): ServerMessage {
    return {
        type: "snapshot",
        snapshot: {
            protocolVersion: PROTOCOL_VERSION,
            tableId: "table-1",
            maxSeats: 7,
            seq: 1,
            phase: "Betting",
            roundId: "r-1",
            roundNumber: 1,
            shoeCardsRemaining: 300,
            rules: DEFAULT_RULES_CONFIG,
            dealer: { cards: [], visibleScore: 0, visibleIsSoft: false, holeCardRevealed: false },
            seats: [seat()],
            actingSeatIndex: 0,
            actingHandId: "h-1",
            phaseDeadlineMs: null,
            serverNowMs: 0,
            ...overrides,
        },
    };
}

function privateState(legal: Partial<LegalActions>, overrides: Partial<PrivatePlayerState> = {}): ServerMessage {
    return {
        type: "private_state",
        state: {
            guestId: "guest",
            tableId: "table-1",
            seatIndex: 0,
            seatId: "s-1",
            balanceCents: BALANCE_CENTS,
            lastBetChips: 0,
            betDecisionId: "d-1",
            legalActions: { ...NO_ACTIONS, ...legal },
            resetCooldownEndsAtMs: null,
            hasRecoveryCode: false,
            ...overrides,
        },
    };
}

const WELCOME: ServerMessage = {
    type: "welcome",
    protocolVersion: PROTOCOL_VERSION,
    guestId: "guest",
    tableId: "table-1",
    serverNowMs: 0,
};

type Reply = (message: ClientMessage, send: (reply: ServerMessage) => void, socket: WebSocket) => void;

describe("LoadBot", () => {
    let server: WebSocketServer;
    let stats: BotStats;
    let received: ClientMessage[];
    let connections: number;

    beforeEach(async () => {
        server = new WebSocketServer({ port: 0, host: "127.0.0.1" });
        await new Promise<void>((resolve) => server.once("listening", resolve));
        stats = new BotStats();
        received = [];
        connections = 0;
    });

    afterEach(async () => {
        jest.restoreAllMocks();
        for (const client of server.clients) {
            client.terminate();
        }
        await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    /** Answers every message the bot sends, with `connections` telling a reconnect apart. */
    function script(reply: Reply): void {
        server.on("connection", (socket) => {
            connections += 1;
            const send = (message: ServerMessage): void => socket.send(JSON.stringify(message));
            socket.on("message", (data) => {
                const message = JSON.parse(String(data)) as ClientMessage;
                received.push(message);
                reply(message, send, socket);
            });
        });
    }

    /** Seats the bot in the given state, then hands every later message to `onAction`. */
    function scriptSeated(legal: Partial<LegalActions>, onAction: Reply): void {
        script((message, send, socket) => {
            if (message.type === "hello") {
                [WELCOME, snapshot(), privateState(legal)].forEach(send);
            } else {
                onAction(message, send, socket);
            }
        });
    }

    function ack(message: ClientMessage): ServerMessage {
        const requestId = "requestId" in message ? message.requestId : "";
        return { type: "action_ack", requestId, seq: 2, serverNowMs: 0 };
    }

    function createBot(disconnectRate = 0): LoadBot {
        const { port } = server.address() as AddressInfo;
        return new BlackjackBot({
            name: "bot",
            game: "blackjack",
            endpoint: { httpUrl: `http://127.0.0.1:${port}`, origin: "http://localhost:5555" },
            session: { guestId: "guest", cookieHeader: "dsb_session=x" },
            stats,
            rounds: 1,
            disconnectRate,
            speed: 100,
        });
    }

    it("reports a full server as busy", async () => {
        script((_message, send, socket) => {
            send({ type: "table_busy", message: "Every table is busy.", serverNowMs: 0 });
            socket.close(4003);
        });
        await expect(createBot().join()).resolves.toBe("busy");
    });

    it("fails when the server speaks another protocol version", async () => {
        script((_message, send) =>
            send({ type: "version_mismatch", serverProtocolVersion: 2, clientProtocolVersion: 1, serverNowMs: 0 }),
        );
        await expect(createBot().join()).rejects.toThrow("received version_mismatch");
    });

    it("never connects once it was aborted", async () => {
        scriptSeated(MAY_BET, () => undefined);
        const bot = createBot();
        bot.abort();
        await expect(bot.join()).rejects.toThrow("aborted");
        expect(connections).toBe(0);
    });

    it("fails when nothing is listening", async () => {
        const bot = createBot();
        await new Promise<void>((resolve) => server.close(() => resolve()));
        await expect(bot.join()).rejects.toThrow("socket error");
    });

    it("fails when the server drops it mid-round, and stays failed", async () => {
        scriptSeated(MAY_BET, (_message, _send, socket) => socket.close(1011));
        const bot = createBot();
        await bot.join();
        await expect(bot.play()).rejects.toThrow("closed unexpectedly with code 1011");
        await expect(bot.play()).rejects.toThrow("closed unexpectedly with code 1011");
    });

    it("asks for fresh state after a refusal and gives up when it never stops", async () => {
        scriptSeated(MAY_BET, (message, send) => {
            if (message.type === "request_snapshot") {
                [snapshot(), privateState(MAY_BET)].forEach(send);
            } else {
                send({ type: "action_error", requestId: null, code: "RATE_LIMITED", message: "Slow", serverNowMs: 0 });
            }
        });
        const bot = createBot();
        await bot.join();
        await expect(bot.play()).rejects.toThrow("place_bet was refused: RATE_LIMITED");
        expect(stats.actionErrors.get("RATE_LIMITED")).toBe(11);
        expect(received.filter((message) => message.type === "request_snapshot")).toHaveLength(10);
    });

    it("stops early when it cannot afford the minimum bet", async () => {
        scriptSeated({ canPass: true }, () => undefined);
        const bot = createBot();
        await bot.join();
        await bot.play();
        expect(stats.wentBroke).toBe(1);
    });

    it.each<[ClientMessage["type"], number, Partial<LegalActions>]>([
        ["take_insurance", 0, { canTakeInsurance: true, canDeclineInsurance: true }],
        ["decline_insurance", 0.9, { canTakeInsurance: true, canDeclineInsurance: true }],
        ["split", 0, { canStand: true, canHit: true, canDouble: true, canSplit: true }],
        ["double_down", 0, { canStand: true, canHit: true, canDouble: true }],
        ["hit", 0.9, { canStand: true, canHit: true, canDouble: true, canSplit: true }],
        ["stand", 0.9, { canStand: true }],
    ])("can choose to %s", async (type, random, legal) => {
        jest.spyOn(Math, "random").mockReturnValue(random);
        const acted = new Promise<ClientMessage>((resolve) => scriptSeated(legal, (message) => resolve(message)));
        const bot = createBot();
        await bot.join();
        const played = bot.play();
        await expect(acted).resolves.toMatchObject({ type, roundId: "r-1", seatId: "s-1", handId: "h-1" });
        bot.abort();
        void played;
    });

    it.each([
        ["accepts", 0, 0],
        ["records", 1, 1],
    ])("%s a balance that is %d cents off after settlement", async (_verb, drift, mismatches) => {
        scriptSeated(MAY_BET, (message, send) => {
            send(ack(message));
            const settledSeat = seat({
                hands: [hand({ payoutCents: 2000 })],
                insuranceCents: 500,
                insurancePayoutCents: 0,
            });
            send({
                type: "event",
                event: {
                    type: "round_settled",
                    seq: 3,
                    tableId: "table-1",
                    serverNowMs: 0,
                    roundId: "r-1",
                    roundNumber: 1,
                    dealer: { cards: [], visibleScore: 20, visibleIsSoft: false, holeCardRevealed: true },
                    seats: [settledSeat],
                },
            });
            // Paid $20 on a stake of $10, minus $5 of lost insurance.
            send(privateState({}, { balanceCents: BALANCE_CENTS + 500 + drift }));
        });
        const bot = createBot();
        await bot.join();
        await bot.play();
        expect(stats.settlements).toEqual([{ guestId: "guest", tableId: "table-1", roundId: "r-1", netCents: 500 }]);
        expect(stats.balanceMismatches).toHaveLength(mismatches);
    });

    describe("after losing its connection", () => {
        /** Drops the bot right after its bet and seats it as given when it returns. */
        function scriptReturn(returning: ServerMessage[]): void {
            jest.spyOn(Math, "random").mockReturnValue(0);
            script((message, send) => {
                if (message.type === "hello") {
                    (connections === 1 ? [WELCOME, snapshot(), privateState(MAY_BET)] : returning).forEach(send);
                } else {
                    send(ack(message));
                }
            });
        }

        it("counts a round that settled while it was away", async () => {
            scriptReturn([WELCOME, snapshot({ roundId: "r-2" }), privateState(MAY_BET)]);
            const bot = createBot(1);
            await bot.join();
            await bot.play();
            expect(stats).toMatchObject({ disconnects: 1, reconnects: 1, missedSettlements: 1 });
        });

        it("fails when its seat is gone", async () => {
            scriptReturn([WELCOME, snapshot(), privateState(MAY_BET, { seatId: "s-2" })]);
            const bot = createBot(1);
            await bot.join();
            await expect(bot.play()).rejects.toThrow("lost seat table-1/s-1");
        });

        it("fails when the server has no room for it any more", async () => {
            scriptReturn([{ type: "table_busy", message: "Every table is busy.", serverNowMs: 0 }]);
            const bot = createBot(1);
            await bot.join();
            await expect(bot.play()).rejects.toThrow("server is full while reconnecting");
        });
    });
});
