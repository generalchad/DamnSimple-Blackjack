export const GUEST_CREATE_CATEGORY = "guest-create";
export const GUEST_CREATE_GLOBAL_CATEGORY = "guest-create-global";
const GUEST_CREATE_WINDOW_MS = 15 * 60 * 1000;

/** Category for recovery-code redemption attempts from one client IP. */
export const RECOVERY_REDEEM_CATEGORY = "recovery-redeem";
/** Category for recovery-code redemption attempts across all client IPs. */
export const RECOVERY_REDEEM_GLOBAL_CATEGORY = "recovery-redeem-global";
export const RECOVERY_REDEEM_LIMIT = 5;
export const RECOVERY_REDEEM_GLOBAL_LIMIT = 100;
export const RECOVERY_REDEEM_WINDOW_MS = 15 * 60 * 1000;

export interface RateLimitRule {
    readonly limit: number;
    readonly windowMs: number;
}

export interface RateLimitResult {
    readonly allowed: boolean;
    /** Milliseconds until the next attempt can succeed; zero when allowed. */
    readonly retryAfterMs: number;
}

export interface RateLimiterOptions {
    readonly rules?: Readonly<Record<string, RateLimitRule>> | undefined;
    readonly now?: (() => number) | undefined;
}

export const DEFAULT_RATE_LIMIT_RULES: Readonly<Record<string, RateLimitRule>> = Object.freeze({
    // Allow a full group behind a shared address to join together.
    [GUEST_CREATE_CATEGORY]: Object.freeze({ limit: 60, windowMs: GUEST_CREATE_WINDOW_MS }),
    [GUEST_CREATE_GLOBAL_CATEGORY]: Object.freeze({ limit: 600, windowMs: GUEST_CREATE_WINDOW_MS }),
    [RECOVERY_REDEEM_CATEGORY]: Object.freeze({
        limit: RECOVERY_REDEEM_LIMIT,
        windowMs: RECOVERY_REDEEM_WINDOW_MS,
    }),
    [RECOVERY_REDEEM_GLOBAL_CATEGORY]: Object.freeze({
        limit: RECOVERY_REDEEM_GLOBAL_LIMIT,
        windowMs: RECOVERY_REDEEM_WINDOW_MS,
    }),
});

function assertRule(category: string, rule: RateLimitRule): void {
    if (!Number.isSafeInteger(rule.limit) || rule.limit <= 0) {
        throw new RangeError(`Rate limit "${category}" must have a positive integer limit.`);
    }
    if (!Number.isSafeInteger(rule.windowMs) || rule.windowMs <= 0) {
        throw new RangeError(`Rate limit "${category}" must have a positive integer windowMs.`);
    }
}

/**
 * Sliding-window rate limiter with an injectable clock. Allowed attempts are recorded; denied
 * attempts are not, so retrying while blocked does not extend the block forever.
 */
export class RateLimiter {
    private readonly rules: Readonly<Record<string, RateLimitRule>>;
    private readonly now: () => number;
    private readonly attempts = new Map<string, number[]>();

    public constructor(options?: RateLimiterOptions);
    public constructor(rules: Readonly<Record<string, RateLimitRule>>, now?: (() => number) | undefined);
    public constructor(
        optionsOrRules: RateLimiterOptions | Readonly<Record<string, RateLimitRule>> = {},
        nowOption?: (() => number) | undefined,
    ) {
        const keys = Object.keys(optionsOrRules);
        const isOptions = nowOption === undefined && keys.every((key) => key === "rules" || key === "now");
        if (isOptions) {
            const options = optionsOrRules as RateLimiterOptions;
            this.rules = options.rules ?? DEFAULT_RATE_LIMIT_RULES;
            this.now = options.now ?? Date.now;
        } else {
            this.rules = optionsOrRules as Readonly<Record<string, RateLimitRule>>;
            this.now = nowOption ?? Date.now;
        }
        for (const [category, rule] of Object.entries(this.rules)) {
            assertRule(category, rule);
        }
    }

    /** Number of active buckets currently held in memory. */
    public get bucketCount(): number {
        return this.attempts.size;
    }

    /**
     * Consumes one attempt for `key` in `category`. Returns whether the attempt is allowed and,
     * when it is denied, how long until a window slot frees up.
     */
    public check(key: string, category: string): RateLimitResult {
        return this.checkAll([{ key, category }]);
    }

    /** Charge all buckets together so a global rejection never uses a client's next slot. */
    public checkAll(buckets: readonly { key: string; category: string }[]): RateLimitResult {
        const nowMs = this.now();
        const pending = new Map<string, number[]>();
        let retryAfterMs = 0;
        for (const { key, category } of buckets) {
            const rule = this.rules[category];
            if (rule === undefined) {
                throw new Error(`Unknown rate limit category "${category}".`);
            }
            const bucketKey = `${category}\u0000${key}`;
            const timestamps = this.attempts.get(bucketKey) ?? [];
            this.trimExpired(timestamps, nowMs - rule.windowMs);
            if (timestamps.length >= rule.limit) {
                retryAfterMs = Math.max(retryAfterMs, timestamps[0] + rule.windowMs - nowMs);
            }
            pending.set(bucketKey, timestamps);
        }
        if (retryAfterMs > 0) {
            return { allowed: false, retryAfterMs };
        }
        for (const [bucketKey, timestamps] of pending) {
            timestamps.push(nowMs);
            this.attempts.set(bucketKey, timestamps);
        }
        return { allowed: true, retryAfterMs: 0 };
    }

    /**
     * Trims expired timestamps across all buckets and deletes buckets that are now empty.
     * Returns how many buckets were removed.
     */
    public pruneExpired(nowMs: number = this.now()): number {
        let removedBuckets = 0;
        for (const [bucketKey, timestamps] of this.attempts) {
            const separatorIndex = bucketKey.indexOf("\u0000");
            const category = separatorIndex === -1 ? bucketKey : bucketKey.slice(0, separatorIndex);
            const rule = this.rules[category];
            if (rule === undefined) {
                this.attempts.delete(bucketKey);
                removedBuckets += 1;
                continue;
            }
            this.trimExpired(timestamps, nowMs - rule.windowMs);
            if (timestamps.length === 0) {
                this.attempts.delete(bucketKey);
                removedBuckets += 1;
            }
        }
        return removedBuckets;
    }

    private trimExpired(timestamps: number[], expiredCutoffMs: number): void {
        let firstLiveIndex = 0;
        while (firstLiveIndex < timestamps.length && timestamps[firstLiveIndex] <= expiredCutoffMs) {
            firstLiveIndex += 1;
        }
        if (firstLiveIndex > 0) {
            timestamps.splice(0, firstLiveIndex);
        }
    }
}
