import { PROTOCOL_VERSION } from "../../../DamnSimple-Blackjack/src/multiplayer/Protocol";
import {
    DEFAULT_DB_PATH,
    DEFAULT_HOST,
    DEFAULT_MAX_SEATS,
    DEFAULT_MAX_TABLES,
    DEFAULT_PORT,
    DEFAULT_SESSION_TTL_DAYS,
    loadConfig,
} from "../config";
import { REDACTED_VALUE, RedactedLogger, redactMetadata } from "../RedactedLogger";

describe("server config", () => {
    it("uses documented defaults when environment variables are absent", () => {
        expect(loadConfig({})).toEqual({
            nodeEnv: "development",
            port: DEFAULT_PORT,
            host: DEFAULT_HOST,
            dbPath: DEFAULT_DB_PATH,
            allowedOrigins: [],
            cookieSecure: false,
            trustProxy: false,
            maxTables: DEFAULT_MAX_TABLES,
            maxSeats: DEFAULT_MAX_SEATS,
            maxFloorPlayers: DEFAULT_MAX_TABLES * DEFAULT_MAX_SEATS,
            sessionTtlDays: DEFAULT_SESSION_TTL_DAYS,
            logLevel: "info",
        });
        expect(DEFAULT_PORT).toBe(3001);
        expect(DEFAULT_HOST).toBe("127.0.0.1");
        expect(DEFAULT_DB_PATH).toBe("./data/dsb-multiplayer.sqlite");
        expect(DEFAULT_MAX_TABLES).toBe(50);
        expect(DEFAULT_MAX_SEATS).toBe(7);
        expect(DEFAULT_SESSION_TTL_DAYS).toBe(30);
    });

    it("reads valid overrides and normalizes origins", () => {
        const config = loadConfig({
            NODE_ENV: "test",
            PORT: "8080",
            HOST: "0.0.0.0",
            DB_PATH: "./tmp/test.sqlite",
            ALLOWED_ORIGINS: "https://example.com, http://localhost:5555/, https://example.com",
            COOKIE_SECURE: "true",
            TRUST_PROXY: "true",
            MAX_TABLES: "12",
            MAX_SEATS: "6",
            SESSION_TTL_DAYS: "7",
            LOG_LEVEL: "DEBUG",
        });

        expect(config).toEqual({
            nodeEnv: "test",
            port: 8080,
            host: "0.0.0.0",
            dbPath: "./tmp/test.sqlite",
            allowedOrigins: ["https://example.com", "http://localhost:5555"],
            cookieSecure: true,
            trustProxy: true,
            maxTables: 12,
            maxSeats: 6,
            maxFloorPlayers: 72,
            sessionTtlDays: 7,
            logLevel: "debug",
        });
    });

    it("requires ALLOWED_ORIGINS and defaults COOKIE_SECURE on in production", () => {
        expect(() => loadConfig({ NODE_ENV: "production" })).toThrow(/ALLOWED_ORIGINS is required in production/);

        const config = loadConfig({
            NODE_ENV: "production",
            ALLOWED_ORIGINS: "https://play.example.com",
        });

        expect(config.cookieSecure).toBe(true);
        expect(config.allowedOrigins).toEqual(["https://play.example.com"]);
    });

    it("allows COOKIE_SECURE to be disabled explicitly in production", () => {
        const config = loadConfig({
            NODE_ENV: "production",
            ALLOWED_ORIGINS: "https://play.example.com",
            COOKIE_SECURE: "false",
        });

        expect(config.cookieSecure).toBe(false);
    });

    it.each<[string, Record<string, string>, RegExp]>([
        ["non-numeric PORT", { PORT: "abc" }, /PORT must be an integer/],
        ["empty PORT", { PORT: "  " }, /PORT must be an integer/],
        ["zero PORT", { PORT: "0" }, /PORT must be between 1 and 65535/],
        ["too large PORT", { PORT: "70000" }, /PORT must be between 1 and 65535/],
        ["fractional MAX_TABLES", { MAX_TABLES: "1.5" }, /MAX_TABLES must be an integer/],
        ["zero MAX_TABLES", { MAX_TABLES: "0" }, /MAX_TABLES must be >= 1/],
        ["unsupported MAX_SEATS", { MAX_SEATS: "8" }, /MAX_SEATS must be 6 or 7/],
        ["too small MAX_SEATS", { MAX_SEATS: "5" }, /MAX_SEATS must be 6 or 7/],
        ["zero SESSION_TTL_DAYS", { SESSION_TTL_DAYS: "0" }, /SESSION_TTL_DAYS must be >= 1/],
        ["bad COOKIE_SECURE", { COOKIE_SECURE: "yes" }, /COOKIE_SECURE must be "true" or "false"/],
        ["bad TRUST_PROXY", { TRUST_PROXY: "1" }, /TRUST_PROXY must be "true" or "false"/],
        ["bad LOG_LEVEL", { LOG_LEVEL: "verbose" }, /LOG_LEVEL must be one of debug, info, warn, error/],
        ["bad NODE_ENV", { NODE_ENV: "staging" }, /NODE_ENV must be "development", "production", or "test"/],
        ["empty HOST", { HOST: "" }, /HOST must not be empty/],
        ["empty DB_PATH", { DB_PATH: "   " }, /DB_PATH must not be empty/],
        ["wildcard origin", { ALLOWED_ORIGINS: "*" }, /ALLOWED_ORIGINS entries must be explicit origins/],
        ["malformed origin", { ALLOWED_ORIGINS: "not-a-url" }, /not a valid URL origin/],
        ["non-http origin", { ALLOWED_ORIGINS: "ftp://example.com" }, /must use http or https/],
        ["missing origin slashes", { ALLOWED_ORIGINS: "https:example.com" }, /explicit HTTP origins/],
        ["origin with path", { ALLOWED_ORIGINS: "https://example.com/game" }, /must be an origin without a path/],
        [
            "origin with credentials",
            { ALLOWED_ORIGINS: "https://user:pass@example.com" },
            /must not contain credentials/,
        ],
        ["origin with query", { ALLOWED_ORIGINS: "https://example.com?x=1" }, /must not contain a query or fragment/],
    ])("rejects %s", (_label, env, pattern) => {
        expect(() => loadConfig(env)).toThrow(pattern);
    });
});

describe("RedactedLogger", () => {
    it("replaces every sensitive key at the top level", () => {
        const metadata = {
            cookie: "raw-cookie",
            token: "raw-token",
            recoveryCode: "raw-recovery",
            codeHash: "raw-hash",
            session: "raw-session",
            holeCard: "AS",
            shoe: { cards: ["AS"] },
            safe: "kept",
        };

        expect(redactMetadata(metadata)).toEqual({
            cookie: REDACTED_VALUE,
            token: REDACTED_VALUE,
            recoveryCode: REDACTED_VALUE,
            codeHash: REDACTED_VALUE,
            session: REDACTED_VALUE,
            holeCard: REDACTED_VALUE,
            shoe: REDACTED_VALUE,
            safe: "kept",
        });
    });

    it("redacts nested objects and objects inside arrays without mutating the input", () => {
        const metadata = {
            guest: {
                id: "g-1",
                sessionToken: "secret-session",
                profile: {
                    displayName: "Ada",
                    recoveryCode: "SECRET-RECOVERY",
                    security: { codeHash: "SECRET-HASH" },
                },
            },
            events: [
                { kind: "join", token: "SECRET-TOKEN", tableId: "t-1" },
                {
                    kind: "deal",
                    holeCard: { suit: "Spades", rank: "Ace" },
                    nested: [{ cookie: "SECRET-COOKIE", safe: 42 }],
                },
            ],
            shoeState: { remaining: 280, cards: ["AS", "KH"] },
            counts: [1, 2, 3],
        };
        const snapshot = JSON.stringify(metadata);

        const redacted = redactMetadata(metadata);

        expect(redacted).toEqual({
            guest: {
                id: "g-1",
                sessionToken: REDACTED_VALUE,
                profile: {
                    displayName: "Ada",
                    recoveryCode: REDACTED_VALUE,
                    security: { codeHash: REDACTED_VALUE },
                },
            },
            events: [
                { kind: "join", token: REDACTED_VALUE, tableId: "t-1" },
                {
                    kind: "deal",
                    holeCard: REDACTED_VALUE,
                    nested: [{ cookie: REDACTED_VALUE, safe: 42 }],
                },
            ],
            shoeState: REDACTED_VALUE,
            counts: [1, 2, 3],
        });
        expect(JSON.stringify(metadata)).toBe(snapshot);
        expect(JSON.stringify(redacted)).not.toMatch(/SECRET/);
    });

    it("matches sensitive names regardless of case or separators", () => {
        expect(
            redactMetadata({
                SessionToken: "a",
                recovery_code: "b",
                CODE_HASH: "c",
                hole_card: "d",
                cookieJar: "e",
                safeKey: "f",
            }),
        ).toEqual({
            SessionToken: REDACTED_VALUE,
            recovery_code: REDACTED_VALUE,
            CODE_HASH: REDACTED_VALUE,
            hole_card: REDACTED_VALUE,
            cookieJar: REDACTED_VALUE,
            safeKey: "f",
        });
    });

    it("handles arrays, circular references, dates, and bigint values", () => {
        const circular: Record<string, unknown> = { name: "loop", token: "secret" };
        circular.self = circular;
        const date = new Date("2026-12-18T12:00:00.000Z");

        expect(redactMetadata([{ scheduledFor: date, value: BigInt(12) }, circular])).toEqual([
            { scheduledFor: date.toISOString(), value: "12" },
            { name: "loop", token: REDACTED_VALUE, self: "[Circular]" },
        ]);
    });

    it("writes structured JSON with redacted metadata and a fixed clock", () => {
        const lines: Array<{ line: string; level: string }> = [];
        const logger = new RedactedLogger(
            "debug",
            (line, level) => lines.push({ line, level }),
            () => new Date("2026-12-18T12:00:00.000Z"),
        );

        logger.info("guest joined", {
            tableId: "t-1",
            guest: { guestId: "g-1", sessionToken: "SECRET-SESSION", recoveryCode: "SECRET-RECOVERY" },
            events: [{ holeCard: "SECRET-HOLE", safe: 1 }],
            shoe: { cards: ["SECRET-SHOE"] },
        });

        expect(lines).toHaveLength(1);
        expect(lines[0].level).toBe("info");
        expect(lines[0].line).not.toMatch(/SECRET/);
        expect(JSON.parse(lines[0].line)).toEqual({
            timestamp: "2026-12-18T12:00:00.000Z",
            level: "info",
            message: "guest joined",
            metadata: {
                tableId: "t-1",
                guest: { guestId: "g-1", sessionToken: REDACTED_VALUE, recoveryCode: REDACTED_VALUE },
                events: [{ holeCard: REDACTED_VALUE, safe: 1 }],
                shoe: REDACTED_VALUE,
            },
        });
    });

    it("prevents custom JSON serialization from reintroducing secrets", () => {
        const metadata = { token: "private", toJSON: () => ({ token: "private" }) };
        expect(JSON.stringify(redactMetadata(metadata))).toBe(JSON.stringify({ token: "[REDACTED]" }));
    });

    it("filters messages below the configured level", () => {
        const levels: string[] = [];
        const logger = new RedactedLogger("info", (_line, level) => levels.push(level));

        logger.debug("hidden");
        logger.info("shown");
        logger.warn("warned");
        logger.error("errored");

        expect(levels).toEqual(["info", "warn", "error"]);
    });
});

describe("shared multiplayer modules", () => {
    it("imports PROTOCOL_VERSION from the client multiplayer package", () => {
        expect(PROTOCOL_VERSION).toBeGreaterThan(0);
    });
});
