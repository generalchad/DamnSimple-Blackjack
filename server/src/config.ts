import { URL } from "node:url";

export const LOG_LEVELS = ["debug", "info", "warn", "error"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export type NodeEnvironment = "development" | "production" | "test";

export const DEFAULT_PORT = 3001;
export const DEFAULT_HOST = "127.0.0.1";
export const DEFAULT_DB_PATH = "./data/dsb-multiplayer.sqlite";
export const DEFAULT_MAX_TABLES = 50;
export const DEFAULT_MAX_SEATS = 7;
export const DEFAULT_SESSION_TTL_DAYS = 30;
export const DEFAULT_LOG_LEVEL: LogLevel = "info";

export interface ServerConfig {
    readonly nodeEnv: NodeEnvironment;
    readonly port: number;
    readonly host: string;
    readonly dbPath: string;
    readonly allowedOrigins: readonly string[];
    readonly cookieSecure: boolean;
    /** Trust the rightmost X-Forwarded-For entry. Enable only behind one reverse proxy you control. */
    readonly trustProxy: boolean;
    readonly maxTables: number;
    readonly maxSeats: 6 | 7;
    /** The most players on the shared casino floor at once. Zero turns it off. */
    readonly maxFloorPlayers: number;
    readonly sessionTtlDays: number;
    readonly logLevel: LogLevel;
}

function readTrimmed(env: NodeJS.ProcessEnv, key: string): string | undefined {
    const raw = env[key];
    return raw === undefined ? undefined : raw.trim();
}

function parseNonEmptyString(env: NodeJS.ProcessEnv, key: string, defaultValue: string): string {
    const raw = readTrimmed(env, key);
    if (raw === undefined) {
        return defaultValue;
    }
    if (raw.length === 0) {
        throw new Error(`${key} must not be empty.`);
    }
    return raw;
}

function parseInteger(
    env: NodeJS.ProcessEnv,
    key: string,
    defaultValue: number,
    range: { min: number; max?: number },
): number {
    const raw = readTrimmed(env, key);
    if (raw === undefined) {
        return defaultValue;
    }
    if (!/^[0-9]+$/.test(raw)) {
        throw new Error(`${key} must be an integer, received "${raw}".`);
    }
    const value = Number(raw);
    if (!Number.isSafeInteger(value)) {
        throw new Error(`${key} is outside the safe integer range: "${raw}".`);
    }
    if (value < range.min || (range.max !== undefined && value > range.max)) {
        const bounds = range.max === undefined ? `>= ${range.min}` : `between ${range.min} and ${range.max}`;
        throw new Error(`${key} must be ${bounds}, received ${value}.`);
    }
    return value;
}

function parseBoolean(env: NodeJS.ProcessEnv, key: string, defaultValue: boolean): boolean {
    const raw = readTrimmed(env, key);
    if (raw === undefined) {
        return defaultValue;
    }
    if (raw.toLowerCase() === "true") {
        return true;
    }
    if (raw.toLowerCase() === "false") {
        return false;
    }
    throw new Error(`${key} must be "true" or "false", received "${raw}".`);
}

function parseNodeEnvironment(env: NodeJS.ProcessEnv): NodeEnvironment {
    const raw = readTrimmed(env, "NODE_ENV");
    if (raw === undefined) {
        return "development";
    }
    if (raw === "development" || raw === "production" || raw === "test") {
        return raw;
    }
    throw new Error(`NODE_ENV must be "development", "production", or "test", received "${raw}".`);
}

function parseLogLevel(env: NodeJS.ProcessEnv): LogLevel {
    const raw = readTrimmed(env, "LOG_LEVEL");
    if (raw === undefined) {
        return DEFAULT_LOG_LEVEL;
    }
    const normalized = raw.toLowerCase();
    if ((LOG_LEVELS as readonly string[]).includes(normalized)) {
        return normalized as LogLevel;
    }
    throw new Error(`LOG_LEVEL must be one of ${LOG_LEVELS.join(", ")}, received "${raw}".`);
}

function parseOrigin(raw: string): string {
    if (raw.includes("*")) {
        throw new Error(`ALLOWED_ORIGINS entries must be explicit origins, received "${raw}".`);
    }
    let parsed: URL;
    try {
        parsed = new URL(raw);
    } catch {
        throw new Error(`ALLOWED_ORIGINS entry "${raw}" is not a valid URL origin.`);
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new Error(`ALLOWED_ORIGINS entry "${raw}" must use http or https.`);
    }
    if (parsed.username !== "" || parsed.password !== "") {
        throw new Error(`ALLOWED_ORIGINS entry "${raw}" must not contain credentials.`);
    }
    if (parsed.search !== "" || parsed.hash !== "") {
        throw new Error(`ALLOWED_ORIGINS entry "${raw}" must not contain a query or fragment.`);
    }
    if (parsed.pathname !== "/" && parsed.pathname !== "") {
        throw new Error(`ALLOWED_ORIGINS entry "${raw}" must be an origin without a path.`);
    }
    // URL silently fixes missing slashes and resolves dot segments.
    if (!/^https?:\/\/[^/\\?#@\s]+\/?$/i.test(raw)) {
        throw new Error("ALLOWED_ORIGINS entries must be explicit HTTP origins.");
    }
    return parsed.origin;
}

function parseAllowedOrigins(env: NodeJS.ProcessEnv, nodeEnv: NodeEnvironment): readonly string[] {
    const raw = readTrimmed(env, "ALLOWED_ORIGINS");
    const origins: string[] = [];
    if (raw !== undefined) {
        for (const entry of raw.split(",")) {
            const trimmed = entry.trim();
            if (trimmed.length > 0) {
                origins.push(parseOrigin(trimmed));
            }
        }
    }
    const uniqueOrigins = Object.freeze([...new Set(origins)]);
    if (nodeEnv === "production" && uniqueOrigins.length === 0) {
        throw new Error("ALLOWED_ORIGINS is required in production.");
    }
    return uniqueOrigins;
}

/**
 * Reads and validates server configuration from environment variables. Invalid or unsafe
 * values throw instead of falling back so a misconfigured production service fails to boot.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
    const nodeEnv = parseNodeEnvironment(env);
    const maxSeats = parseInteger(env, "MAX_SEATS", DEFAULT_MAX_SEATS, { min: 1 });
    if (maxSeats !== 6 && maxSeats !== 7) {
        throw new Error(`MAX_SEATS must be 6 or 7, received ${maxSeats}.`);
    }
    const maxTables = parseInteger(env, "MAX_TABLES", DEFAULT_MAX_TABLES, { min: 1 });

    return Object.freeze({
        nodeEnv,
        port: parseInteger(env, "PORT", DEFAULT_PORT, { min: 1, max: 65535 }),
        host: parseNonEmptyString(env, "HOST", DEFAULT_HOST),
        dbPath: parseNonEmptyString(env, "DB_PATH", DEFAULT_DB_PATH),
        allowedOrigins: parseAllowedOrigins(env, nodeEnv),
        cookieSecure: parseBoolean(env, "COOKIE_SECURE", nodeEnv === "production"),
        trustProxy: parseBoolean(env, "TRUST_PROXY", false),
        maxTables,
        maxSeats,
        // MAX_TABLES already says how many connections the site can carry, so the floor starts from the same number.
        maxFloorPlayers: parseInteger(env, "MAX_FLOOR_PLAYERS", maxTables * maxSeats, { min: 0 }),
        sessionTtlDays: parseInteger(env, "SESSION_TTL_DAYS", DEFAULT_SESSION_TTL_DAYS, { min: 1 }),
        logLevel: parseLogLevel(env),
    });
}
