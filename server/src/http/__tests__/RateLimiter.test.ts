import {
    DEFAULT_RATE_LIMIT_RULES,
    RECOVERY_REDEEM_CATEGORY,
    RECOVERY_REDEEM_GLOBAL_CATEGORY,
    RECOVERY_REDEEM_GLOBAL_LIMIT,
    RECOVERY_REDEEM_LIMIT,
    RECOVERY_REDEEM_WINDOW_MS,
    RateLimiter,
} from "../RateLimiter";

describe("RateLimiter", () => {
    it("allows attempts up to the limit and reports retry time once exhausted", () => {
        let nowMs = 10_000;
        const limiter = new RateLimiter({
            rules: { test: { limit: 2, windowMs: 1_000 } },
            now: () => nowMs,
        });

        expect(limiter.check("client", "test")).toEqual({ allowed: true, retryAfterMs: 0 });
        expect(limiter.check("client", "test")).toEqual({ allowed: true, retryAfterMs: 0 });
        expect(limiter.check("client", "test")).toEqual({ allowed: false, retryAfterMs: 1_000 });

        nowMs += 400;
        expect(limiter.check("client", "test")).toEqual({ allowed: false, retryAfterMs: 600 });

        nowMs += 600;
        expect(limiter.check("client", "test")).toEqual({ allowed: true, retryAfterMs: 0 });
    });

    it("keeps keys and categories independent", () => {
        const limiter = new RateLimiter({
            rules: {
                first: { limit: 1, windowMs: 100 },
                second: { limit: 1, windowMs: 100 },
            },
            now: () => 0,
        });

        expect(limiter.check("one", "first").allowed).toBe(true);
        expect(limiter.check("one", "first").allowed).toBe(false);
        expect(limiter.check("two", "first").allowed).toBe(true);
        expect(limiter.check("one", "second").allowed).toBe(true);
    });

    it("prunes expired empty buckets while preserving live and partially expired buckets", () => {
        let nowMs = 1_000;
        const limiter = new RateLimiter({
            rules: { test: { limit: 2, windowMs: 1_000 } },
            now: () => nowMs,
        });

        expect(limiter.check("expired-ip", "test").allowed).toBe(true);
        expect(limiter.check("partial-ip", "test").allowed).toBe(true);

        nowMs = 1_600;
        expect(limiter.check("partial-ip", "test").allowed).toBe(true);
        expect(limiter.check("live-ip", "test").allowed).toBe(true);
        expect(limiter.bucketCount).toBe(3);

        // At 2_000, the 1_000 attempts expire: expired-ip is empty, partial-ip keeps its 1_600 attempt.
        nowMs = 2_000;
        expect(limiter.pruneExpired()).toBe(1);
        expect(limiter.bucketCount).toBe(2);

        // partial-ip has 1 live attempt left, so 1 more succeeds and the next is denied.
        expect(limiter.check("partial-ip", "test").allowed).toBe(true);
        expect(limiter.check("partial-ip", "test").allowed).toBe(false);
        expect(limiter.check("live-ip", "test").allowed).toBe(true);

        nowMs = 3_000;
        expect(limiter.pruneExpired()).toBe(2);
        expect(limiter.bucketCount).toBe(0);
        expect(limiter.pruneExpired()).toBe(0);
    });

    it("ships the five-per-ip and one-hundred-global recovery limits", () => {
        expect(DEFAULT_RATE_LIMIT_RULES[RECOVERY_REDEEM_CATEGORY]).toEqual({
            limit: RECOVERY_REDEEM_LIMIT,
            windowMs: RECOVERY_REDEEM_WINDOW_MS,
        });
        expect(DEFAULT_RATE_LIMIT_RULES[RECOVERY_REDEEM_GLOBAL_CATEGORY]).toEqual({
            limit: RECOVERY_REDEEM_GLOBAL_LIMIT,
            windowMs: RECOVERY_REDEEM_WINDOW_MS,
        });
        expect(RECOVERY_REDEEM_LIMIT).toBe(5);
        expect(RECOVERY_REDEEM_GLOBAL_LIMIT).toBe(100);
        expect(RECOVERY_REDEEM_WINDOW_MS).toBe(15 * 60 * 1000);
    });
});
