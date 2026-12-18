import type { LogLevel } from "./config";

export type { LogLevel };

export const REDACTED_VALUE = "[REDACTED]";

const CIRCULAR_VALUE = "[Circular]";

const SENSITIVE_KEY_FRAGMENTS = ["cookie", "token", "recoverycode", "codehash", "session", "holecard", "shoe"] as const;

const LOG_LEVEL_PRIORITY: Readonly<Record<LogLevel, number>> = {
    debug: 0,
    info: 1,
    warn: 2,
    error: 3,
};

function normalizeKey(key: string): string {
    return key.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Returns true when a metadata key names a secret or private game-state field. */
export function isSensitiveKey(key: string): boolean {
    const normalized = normalizeKey(key);
    return SENSITIVE_KEY_FRAGMENTS.some((fragment) => normalized.includes(fragment));
}

function redactValue(value: unknown, ancestors: WeakSet<object>): unknown {
    // A custom toJSON could return the original, unredacted metadata.
    if (typeof value === "function") return undefined;
    if (typeof value === "bigint") {
        return value.toString();
    }
    if (value === null || typeof value !== "object") {
        return value;
    }
    if (value instanceof Date) {
        return value.toISOString();
    }
    if (ancestors.has(value)) {
        return CIRCULAR_VALUE;
    }
    ancestors.add(value);

    let redacted: unknown;
    if (Array.isArray(value)) {
        redacted = value.map((item) => redactValue(item, ancestors));
    } else {
        redacted = Object.fromEntries(
            Object.entries(value).map(([key, child]) => [
                key,
                isSensitiveKey(key) ? REDACTED_VALUE : redactValue(child, ancestors),
            ]),
        );
    }

    ancestors.delete(value);
    return redacted;
}

/** Copies metadata, replacing values under sensitive keys at any nesting depth with `[REDACTED]`. */
export function redactMetadata(value: unknown): unknown {
    return redactValue(value, new WeakSet<object>());
}

export interface LogRecord {
    readonly timestamp: string;
    readonly level: LogLevel;
    readonly message: string;
    readonly metadata?: unknown;
}

export type LogSink = (line: string, level: LogLevel) => void;

function writeToConsole(line: string, level: LogLevel): void {
    if (level === "error") {
        console.error(line);
        return;
    }
    if (level === "warn") {
        console.warn(line);
        return;
    }
    console.log(line);
}

/**
 * Structured single-line JSON logger that redacts sensitive metadata before it reaches
 * the sink, so session tokens, recovery codes, cookies, shoes and hole cards stay private.
 */
export class RedactedLogger {
    private readonly threshold: number;
    private readonly sink: LogSink;
    private readonly clock: () => Date;

    public constructor(level: LogLevel = "info", sink: LogSink = writeToConsole, clock: () => Date = () => new Date()) {
        this.threshold = LOG_LEVEL_PRIORITY[level];
        this.sink = sink;
        this.clock = clock;
    }

    public debug(message: string, metadata?: unknown): void {
        this.log("debug", message, metadata);
    }

    public info(message: string, metadata?: unknown): void {
        this.log("info", message, metadata);
    }

    public warn(message: string, metadata?: unknown): void {
        this.log("warn", message, metadata);
    }

    public error(message: string, metadata?: unknown): void {
        this.log("error", message, metadata);
    }

    public log(level: LogLevel, message: string, metadata?: unknown): void {
        if (LOG_LEVEL_PRIORITY[level] < this.threshold) {
            return;
        }
        const timestamp = this.clock().toISOString();
        const record: LogRecord =
            metadata === undefined
                ? { timestamp, level, message }
                : { timestamp, level, message, metadata: redactMetadata(metadata) };
        this.sink(JSON.stringify(record), level);
    }
}
