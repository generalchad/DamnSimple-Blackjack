import { join } from "node:path";
import { Rank, Suit } from "../../../DamnSimple-Blackjack/src/game/Card";
import { ServerMessage } from "../../../DamnSimple-Blackjack/src/multiplayer/Protocol";
import { loadConfig } from "../config";
import { RunningServer, startMultiplayerServer } from "../index";
import { RedactedLogger } from "../RedactedLogger";
import { CLOSE_SESSION_REPLACED } from "../ws/TableActor";
import {
    bootstrapGuest,
    createTempDir,
    fixedShoe,
    GuestSession,
    JoinedClient,
    joinClient,
    placeBetMessage,
    removeTempDir,
    requestSnapshot,
    serverBaseUrl,
    startTestServer,
    TestClient,
    TEST_ORIGIN,
    waitForPhaseEvent,
    waitForRequestAck,
} from "./e2eHelpers";

jest.setTimeout(15_000);

const BET_CHIPS = 20;
const BET_HALF_CHIPS = BET_CHIPS * 2;
const STARTING_HALF_CHIPS = 2_000;
const SCENARIO1_DRAWS = ["10s", "2h", "Kd", "9c", "3s", "Qd", "5h"];
const CORRECTNESS_DRAWS = ["10s", "Ah", "6c", "Ad", "Kh", "5c", "9d"];

let tempDir: string;
let dbPath: string;
let servers: RunningServer[];
let clients: TestClient[];

beforeEach(() => {
    tempDir = createTempDir();
    dbPath = join(tempDir, "multiplayer.sqlite");
    servers = [];
    clients = [];
});

function terminateClients(): void {
    for (const client of clients) {
        client.terminate();
    }
}

afterEach(async () => {
    terminateClients();
    for (const server of [...servers].reverse()) {
        await server.shutdown();
    }
    removeTempDir(tempDir);
});

async function connect(server: RunningServer, session: GuestSession): Promise<JoinedClient> {
    const client = await TestClient.connect({
        port: server.port,
        cookieHeader: session.cookieHeader,
        origin: TEST_ORIGIN,
    });
    clients.push(client);
    return joinClient(client);
}

function eventSeqs(client: TestClient): number[] {
    return client.messages
        .filter((message): message is Extract<ServerMessage, { type: "event" }> => message.type === "event")
        .map((message) => message.event.seq);
}

interface CorrectnessRoundStart {
    readonly joined1: JoinedClient;
    readonly joined2: JoinedClient;
    readonly roundId: string;
    readonly handId: string;
    readonly snapshot: Extract<ServerMessage, { type: "snapshot" }>["snapshot"];
}

async function startCorrectnessRoundToInsurance(
    server: RunningServer,
    session1: GuestSession,
    session2: GuestSession,
): Promise<CorrectnessRoundStart> {
    const joined1 = await connect(server, session1);
    const joined2 = await connect(server, session2);
    const client1 = joined1.client;
    const client2 = joined2.client;

    client1.send(placeBetMessage(joined1, BET_CHIPS, "correct-bet-1"));
    await waitForRequestAck(client1, "correct-bet-1");
    client2.send(placeBetMessage(joined2, BET_CHIPS, "correct-bet-2"));
    await waitForRequestAck(client2, "correct-bet-2");

    await waitForPhaseEvent(client2, "Insurance", 4_000);
    const snapshot = await requestSnapshot(client2);
    const seat2 = snapshot.seats.find((seat) => seat.seatId === joined2.privateState.seatId);
    if (seat2 === undefined) {
        throw new Error("Guest 2 seat is missing from the snapshot.");
    }
    const handId = seat2.hands[0].handId;
    const insuranceRequestId = "correct-insurance";
    const insuranceMark = client2.mark();
    client2.send({
        type: "take_insurance",
        requestId: insuranceRequestId,
        roundId: snapshot.roundId,
        seatId: joined2.privateState.seatId,
        handId,
    });
    await waitForRequestAck(client2, insuranceRequestId, 5_000, insuranceMark);
    return { joined1, joined2, roundId: snapshot.roundId, handId, snapshot };
}

describe("multiplayer server end to end", () => {
    it("plays a two-player hand and settles exact balances with consecutive event sequence numbers", async () => {
        const server = await startTestServer(dbPath, { createShoe: () => fixedShoe(SCENARIO1_DRAWS) });
        servers.push(server);
        const baseUrl = serverBaseUrl(server.port);
        const session1 = await bootstrapGuest(baseUrl);
        const session2 = await bootstrapGuest(baseUrl);
        const joined1 = await connect(server, session1);
        const joined2 = await connect(server, session2);
        const client1 = joined1.client;
        const client2 = joined2.client;

        expect(joined1.snapshot.tableId).toBe(joined2.snapshot.tableId);
        expect(joined1.snapshot.phase).toBe("Betting");

        client1.send(placeBetMessage(joined1, BET_CHIPS, "e2e-bet-1"));
        await waitForRequestAck(client1, "e2e-bet-1");
        client2.send(placeBetMessage(joined2, BET_CHIPS, "e2e-bet-2"));
        await waitForRequestAck(client2, "e2e-bet-2");

        await waitForPhaseEvent(client1, "PlayerTurns", 4_000);
        const dealt = await requestSnapshot(client1);
        const seat1 = dealt.seats.find((seat) => seat.seatId === joined1.privateState.seatId);
        const seat2 = dealt.seats.find((seat) => seat.seatId === joined2.privateState.seatId);
        if (seat1 === undefined || seat2 === undefined) {
            throw new Error("A bettor seat is missing from the snapshot.");
        }
        expect(dealt.actingSeatIndex).toBe(seat1.seatIndex);

        const hand1 = seat1.hands[0].handId;
        const hitMark = client1.mark();
        client1.send({
            type: "hit",
            requestId: "e2e-hit-1",
            roundId: dealt.roundId,
            seatId: joined1.privateState.seatId,
            handId: hand1,
        });
        await waitForRequestAck(client1, "e2e-hit-1", 5_000, hitMark);

        const stand1Mark = client1.mark();
        client1.send({
            type: "stand",
            requestId: "e2e-stand-1",
            roundId: dealt.roundId,
            seatId: joined1.privateState.seatId,
            handId: hand1,
        });
        await waitForRequestAck(client1, "e2e-stand-1", 5_000, stand1Mark);

        const stand2Mark = client2.mark();
        client2.send({
            type: "stand",
            requestId: "e2e-stand-2",
            roundId: dealt.roundId,
            seatId: joined2.privateState.seatId,
            handId: seat2.hands[0].handId,
        });
        await waitForRequestAck(client2, "e2e-stand-2", 5_000, stand2Mark);

        await client1.waitForType("event", (message) => message.event.type === "round_settled");
        await client2.waitForType("event", (message) => message.event.type === "round_settled");

        expect(server.guests.getGuest(session1.guestId)?.balanceHalfChips).toBe(STARTING_HALF_CHIPS - BET_HALF_CHIPS);
        expect(server.guests.getGuest(session2.guestId)?.balanceHalfChips).toBe(
            STARTING_HALF_CHIPS - BET_HALF_CHIPS + 2 * BET_HALF_CHIPS,
        );

        for (const client of [client1, client2]) {
            const seqs = eventSeqs(client);
            expect(seqs.length).toBeGreaterThan(0);
            for (let index = 1; index < seqs.length; index += 1) {
                expect(seqs[index]).toBe(seqs[index - 1] + 1);
            }
        }
    });

    it("opens a second table for the eighth guest and fills a first-table vacancy with the ninth", async () => {
        const server = await startTestServer(dbPath);
        servers.push(server);
        const baseUrl = serverBaseUrl(server.port);
        const sessions: GuestSession[] = [];
        for (let index = 0; index < 8; index += 1) {
            sessions.push(await bootstrapGuest(baseUrl));
        }
        const joined: JoinedClient[] = [];
        for (const session of sessions) {
            joined.push(await connect(server, session));
        }

        const firstTableId = joined[0].welcome.tableId;
        expect(firstTableId).toBe("table-1");
        for (let index = 0; index < 7; index += 1) {
            expect(joined[index].welcome.tableId).toBe(firstTableId);
        }
        expect(joined[7].welcome.tableId).toBe("table-2");

        const leaver = joined[0];
        const leaveRequestId = "leave-first-table";
        const leaveMark = leaver.client.mark();
        leaver.client.send({
            type: "leave_table",
            requestId: leaveRequestId,
            roundId: leaver.snapshot.roundId,
            seatId: leaver.privateState.seatId,
        });
        await waitForRequestAck(leaver.client, leaveRequestId, 5_000, leaveMark);
        const leaveClosed = await leaver.client.waitForClose();
        expect(leaveClosed.code).toBe(1000);
        expect(leaveClosed.reason).toBe("left_table");

        const ninthSession = await bootstrapGuest(baseUrl);
        const ninth = await connect(server, ninthSession);
        expect(ninth.welcome.tableId).toBe(firstTableId);

        const firstTable = server.registry.tables.get(firstTableId);
        const secondTable = server.registry.tables.get(joined[7].welcome.tableId);
        expect(firstTable?.seats.filter((seat) => seat.seatId !== null)).toHaveLength(7);
        expect(secondTable?.seats.filter((seat) => seat.seatId !== null)).toHaveLength(1);
    });

    it("replaces the old socket when the same guest opens a second tab", async () => {
        const server = await startTestServer(dbPath);
        servers.push(server);
        const session = await bootstrapGuest(serverBaseUrl(server.port));
        const first = await connect(server, session);
        const secondClient = await TestClient.connect({
            port: server.port,
            cookieHeader: session.cookieHeader,
            origin: TEST_ORIGIN,
        });
        clients.push(secondClient);
        const second = await joinClient(secondClient);

        await first.client.waitForType("session_replaced");
        const firstClosed = await first.client.waitForClose();
        expect(firstClosed.code).toBe(CLOSE_SESSION_REPLACED);
        expect(second.snapshot.phase).toBe("Betting");

        const betMark = second.client.mark();
        second.client.send(placeBetMessage(second, BET_CHIPS, "second-tab-bet"));
        await waitForRequestAck(second.client, "second-tab-bet", 5_000, betMark);
        expect(server.guests.getGuest(session.guestId)?.balanceHalfChips).toBe(STARTING_HALF_CHIPS - BET_HALF_CHIPS);
    });

    it("runs the documented correctness scenario and replays a duplicate double_down ack", async () => {
        const server = await startTestServer(dbPath, { createShoe: () => fixedShoe(CORRECTNESS_DRAWS) });
        servers.push(server);
        const baseUrl = serverBaseUrl(server.port);
        const session1 = await bootstrapGuest(baseUrl);
        const session2 = await bootstrapGuest(baseUrl);
        const { joined2, roundId, handId } = await startCorrectnessRoundToInsurance(server, session1, session2);
        const client2 = joined2.client;
        const seat2Id = joined2.privateState.seatId;

        const doubleMessage = {
            type: "double_down" as const,
            requestId: "correct-double",
            roundId,
            seatId: seat2Id,
            handId,
        };
        const doubleMark = client2.mark();
        client2.send(doubleMessage);
        const firstAck = await waitForRequestAck(client2, doubleMessage.requestId, 5_000, doubleMark);
        await client2.waitForType("event", (message) => message.event.type === "round_settled");
        await waitForPhaseEvent(client2, "Settlement");
        const settlementPhaseIndex = client2.messages.findIndex(
            (message) =>
                message.type === "event" &&
                message.event.type === "phase_changed" &&
                message.event.phase === "Settlement",
        );
        await client2.waitForType("private_state", () => true, 5_000, settlementPhaseIndex + 1);

        expect(server.guests.getGuest(session1.guestId)?.balanceHalfChips).toBe(2_000);
        expect(server.guests.getGuest(session2.guestId)?.balanceHalfChips).toBe(1_960);

        const retryMark = client2.mark();
        client2.send(doubleMessage);
        const retryAck = await waitForRequestAck(client2, doubleMessage.requestId, 5_000, retryMark);

        // The replay is read from the same commit; only the stored server clock can differ by a tick.
        expect(retryAck).toEqual({ ...firstAck, serverNowMs: expect.any(Number) });
        expect(client2.messages.slice(retryMark).map((message) => message.type)).toEqual(["action_ack"]);
        expect(server.guests.getGuest(session1.guestId)?.balanceHalfChips).toBe(2_000);
        expect(server.guests.getGuest(session2.guestId)?.balanceHalfChips).toBe(1_960);
    });

    it("restores the shoe and finishes the hand after a restart just after insurance", async () => {
        const server1 = await startTestServer(dbPath, { createShoe: () => fixedShoe(CORRECTNESS_DRAWS) });
        servers.push(server1);
        const baseUrl1 = serverBaseUrl(server1.port);
        const session1 = await bootstrapGuest(baseUrl1);
        const session2 = await bootstrapGuest(baseUrl1);
        const start = await startCorrectnessRoundToInsurance(server1, session1, session2);
        const shoeBeforeRestart = start.snapshot.shoeCardsRemaining;
        expect(shoeBeforeRestart).toBe(121);
        terminateClients();
        await server1.shutdown();

        const server2 = await startTestServer(dbPath, { createShoe: () => fixedShoe(CORRECTNESS_DRAWS) });
        servers.push(server2);
        const reconnected1 = await connect(server2, session1);
        const reconnected2 = await connect(server2, session2);

        expect(reconnected1.snapshot.roundId).toBe(start.roundId);
        expect(reconnected1.snapshot.phase).toBe("PlayerTurns");
        expect(reconnected2.snapshot.phase).toBe("PlayerTurns");
        expect(reconnected2.snapshot.shoeCardsRemaining).toBe(shoeBeforeRestart);
        const seat2 = reconnected2.snapshot.seats.find((seat) => seat.seatId === reconnected2.privateState.seatId);
        if (seat2 === undefined) {
            throw new Error("Guest 2 seat is missing after restart.");
        }
        expect(seat2.hands[0].handId).toBe(start.handId);

        const doubleRequestId = "double-after-restart";
        const doubleMark = reconnected2.client.mark();
        reconnected2.client.send({
            type: "double_down",
            requestId: doubleRequestId,
            roundId: start.roundId,
            seatId: reconnected2.privateState.seatId,
            handId: start.handId,
        });
        await waitForRequestAck(reconnected2.client, doubleRequestId, 5_000, doubleMark);
        await reconnected2.client.waitForType("event", (message) => message.event.type === "round_settled");

        const settled = await requestSnapshot(reconnected2.client);
        expect(settled.phase).toBe("Settlement");
        expect(settled.shoeCardsRemaining).toBe(shoeBeforeRestart - 1);
        const settledSeat2 = settled.seats.find((seat) => seat.seatId === reconnected2.privateState.seatId);
        if (settledSeat2 === undefined) {
            throw new Error("Guest 2 seat is missing after settlement.");
        }
        expect(settledSeat2.hands[0].cards).toHaveLength(3);
        expect(settledSeat2.hands[0].cards[2]).toMatchObject({
            kind: "faceUp",
            rank: Rank.Nine,
            suit: Suit.Diamonds,
        });
        expect(settled.dealer.cards).toMatchObject([
            { kind: "faceUp", rank: Rank.Ten, suit: Suit.Spades },
            { kind: "faceUp", rank: Rank.Ace, suit: Suit.Diamonds },
        ]);
        expect(server2.guests.getGuest(session1.guestId)?.balanceHalfChips).toBe(2_000);
        expect(server2.guests.getGuest(session2.guestId)?.balanceHalfChips).toBe(1_960);
    });

    it("settles new bets after the last table retires and the service restarts", async () => {
        // A single table arms one deadline at a time. Advance it without faking socket timers.
        let now = Date.now();
        let pending: { fire: () => void; due: number } | undefined;
        const advanceDeadline = (): void => {
            if (!pending) throw new Error("Expected a scheduled table deadline.");
            now = pending.due;
            pending.fire();
        };
        const start = async (): Promise<RunningServer> => {
            const server = await startMultiplayerServer({
                config: loadConfig({ NODE_ENV: "test", DB_PATH: dbPath, ALLOWED_ORIGINS: TEST_ORIGIN }),
                port: 0,
                logger: new RedactedLogger("error", () => undefined),
                createShoe: () => fixedShoe(["10s", "Ah", "9c", "Kd"]),
                now: () => now,
                scheduler: {
                    set(fire, delayMs) {
                        pending = { fire, due: now + delayMs };
                        return pending;
                    },
                    clear(handle) {
                        if (pending === handle) pending = undefined;
                    },
                },
            });
            servers.push(server);
            return server;
        };
        const first = await start();
        const session = await bootstrapGuest(serverBaseUrl(first.port));
        const playNatural = async (server: RunningServer, expectedTableId: string): Promise<JoinedClient> => {
            const joined = await connect(server, session);
            expect(joined.snapshot.tableId).toBe(expectedTableId);
            const requestId = `bet-${expectedTableId}`;
            joined.client.send(placeBetMessage(joined, BET_CHIPS, requestId));
            await waitForRequestAck(joined.client, requestId);
            advanceDeadline();
            await joined.client.waitForType("event", (message) => message.event.type === "round_settled");
            return joined;
        };

        const before = await playNatural(first, "table-1");
        const winnings = (BET_HALF_CHIPS * 3) / 2;
        expect(first.guests.getGuest(session.guestId)?.balanceHalfChips).toBe(STARTING_HALF_CHIPS + winnings);
        before.client.send({
            type: "leave_table",
            requestId: "leave-after-natural",
            roundId: before.snapshot.roundId,
            seatId: before.privateState.seatId,
        });
        await waitForRequestAck(before.client, "leave-after-natural");
        expect((await before.client.waitForClose()).reason).toBe("left_table");
        advanceDeadline();
        expect(first.registry.tables.size).toBe(0);
        expect(first.database.connection.prepare("SELECT table_id FROM tables").all()).toEqual([]);
        await first.shutdown();

        const second = await start();
        await playNatural(second, "table-2");
        expect(second.guests.getGuest(session.guestId)?.balanceHalfChips).toBe(STARTING_HALF_CHIPS + 2 * winnings);
        const history = second.database.connection.prepare(
            "SELECT table_id, SUM(delta_half_chips) AS net FROM ledger_entries GROUP BY table_id ORDER BY table_id",
        );
        expect(history.all()).toEqual([
            { table_id: "table-1", net: winnings },
            { table_id: "table-2", net: winnings },
        ]);
    });

    it("keeps exact post-settlement balances after a restart and leaves the table between rounds", async () => {
        const server1 = await startTestServer(dbPath, { createShoe: () => fixedShoe(CORRECTNESS_DRAWS) });
        servers.push(server1);
        const baseUrl1 = serverBaseUrl(server1.port);
        const session1 = await bootstrapGuest(baseUrl1);
        const session2 = await bootstrapGuest(baseUrl1);
        const start = await startCorrectnessRoundToInsurance(server1, session1, session2);
        const doubleRequestId = "double-before-restart";
        const doubleMark = start.joined2.client.mark();
        start.joined2.client.send({
            type: "double_down",
            requestId: doubleRequestId,
            roundId: start.roundId,
            seatId: start.joined2.privateState.seatId,
            handId: start.handId,
        });
        await waitForRequestAck(start.joined2.client, doubleRequestId, 5_000, doubleMark);
        await start.joined2.client.waitForType("event", (message) => message.event.type === "round_settled");
        expect(server1.guests.getGuest(session1.guestId)?.balanceHalfChips).toBe(2_000);
        expect(server1.guests.getGuest(session2.guestId)?.balanceHalfChips).toBe(1_960);
        terminateClients();
        await server1.shutdown();

        const server2 = await startTestServer(dbPath, { createShoe: () => fixedShoe(CORRECTNESS_DRAWS) });
        servers.push(server2);
        const reconnected1 = await connect(server2, session1);
        const reconnected2 = await connect(server2, session2);

        expect(["Settlement", "Betting"]).toContain(reconnected1.snapshot.phase);
        expect(["Settlement", "Betting"]).toContain(reconnected2.snapshot.phase);
        expect(reconnected1.snapshot.actingSeatIndex).toBeNull();
        expect(reconnected1.snapshot.roundId).toBe(start.roundId);
        expect(reconnected1.privateState.balanceHalfChips).toBe(2_000);
        expect(reconnected2.privateState.balanceHalfChips).toBe(1_960);
        expect(server2.guests.getGuest(session1.guestId)?.balanceHalfChips).toBe(2_000);
        expect(server2.guests.getGuest(session2.guestId)?.balanceHalfChips).toBe(1_960);
    });
});
