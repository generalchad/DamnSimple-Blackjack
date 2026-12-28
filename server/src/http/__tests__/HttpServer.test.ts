import { PROTOCOL_VERSION } from "../../../../DamnSimple-Blackjack/src/multiplayer/Protocol";
import { DEFAULT_TABLE_CONFIG } from "../../../../DamnSimple-Blackjack/src/multiplayer/TableTypes";
import { loadConfig, ServerConfig } from "../../config";
import { GameDatabase, IN_MEMORY_DB_PATH } from "../../db/Database";
import { CHIP_RESET_COOLDOWN_MS, GuestRepository } from "../../db/GuestRepository";
import { RedactedLogger } from "../../RedactedLogger";
import { HttpServer } from "../HttpServer";
import {
    DEFAULT_RATE_LIMIT_RULES,
    GUEST_CREATE_CATEGORY,
    GUEST_CREATE_GLOBAL_CATEGORY,
    RateLimiter,
    RECOVERY_REDEEM_WINDOW_MS,
} from "../RateLimiter";
import { parseSessionCookie, SESSION_COOKIE_NAME } from "../SessionCookie";

const SECONDS_PER_DAY = 86400;
const DAY_MS = 24 * 60 * 60 * 1000;

interface SessionPayload {
    guestId: string;
    balanceCents: number;
    hasRecoveryCode: boolean;
    protocolVersion: number;
    maxSeats: number;
}

interface StartServerOptions {
    env?: NodeJS.ProcessEnv | undefined;
    getLiveStakeCents?: ((guestId: string) => number) | undefined;
    onChipsReset?: ((guestId: string, balanceCents: number) => void) | undefined;
    getActiveTableCount?: (() => number) | undefined;
    rateLimiter?: RateLimiter | undefined;
    trustProxy?: boolean | undefined;
}

interface Harness {
    readonly baseUrl: string;
    readonly config: ServerConfig;
    readonly database: GameDatabase;
    readonly repository: GuestRepository;
    readonly server: HttpServer;
    readonly logs: string[];
}

interface PostOptions {
    body?: string | Record<string, unknown> | undefined;
    cookie?: string | undefined;
    origin?: string | undefined;
    headers?: Record<string, string> | undefined;
}

let nowMs = 1_000_000;
const now = () => nowMs;
const openServers: HttpServer[] = [];
const openDatabases: GameDatabase[] = [];

beforeEach(() => {
    nowMs = 1_000_000;
});

afterEach(async () => {
    while (openServers.length > 0) {
        const server = openServers.pop();
        if (server !== undefined) {
            await server.close();
        }
    }
    while (openDatabases.length > 0) {
        const database = openDatabases.pop();
        if (database !== undefined) {
            database.close();
        }
    }
});

async function startServer(options: StartServerOptions = {}): Promise<Harness> {
    const config = loadConfig({ NODE_ENV: "test", ...(options.env ?? {}) });
    const database = GameDatabase.open(IN_MEMORY_DB_PATH);
    openDatabases.push(database);
    const repository = new GuestRepository(database, {
        sessionTtlMs: config.sessionTtlDays * DAY_MS,
        now,
    });
    const logs: string[] = [];
    const logger = new RedactedLogger("debug", (line) => logs.push(line));
    const server = new HttpServer({
        config,
        guests: repository,
        logger,
        getLiveStakeCents: options.getLiveStakeCents ?? (() => 0),
        getActiveTableCount: options.getActiveTableCount ?? (() => 0),
        onChipsReset: options.onChipsReset,
        rateLimiter: options.rateLimiter,
        trustProxy: options.trustProxy,
        now,
    });
    openServers.push(server);
    const port = await server.listen(0, "127.0.0.1");
    return { baseUrl: `http://127.0.0.1:${port}`, config, database, repository, server, logs };
}

async function post(harness: Harness, path: string, options: PostOptions = {}): Promise<Response> {
    const headers: Record<string, string> = { ...(options.headers ?? {}) };
    if (options.cookie !== undefined) {
        headers.Cookie = `${SESSION_COOKIE_NAME}=${options.cookie}`;
    }
    if (options.origin !== undefined) {
        headers.Origin = options.origin;
    }
    if (options.body === undefined) {
        return fetch(`${harness.baseUrl}${path}`, { method: "POST", headers });
    }
    const body = typeof options.body === "string" ? options.body : JSON.stringify(options.body);
    headers["Content-Type"] = "application/json";
    return fetch(`${harness.baseUrl}${path}`, { method: "POST", headers, body });
}

function expectCommonHeaders(response: Response): void {
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("content-type")).toBe("application/json; charset=utf-8");
}

interface CreatedSession {
    readonly guestId: string;
    readonly balanceCents: number;
    readonly token: string;
    readonly setCookie: string;
    readonly payload: SessionPayload;
}

async function createSession(harness: Harness, origin?: string): Promise<CreatedSession> {
    const response = await post(harness, "/api/session", origin !== undefined ? { origin } : {});
    expect(response.status).toBe(200);
    expectCommonHeaders(response);
    const setCookie = response.headers.get("set-cookie");
    expect(setCookie).not.toBeNull();
    const token = parseSessionCookie(setCookie ?? undefined);
    expect(token).not.toBeNull();
    const payload = (await response.json()) as SessionPayload;
    return {
        guestId: payload.guestId,
        balanceCents: payload.balanceCents,
        token: token ?? "",
        setCookie: setCookie ?? "",
        payload,
    };
}

function setGuestBalance(harness: Harness, guestId: string, balanceCents: number): void {
    harness.database.connection
        .prepare("UPDATE guests SET balance_cents = ? WHERE guest_id = ?")
        .run(balanceCents, guestId);
}

describe("HttpServer", () => {
    it("sets host-only OWASP cookie attributes and returns the new guest payload", async () => {
        const harness = await startServer();
        const response = await post(harness, "/api/session");
        expect(response.status).toBe(200);
        expectCommonHeaders(response);

        const setCookie = response.headers.get("set-cookie");
        expect(setCookie).not.toBeNull();
        const expectedMaxAge = harness.config.sessionTtlDays * SECONDS_PER_DAY;
        expect(setCookie).toMatch(
            new RegExp(`^dsb_session=[A-Za-z0-9_-]+; Max-Age=${expectedMaxAge}; Path=/; HttpOnly; SameSite=Strict$`),
        );
        expect(setCookie).not.toContain("Domain");
        expect(setCookie).not.toContain("Secure");

        const payload = (await response.json()) as SessionPayload;
        expect(payload.guestId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
        expect(payload.balanceCents).toBe(DEFAULT_TABLE_CONFIG.startingBalanceCents);
        // Tabs still running protocol version 1 refuse a session without it.
        expect(payload).toHaveProperty("balanceHalfChips", 2000);
        expect(payload.hasRecoveryCode).toBe(false);
        expect(payload.protocolVersion).toBe(PROTOCOL_VERSION);
        expect(payload.maxSeats).toBe(harness.config.maxSeats);
    });

    it("adds Secure and the configured Max-Age when cookieSecure is true", async () => {
        const harness = await startServer({ env: { COOKIE_SECURE: "true", SESSION_TTL_DAYS: "7" } });
        const response = await post(harness, "/api/session");

        expect(response.status).toBe(200);
        const setCookie = response.headers.get("set-cookie") ?? "";
        expect(setCookie).toContain(`Max-Age=${7 * SECONDS_PER_DAY}`);
        expect(setCookie.endsWith("; SameSite=Strict; Secure")).toBe(true);
        expect(setCookie).not.toContain("Domain");
    });

    it("persists a guest across requests, renews at half the TTL and treats bad cookies as new guests", async () => {
        const harness = await startServer();
        const first = await createSession(harness);

        const second = await post(harness, "/api/session", { cookie: first.token });
        expect(second.status).toBe(200);
        expect(second.headers.get("set-cookie")).toBeNull();
        const secondPayload = (await second.json()) as SessionPayload;
        expect(secondPayload.guestId).toBe(first.guestId);
        expect(secondPayload.balanceCents).toBe(first.balanceCents);

        nowMs += (harness.config.sessionTtlDays * DAY_MS) / 2;
        const renewed = await post(harness, "/api/session", { cookie: first.token });
        expect(renewed.status).toBe(200);
        const renewedSetCookie = renewed.headers.get("set-cookie") ?? "";
        expect(parseSessionCookie(renewedSetCookie)).toBe(first.token);
        const renewedPayload = (await renewed.json()) as SessionPayload;
        expect(renewedPayload.guestId).toBe(first.guestId);

        const invalidCookie = await post(harness, "/api/session", { cookie: "not-a-real-token" });
        expect(invalidCookie.status).toBe(200);
        const replacementCookie = invalidCookie.headers.get("set-cookie") ?? "";
        const replacementToken = parseSessionCookie(replacementCookie);
        expect(replacementToken).not.toBeNull();
        expect(replacementToken).not.toBe(first.token);
        const replacementPayload = (await invalidCookie.json()) as SessionPayload;
        expect(replacementPayload.guestId).not.toBe(first.guestId);
    });

    it("limits new guests by socket address before writing and renews valid cookies at capacity", async () => {
        const harness = await startServer();
        const first = await createSession(harness);
        nowMs += (harness.config.sessionTtlDays * DAY_MS) / 2;

        const { limit, windowMs } = DEFAULT_RATE_LIMIT_RULES[GUEST_CREATE_CATEGORY];
        const create = jest.spyOn(harness.repository, "createGuestWithSession");
        for (let index = 0; index < limit; index += 1) {
            const response = await post(harness, "/api/session");
            expect(response.status).toBe(200);
        }

        nowMs += 1;
        for (const cookie of [undefined, "invalid"]) {
            const limited = await post(harness, "/api/session", {
                headers: { "X-Forwarded-For": "203.0.113.9" },
                cookie,
            });
            expect(limited.status).toBe(429);
            expectCommonHeaders(limited);
            expect(limited.headers.get("set-cookie")).toBeNull();
            expect(limited.headers.get("retry-after")).toBe(String(Math.ceil((windowMs - 1) / 1000)));
            expect(await limited.json()).toEqual({ error: "RATE_LIMITED", retryAfterMs: windowMs - 1 });
        }

        const renewed = await post(harness, "/api/session", { cookie: first.token });
        expect(renewed.status).toBe(200);
        expect(parseSessionCookie(renewed.headers.get("set-cookie") ?? undefined)).toBe(first.token);
        expect(await renewed.json()).toEqual(first.payload);
        expect(create).toHaveBeenCalledTimes(limit);

        nowMs += windowMs - 1;
        await createSession(harness);
    });

    it("charges neither guest creation bucket on a denied request", async () => {
        const rateLimiter = new RateLimiter({
            now,
            rules: {
                [GUEST_CREATE_CATEGORY]: { limit: 1, windowMs: 5_000 },
                [GUEST_CREATE_GLOBAL_CATEGORY]: { limit: 2, windowMs: 2_000 },
            },
        });
        const harness = await startServer({ rateLimiter, trustProxy: true });
        const createFrom = (address: string) =>
            post(harness, "/api/session", { headers: { "X-Forwarded-For": address } });

        expect((await createFrom("203.0.113.1")).status).toBe(200);
        expect((await createFrom("10.0.0.1, 203.0.113.1")).status).toBe(429);
        expect((await createFrom("203.0.113.2")).status).toBe(200);
        const limited = await createFrom("203.0.113.3");
        expect(limited.status).toBe(429);
        expect(limited.headers.get("retry-after")).toBe("2");
        expect(await limited.json()).toEqual({ error: "RATE_LIMITED", retryAfterMs: 2_000 });
        expect((await createFrom("203.0.113.1")).headers.get("retry-after")).toBe("5");

        nowMs += 2_000;
        expect((await createFrom("203.0.113.3")).status).toBe(200);
    });

    it("generates a recovery code and redeems it with a new session and code", async () => {
        const harness = await startServer();
        const first = await createSession(harness);
        const restoredBalance = 61700;
        setGuestBalance(harness, first.guestId, restoredBalance);

        const unauthenticatedGenerate = await post(harness, "/api/recovery/generate");
        expect(unauthenticatedGenerate.status).toBe(401);
        expect(await unauthenticatedGenerate.json()).toEqual({ error: "NO_SESSION" });
        expectCommonHeaders(unauthenticatedGenerate);

        const generate = await post(harness, "/api/recovery/generate", { cookie: first.token });
        expect(generate.status).toBe(200);
        expectCommonHeaders(generate);
        const generatePayload = (await generate.json()) as { recoveryCode: string };
        expect(typeof generatePayload.recoveryCode).toBe("string");
        expect(generatePayload.recoveryCode.length).toBeGreaterThan(0);

        const redeem = await post(harness, "/api/recovery/redeem", {
            body: { recoveryCode: generatePayload.recoveryCode },
            cookie: first.token,
        });
        expect(redeem.status).toBe(200);
        expectCommonHeaders(redeem);
        const redeemPayload = (await redeem.json()) as {
            guestId: string;
            balanceCents: number;
            newRecoveryCode: string;
        };
        expect(redeemPayload.guestId).toBe(first.guestId);
        expect(redeemPayload.balanceCents).toBe(restoredBalance);
        expect(redeemPayload.newRecoveryCode).not.toBe(generatePayload.recoveryCode);

        const newToken = parseSessionCookie(redeem.headers.get("set-cookie") ?? undefined);
        expect(newToken).not.toBeNull();
        expect(newToken).not.toBe(first.token);

        const oldSession = await post(harness, "/api/recovery/generate", { cookie: first.token });
        expect(oldSession.status).toBe(401);
        expect(await oldSession.json()).toEqual({ error: "NO_SESSION" });
        expectCommonHeaders(oldSession);

        const restoredSession = await post(harness, "/api/session", { cookie: newToken ?? "" });
        expect(restoredSession.status).toBe(200);
        const restoredPayload = (await restoredSession.json()) as SessionPayload;
        expect(restoredPayload.guestId).toBe(first.guestId);
        expect(restoredPayload.balanceCents).toBe(restoredBalance);
        expect(restoredPayload.hasRecoveryCode).toBe(true);

        expect(harness.logs.join("\n")).not.toContain(generatePayload.recoveryCode);
        expect(harness.logs.join("\n")).not.toContain(redeemPayload.newRecoveryCode);
        expect(harness.logs.join("\n")).not.toContain(first.token);
        expect(harness.logs.join("\n")).not.toContain(newToken ?? "");
    });

    it("rate limits recovery redemption after five attempts per client IP", async () => {
        const harness = await startServer();
        for (let attempt = 0; attempt < 5; attempt += 1) {
            const response = await post(harness, "/api/recovery/redeem", {
                body: { recoveryCode: "not-valid" },
            });
            expect(response.status).toBe(400);
            expect(await response.json()).toEqual({ error: "INVALID_RECOVERY_CODE" });
            expectCommonHeaders(response);
        }

        const limited = await post(harness, "/api/recovery/redeem", { body: { recoveryCode: "not-valid" } });
        expect(limited.status).toBe(429);
        expect(limited.headers.get("retry-after")).toBe("900");
        expect(await limited.json()).toEqual({ error: "RATE_LIMITED", retryAfterMs: RECOVERY_REDEEM_WINDOW_MS });
        expectCommonHeaders(limited);

        nowMs += RECOVERY_REDEEM_WINDOW_MS;
        const afterWindow = await post(harness, "/api/recovery/redeem", { body: { recoveryCode: "not-valid" } });
        expect(afterWindow.status).toBe(400);
    });

    it("uses the rightmost X-Forwarded-For entry only when trustProxy is enabled and enforces the global cap", async () => {
        const proxiedLimiter = new RateLimiter({
            rules: {
                "recovery-redeem": { limit: 2, windowMs: 60_000 },
                "recovery-redeem-global": { limit: 100, windowMs: 60_000 },
            },
            now,
        });
        const proxied = await startServer({ trustProxy: true, rateLimiter: proxiedLimiter });
        const redeemFrom = (harness: Harness, forwardedFor: string) =>
            post(harness, "/api/recovery/redeem", {
                body: { recoveryCode: "bad" },
                headers: { "X-Forwarded-For": forwardedFor },
            });

        expect((await redeemFrom(proxied, "10.0.0.1, 203.0.113.7")).status).toBe(400);
        expect((await redeemFrom(proxied, "10.0.0.2, 203.0.113.7")).status).toBe(400);
        expect((await redeemFrom(proxied, "10.0.0.3, 203.0.113.7")).status).toBe(429);
        expect((await redeemFrom(proxied, "10.0.0.4, 203.0.113.8")).status).toBe(400);

        const globalLimiter = new RateLimiter({
            rules: {
                "recovery-redeem": { limit: 5, windowMs: 60_000 },
                "recovery-redeem-global": { limit: 2, windowMs: 60_000 },
            },
            now,
        });
        const global = await startServer({ trustProxy: true, rateLimiter: globalLimiter });
        expect((await redeemFrom(global, "198.51.100.1")).status).toBe(400);
        expect((await redeemFrom(global, "198.51.100.2")).status).toBe(400);
        expect((await redeemFrom(global, "198.51.100.3")).status).toBe(429);

        const direct = await startServer({
            rateLimiter: new RateLimiter({
                rules: {
                    "recovery-redeem": { limit: 1, windowMs: 60_000 },
                    "recovery-redeem-global": { limit: 100, windowMs: 60_000 },
                },
                now,
            }),
        });
        expect((await redeemFrom(direct, "198.51.100.1")).status).toBe(400);
        expect((await redeemFrom(direct, "198.51.100.2")).status).toBe(429);
    });

    it("validates Origin on state-changing routes when an allow-list is configured", async () => {
        const harness = await startServer({ env: { ALLOWED_ORIGINS: "https://play.example" } });

        const allowed = await post(harness, "/api/session", { origin: "https://play.example" });
        expect(allowed.status).toBe(200);
        expectCommonHeaders(allowed);

        const disallowed = await post(harness, "/api/session", { origin: "https://evil.example" });
        expect(disallowed.status).toBe(403);
        expect(await disallowed.json()).toEqual({ error: "ORIGIN_NOT_ALLOWED" });
        expectCommonHeaders(disallowed);

        const missing = await post(harness, "/api/session");
        expect(missing.status).toBe(403);
        expect(await missing.json()).toEqual({ error: "ORIGIN_NOT_ALLOWED" });
        expectCommonHeaders(missing);

        const health = await fetch(`${harness.baseUrl}/healthz`);
        expect(health.status).toBe(200);
    });

    it("rejects bodies larger than 4096 bytes and invalid JSON", async () => {
        const harness = await startServer();
        const oversizedBody = JSON.stringify({ recoveryCode: "A".repeat(5000) });
        expect(oversizedBody.length).toBeGreaterThan(4096);

        const oversized = await post(harness, "/api/recovery/redeem", { body: oversizedBody });
        expect(oversized.status).toBe(413);
        expect(await oversized.json()).toEqual({ error: "PAYLOAD_TOO_LARGE" });
        expectCommonHeaders(oversized);

        const invalidJson = await post(harness, "/api/recovery/redeem", { body: "{not json" });
        expect(invalidJson.status).toBe(400);
        expect(await invalidJson.json()).toEqual({ error: "INVALID_JSON" });
        expectCommonHeaders(invalidJson);

        const missingCode = await post(harness, "/api/recovery/redeem", { body: {} });
        expect(missingCode.status).toBe(400);
        expect(await missingCode.json()).toEqual({ error: "INVALID_RECOVERY_CODE" });

        const health = await fetch(`${harness.baseUrl}/healthz`);
        expect(health.status).toBe(200);
    });

    it("sets no-store and nosniff on 404, 405, 401 and 200 responses", async () => {
        const harness = await startServer();

        const notFound = await fetch(`${harness.baseUrl}/missing`);
        expect(notFound.status).toBe(404);
        expect(await notFound.json()).toEqual({ error: "NOT_FOUND" });
        expectCommonHeaders(notFound);

        const wrongMethod = await fetch(`${harness.baseUrl}/api/session`);
        expect(wrongMethod.status).toBe(405);
        expect(wrongMethod.headers.get("allow")).toBe("POST");
        expect(await wrongMethod.json()).toEqual({ error: "METHOD_NOT_ALLOWED" });
        expectCommonHeaders(wrongMethod);

        const noSession = await post(harness, "/api/chips/reset");
        expect(noSession.status).toBe(401);
        expect(await noSession.json()).toEqual({ error: "NO_SESSION" });
        expectCommonHeaders(noSession);

        const health = await fetch(`${harness.baseUrl}/healthz`);
        expect(health.status).toBe(200);
        expectCommonHeaders(health);
    });

    it("checks online equity, credits the difference once and enforces two minutes between grants", async () => {
        let stake = 1;
        const onChipsReset = jest.fn();
        const harness = await startServer({ getLiveStakeCents: () => stake, onChipsReset });
        const path = "/api/concierge/grant";
        expect((await post(harness, path)).status).toBe(401);
        const session = await createSession(harness);
        const request = () => post(harness, path, { cookie: session.token, body: { balanceCents: 0, stake: 0 } });
        setGuestBalance(harness, session.guestId, 9999);
        expect((await request()).status).toBe(409);
        stake = 0;
        const replies = await Promise.all([request(), request()]);
        expect(replies.map((r) => r.status).sort()).toEqual([200, 409]);
        expect(onChipsReset).toHaveBeenCalledTimes(1);
        expect(onChipsReset).toHaveBeenCalledWith(session.guestId, 100000);
        expect(
            harness.database.connection
                .prepare("SELECT kind, delta_cents FROM ledger_entries WHERE guest_id = ?")
                .all(session.guestId),
        ).toEqual([{ kind: "concierge_grant", delta_cents: 90001 }]);
        setGuestBalance(harness, session.guestId, 0);
        nowMs += 119999;
        const cooldown = await request();
        expect(cooldown.status).toBe(429);
        expect(cooldown.headers.get("retry-after")).toBe("1");
        nowMs++;
        expect((await request()).status).toBe(200);
    });

    it("enforces chip reset rules and cooldown", async () => {
        let activeWagerGuestId: string | null = null;
        const resetCalls: Array<{ guestId: string; balanceCents: number }> = [];
        const harness = await startServer({
            getLiveStakeCents: (guestId) => (guestId === activeWagerGuestId ? 1000 : 0),
            onChipsReset: (guestId, balanceCents) => resetCalls.push({ guestId, balanceCents }),
        });
        const session = await createSession(harness);

        const notBroke = await post(harness, "/api/chips/reset", { cookie: session.token });
        expect(notBroke.status).toBe(409);
        expect(await notBroke.json()).toEqual({ error: "NOT_BROKE" });
        expectCommonHeaders(notBroke);
        expect(resetCalls).toEqual([]);

        setGuestBalance(harness, session.guestId, 500);
        activeWagerGuestId = session.guestId;
        const activeWager = await post(harness, "/api/chips/reset", { cookie: session.token });
        expect(activeWager.status).toBe(409);
        expect(await activeWager.json()).toEqual({ error: "ACTIVE_WAGER" });
        expectCommonHeaders(activeWager);
        expect(resetCalls).toEqual([]);
        activeWagerGuestId = null;

        const firstResetAtMs = nowMs;
        const success = await post(harness, "/api/chips/reset", { cookie: session.token });
        expect(success.status).toBe(200);
        expect(await success.json()).toEqual({ balanceCents: DEFAULT_TABLE_CONFIG.startingBalanceCents });
        expectCommonHeaders(success);
        expect(harness.repository.getGuest(session.guestId)?.balanceCents).toBe(
            DEFAULT_TABLE_CONFIG.startingBalanceCents,
        );
        expect(resetCalls).toEqual([
            { guestId: session.guestId, balanceCents: DEFAULT_TABLE_CONFIG.startingBalanceCents },
        ]);

        setGuestBalance(harness, session.guestId, 500);
        const cooldown = await post(harness, "/api/chips/reset", { cookie: session.token });
        expect(cooldown.status).toBe(429);
        expect(cooldown.headers.get("retry-after")).toBe("300");
        expect(await cooldown.json()).toEqual({
            error: "COOLDOWN",
            cooldownEndsAtMs: firstResetAtMs + CHIP_RESET_COOLDOWN_MS,
        });
        expectCommonHeaders(cooldown);
    });

    it("returns the healthz payload with the active table count", async () => {
        let activeTables = 3;
        const harness = await startServer({ getActiveTableCount: () => activeTables });

        const response = await fetch(`${harness.baseUrl}/healthz`);
        expect(response.status).toBe(200);
        expectCommonHeaders(response);
        expect(await response.json()).toEqual({
            status: "ok",
            protocolVersion: PROTOCOL_VERSION,
            activeTables: 3,
        });

        activeTables = 0;
        const emptyResponse = await fetch(`${harness.baseUrl}/healthz`);
        expect(await emptyResponse.json()).toEqual({
            status: "ok",
            protocolVersion: PROTOCOL_VERSION,
            activeTables: 0,
        });
    });
});
