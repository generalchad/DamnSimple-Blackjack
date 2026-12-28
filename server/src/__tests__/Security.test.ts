import { join } from "node:path";
import { WebSocket } from "ws";
import { Rank, Suit } from "../../../DamnSimple-Blackjack/src/game/Card";
import {
    CLOSE_SESSION_REPLACED,
    PROTOCOL_VERSION,
    ServerMessage,
} from "../../../DamnSimple-Blackjack/src/multiplayer/Protocol";
import { findSeatByGuest } from "../../../DamnSimple-Blackjack/src/multiplayer/TableEngine";
import type { TableRecord } from "../../../DamnSimple-Blackjack/src/multiplayer/TableTypes";
import { loadConfig } from "../config";
import { RunningServer, startMultiplayerServer } from "../index";
import { RedactedLogger } from "../RedactedLogger";
import { CLOSE_VERSION_MISMATCH } from "../ws/TableActor";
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
    serverWsUrl,
    startTestServer,
    TestClient,
    TEST_ORIGIN,
    waitForPhaseEvent,
    waitForRequestAck,
    waitUntil,
} from "./e2eHelpers";

jest.setTimeout(15_000);

const BET_CHIPS = 20;
const STARTING_CENTS = 100_000;

let tempDir: string;
let dbPath: string;
let servers: RunningServer[];
let clients: TestClient[];

beforeEach(() => {
    tempDir = createTempDir();
    dbPath = join(tempDir, "security.sqlite");
    servers = [];
    clients = [];
});

afterEach(async () => {
    for (const client of clients) {
        client.terminate();
    }
    for (const server of [...servers].reverse()) {
        await server.shutdown();
    }
    removeTempDir(tempDir);
});

async function connect(
    server: RunningServer,
    session: GuestSession,
    options: { readonly autoPong?: boolean | undefined } = {},
): Promise<JoinedClient> {
    const client = await TestClient.connect({
        port: server.port,
        cookieHeader: session.cookieHeader,
        origin: TEST_ORIGIN,
        autoPong: options.autoPong,
    });
    clients.push(client);
    return joinClient(client);
}

interface UpgradeAttempt {
    readonly status: number | null;
}

function attemptUpgrade(port: number, headers: Record<string, string>): Promise<UpgradeAttempt> {
    return new Promise((resolve) => {
        const socket = new WebSocket(serverWsUrl(port), { headers });
        let settled = false;
        const finish = (status: number | null): void => {
            if (settled) {
                return;
            }
            settled = true;
            clearTimeout(timer);
            socket.removeAllListeners();
            socket.on("error", () => undefined);
            socket.terminate();
            resolve({ status });
        };
        const timer = setTimeout(() => finish(null), 3_000);
        socket.on("unexpected-response", (_request, response) => {
            response.resume();
            finish(response.statusCode ?? null);
        });
        socket.on("open", () => finish(101));
        socket.on("error", () => finish(null));
    });
}

function postJson(
    baseUrl: string,
    path: string,
    body: unknown,
    extraHeaders: Record<string, string> = {},
): Promise<Response> {
    return fetch(`${baseUrl}${path}`, {
        method: "POST",
        headers: {
            Origin: TEST_ORIGIN,
            "Content-Type": "application/json",
            ...extraHeaders,
        },
        body: JSON.stringify(body),
    });
}

type Snapshot = Extract<ServerMessage, { type: "snapshot" }>["snapshot"];

function withoutServerNow(snapshot: Snapshot): Snapshot {
    return { ...snapshot, serverNowMs: 0 };
}

describe("multiplayer service security", () => {
    it("rejects a WebSocket upgrade from a disallowed Origin with 403", async () => {
        const server = await startTestServer(dbPath);
        servers.push(server);
        const session = await bootstrapGuest(serverBaseUrl(server.port));

        const attempt = await attemptUpgrade(server.port, {
            Cookie: session.cookieHeader,
            Origin: "https://evil.example",
        });

        expect(attempt.status).toBe(403);
    });

    it("rejects upgrades without a cookie and with a revoked cookie", async () => {
        const server = await startTestServer(dbPath);
        servers.push(server);
        const baseUrl = serverBaseUrl(server.port);
        const session = await bootstrapGuest(baseUrl);

        const missing = await attemptUpgrade(server.port, { Origin: TEST_ORIGIN });
        expect(missing.status).toBe(401);

        server.guests.revokeSession(session.rawToken);
        const revoked = await attemptUpgrade(server.port, {
            Cookie: session.cookieHeader,
            Origin: TEST_ORIGIN,
        });
        expect(revoked.status).toBe(401);
    });

    it("rejects an action aimed at another guest's seat without changing the table", async () => {
        const server = await startTestServer(dbPath);
        servers.push(server);
        const baseUrl = serverBaseUrl(server.port);
        const session1 = await bootstrapGuest(baseUrl);
        const session2 = await bootstrapGuest(baseUrl);
        const joined1 = await connect(server, session1);
        const joined2 = await connect(server, session2);
        const decisionId = joined1.privateState.betDecisionId;
        if (decisionId === null) {
            throw new Error("Guest 1 has no bet decision id.");
        }
        const before = await requestSnapshot(joined1.client);

        const requestId = "aim-at-other-seat";
        const mark = joined1.client.mark();
        joined1.client.send({
            type: "place_bet",
            requestId,
            roundId: before.roundId,
            seatId: joined2.privateState.seatId,
            decisionId,
            betChips: BET_CHIPS,
        });
        const error = await joined1.client.waitForType(
            "action_error",
            (message) => message.requestId === requestId,
            5_000,
            mark,
        );

        expect(error.code).toBe("NOT_SEAT_OWNER");
        const after = await requestSnapshot(joined1.client);
        expect(withoutServerNow(after)).toEqual(withoutServerNow(before));
        expect(server.guests.getGuest(session1.guestId)?.balanceCents).toBe(STARTING_CENTS);
        expect(server.guests.getGuest(session2.guestId)?.balanceCents).toBe(STARTING_CENTS);
    });

    it("closes an oversized WebSocket message with 1009 while serving other clients", async () => {
        const server = await startTestServer(dbPath);
        servers.push(server);
        const baseUrl = serverBaseUrl(server.port);
        const session1 = await bootstrapGuest(baseUrl);
        const session2 = await bootstrapGuest(baseUrl);
        const joined1 = await connect(server, session1);
        const joined2 = await connect(server, session2);
        const oversized = JSON.stringify({ type: "ping", padding: "x".repeat(5_000) });
        expect(Buffer.byteLength(oversized, "utf8")).toBeGreaterThan(4_096);

        joined1.client.sendRaw(oversized);
        const closed = await joined1.client.waitForClose(3_000);
        expect(closed.code).toBe(1009);

        const mark = joined2.client.mark();
        joined2.client.send({ type: "ping" });
        const pong = await joined2.client.waitForType("pong", () => true, 2_000, mark);
        expect(pong.type).toBe("pong");
        const health = await fetch(`${baseUrl}/healthz`);
        expect(health.status).toBe(200);
    });

    it("returns rate_limited errors then closes far over the per-connection message limit", async () => {
        const server = await startTestServer(dbPath, {
            messageRateLimit: { limit: 5, windowMs: 5_000 },
        });
        servers.push(server);
        const baseUrl = serverBaseUrl(server.port);
        const session = await bootstrapGuest(baseUrl);
        const joined = await connect(server, session);

        for (let index = 0; index < 20; index += 1) {
            joined.client.send({ type: "ping" });
        }
        const closed = await joined.client.waitForClose(3_000);
        expect(closed.code).toBe(1008);
        const rateErrors = joined.client.messages.filter(
            (message) => message.type === "action_error" && message.code === "RATE_LIMITED",
        );
        expect(rateErrors.length).toBeGreaterThanOrEqual(1);

        const health = await fetch(`${baseUrl}/healthz`);
        expect(health.status).toBe(200);
        const otherSession = await bootstrapGuest(baseUrl);
        const other = await connect(server, otherSession);
        const mark = other.client.mark();
        other.client.send({ type: "ping" });
        await other.client.waitForType("pong", () => true, 2_000, mark);
    });

    it("sends version_mismatch then closes with 4001 for a stale protocol version", async () => {
        const server = await startTestServer(dbPath);
        servers.push(server);
        const session = await bootstrapGuest(serverBaseUrl(server.port));
        const client = await TestClient.connect({
            port: server.port,
            cookieHeader: session.cookieHeader,
            origin: TEST_ORIGIN,
        });
        clients.push(client);

        const mark = client.mark();
        client.send({ type: "hello", protocolVersion: 999 });
        const mismatch = await client.waitForType("version_mismatch", () => true, 2_000, mark);
        expect(mismatch.serverProtocolVersion).toBe(PROTOCOL_VERSION);
        expect(mismatch.clientProtocolVersion).toBe(999);
        const closed = await client.waitForClose(2_000);
        expect(closed.code).toBe(CLOSE_VERSION_MISMATCH);
    });

    it("drops a client that never answers pings and marks its seat disconnected", async () => {
        const server = await startTestServer(dbPath, { heartbeatIntervalMs: 100 });
        servers.push(server);
        const session = await bootstrapGuest(serverBaseUrl(server.port));
        const joined = await connect(server, session, { autoPong: false });

        const closed = await joined.client.waitForClose(2_000);
        expect(closed.code).toBe(1006);
        const table = server.registry.tables.get(joined.welcome.tableId);
        if (table === undefined) {
            throw new Error("Joined table is missing.");
        }
        await waitUntil(() => findSeatByGuest(table, session.guestId)?.status === "disconnected");
        const seat = findSeatByGuest(table as TableRecord, session.guestId);
        expect(seat?.status).toBe("disconnected");
        expect(typeof seat?.disconnectedAtMs).toBe("number");
        expect(seat?.disconnectedAtMs ?? 0).toBeGreaterThan(0);
    });

    it("immediately closes Browser A's live WebSocket when Browser B redeems the recovery code", async () => {
        const server = await startTestServer(dbPath);
        servers.push(server);
        const baseUrl = serverBaseUrl(server.port);
        const sessionA = await bootstrapGuest(baseUrl);

        const generateResponse = await fetch(`${baseUrl}/api/recovery/generate`, {
            method: "POST",
            headers: { Origin: TEST_ORIGIN, Cookie: sessionA.cookieHeader },
        });
        expect(generateResponse.status).toBe(200);
        const { recoveryCode } = (await generateResponse.json()) as { recoveryCode: string };

        const joinedA = await connect(server, sessionA);
        const replacedMark = joinedA.client.mark();
        const closePromise = joinedA.client.waitForClose(2_000);
        const replacedPromise = joinedA.client.waitForType("session_replaced", () => true, 2_000, replacedMark);

        const redeemResponse = await postJson(baseUrl, "/api/recovery/redeem", { recoveryCode });
        expect(redeemResponse.status).toBe(200);
        const redeemed = (await redeemResponse.json()) as { guestId: string };
        expect(redeemed.guestId).toBe(sessionA.guestId);

        // Attempt a bet immediately after redemption before Browser B opens any WebSocket.
        try {
            joinedA.client.send(placeBetMessage(joinedA, BET_CHIPS, "post-redeem-bet"));
        } catch {
            // Expected if the socket has already closed.
        }

        const replaced = await replacedPromise;
        expect(replaced.type).toBe("session_replaced");
        const closed = await closePromise;
        expect(closed.code).toBe(CLOSE_SESSION_REPLACED);

        const table = server.registry.tables.get(joinedA.welcome.tableId);
        if (table === undefined) {
            throw new Error("Joined table is missing.");
        }
        await waitUntil(() => findSeatByGuest(table, sessionA.guestId)?.status === "disconnected");
        expect(findSeatByGuest(table, sessionA.guestId)).toMatchObject({ betChips: 0 });
        expect(server.guests.getGuest(sessionA.guestId)?.balanceCents).toBe(STARTING_CENTS);

        const upgradeAgain = await attemptUpgrade(server.port, {
            Cookie: sessionA.cookieHeader,
            Origin: TEST_ORIGIN,
        });
        expect(upgradeAgain.status).toBe(401);
    });

    it("keeps guest lookups and recovery independent of the configured creation limits", async () => {
        const server = await startMultiplayerServer({
            config: loadConfig({ NODE_ENV: "test", DB_PATH: dbPath, ALLOWED_ORIGINS: TEST_ORIGIN }),
            port: 0,
            trustProxy: true,
            now: () => 1_000_000,
            logger: new RedactedLogger("error", () => undefined),
            guestCreationRateLimits: {
                perIp: { limit: 2, windowMs: 30_000 },
                global: { limit: 3, windowMs: 60_000 },
            },
        });
        servers.push(server);
        const baseUrl = serverBaseUrl(server.port);
        const first = await bootstrapGuest(baseUrl);
        const resume = () => postJson(baseUrl, "/api/session", {}, { Cookie: first.cookieHeader });
        expect((await resume()).status).toBe(200);
        await bootstrapGuest(baseUrl);

        const sameIp = await postJson(baseUrl, "/api/session", {});
        expect(sameIp.status).toBe(429);
        expect(sameIp.headers.get("retry-after")).toBe("30");

        const createFrom = (ip: string) => postJson(baseUrl, "/api/session", {}, { "X-Forwarded-For": ip });
        expect((await createFrom("203.0.113.1")).status).toBe(200);
        const limited = await createFrom("203.0.113.2");
        expect(limited.status).toBe(429);
        expect(limited.headers.get("retry-after")).toBe("60");
        expect(await limited.json()).toEqual({ error: "RATE_LIMITED", retryAfterMs: 60_000 });
        const resumed = await resume();
        expect(resumed.status).toBe(200);
        expect(await resumed.json()).toMatchObject({
            guestId: first.guestId,
            balanceCents: first.balanceCents,
        });

        const recovery = await postJson(baseUrl, "/api/recovery/redeem", { recoveryCode: "not-valid" });
        expect(recovery.status).toBe(400);
        expect(await recovery.json()).toEqual({ error: "INVALID_RECOVERY_CODE" });
    });

    it("rate limits recovery-code redemption after five wrong attempts", async () => {
        const server = await startTestServer(dbPath);
        servers.push(server);
        const baseUrl = serverBaseUrl(server.port);

        for (let attempt = 0; attempt < 5; attempt += 1) {
            const response = await postJson(baseUrl, "/api/recovery/redeem", { recoveryCode: "not-valid" });
            expect(response.status).toBe(400);
            expect(await response.json()).toEqual({ error: "INVALID_RECOVERY_CODE" });
        }

        const limited = await postJson(baseUrl, "/api/recovery/redeem", { recoveryCode: "not-valid" });
        expect(limited.status).toBe(429);
        expect(limited.headers.get("retry-after")).toBe("900");
        expect(await limited.json()).toMatchObject({ error: "RATE_LIMITED" });
    });

    it("gives each proxied client its own redemption limit when TRUST_PROXY is on", async () => {
        const server = await startTestServer(dbPath, { env: { TRUST_PROXY: "true" } });
        servers.push(server);
        const baseUrl = serverBaseUrl(server.port);

        for (let attempt = 0; attempt < 5; attempt += 1) {
            const response = await postJson(
                baseUrl,
                "/api/recovery/redeem",
                { recoveryCode: "not-valid" },
                { "X-Forwarded-For": "203.0.113.7" },
            );
            expect(response.status).toBe(400);
        }

        const limited = await postJson(
            baseUrl,
            "/api/recovery/redeem",
            { recoveryCode: "not-valid" },
            { "X-Forwarded-For": "203.0.113.7" },
        );
        expect(limited.status).toBe(429);

        const otherClient = await postJson(
            baseUrl,
            "/api/recovery/redeem",
            { recoveryCode: "not-valid" },
            { "X-Forwarded-For": "203.0.113.8" },
        );
        expect(otherClient.status).toBe(400);
    });

    it("ignores X-Forwarded-For when TRUST_PROXY is off", async () => {
        const server = await startTestServer(dbPath, { env: { TRUST_PROXY: "false" } });
        servers.push(server);
        const baseUrl = serverBaseUrl(server.port);

        for (let attempt = 0; attempt < 5; attempt += 1) {
            const response = await postJson(
                baseUrl,
                "/api/recovery/redeem",
                { recoveryCode: "not-valid" },
                { "X-Forwarded-For": `203.0.113.${attempt + 1}` },
            );
            expect(response.status).toBe(400);
        }

        const limited = await postJson(
            baseUrl,
            "/api/recovery/redeem",
            { recoveryCode: "not-valid" },
            { "X-Forwarded-For": "203.0.113.99" },
        );
        expect(limited.status).toBe(429);
    });

    it("keeps session tokens, recovery codes and hidden hole cards out of logs", async () => {
        const lines: string[] = [];
        const logger = new RedactedLogger("debug", (line) => lines.push(line));
        const server = await startTestServer(dbPath, {
            createShoe: () => fixedShoe(["Kd", "9h", "8c", "7s"]),
            logger,
        });
        servers.push(server);
        const baseUrl = serverBaseUrl(server.port);
        const session = await bootstrapGuest(baseUrl);

        const generateResponse = await fetch(`${baseUrl}/api/recovery/generate`, {
            method: "POST",
            headers: { Origin: TEST_ORIGIN, Cookie: session.cookieHeader },
        });
        expect(generateResponse.status).toBe(200);
        const generated = (await generateResponse.json()) as { recoveryCode: string };

        const joined = await connect(server, session);
        const betMark = joined.client.mark();
        joined.client.send(placeBetMessage(joined, BET_CHIPS, "log-bet"));
        await waitForRequestAck(joined.client, "log-bet", 5_000, betMark);
        await waitForPhaseEvent(joined.client, "PlayerTurns", 4_000);
        const dealt = await requestSnapshot(joined.client);
        const seat = dealt.seats.find((candidate) => candidate.seatId === joined.privateState.seatId);
        if (seat === undefined) {
            throw new Error("Player seat is missing from the snapshot.");
        }
        const standMark = joined.client.mark();
        joined.client.send({
            type: "stand",
            requestId: "log-stand",
            roundId: dealt.roundId,
            seatId: joined.privateState.seatId,
            handId: seat.hands[0].handId,
        });
        await waitForRequestAck(joined.client, "log-stand", 5_000, standMark);
        await joined.client.waitForType("event", (message) => message.event.type === "round_settled");

        const captured = lines.join("\n");
        expect(lines.length).toBeGreaterThan(0);
        expect(captured).not.toContain(session.rawToken);
        expect(captured).not.toContain(generated.recoveryCode);
        expect(captured).not.toContain(Suit.Diamonds);
        expect(captured).not.toContain(Rank.King);
    });
});
