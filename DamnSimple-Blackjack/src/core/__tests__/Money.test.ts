import {
    centsToChips,
    chipsToCents,
    formatCents,
    formatChips,
    maxWholeChipBet,
    requireWholeCents,
    splitCents,
    winningsAtOdds,
    winningsRoundedDown,
} from "../Money";

const INVALID_AMOUNTS = [-1, 10.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1];

describe("Money", () => {
    it("converts whole chips to cents and back", () => {
        expect(chipsToCents(0)).toBe(0);
        expect(chipsToCents(21)).toBe(2100);
        expect(centsToChips(1050)).toBe(10.5);
        expect(centsToChips(1005)).toBe(10.05);
    });

    it.each(INVALID_AMOUNTS)("rejects %p as an amount", (amount) => {
        expect(() => chipsToCents(amount)).toThrow(RangeError);
        expect(() => winningsAtOdds(amount, { pays: 1, per: 1 })).toThrow(RangeError);
        expect(() => splitCents(amount, 2)).toThrow(RangeError);
        expect(() => formatCents(amount, "$")).toThrow(RangeError);
    });

    it("rounds a bet down to the whole chips a balance covers", () => {
        expect(maxWholeChipBet(1099)).toBe(10);
        expect(maxWholeChipBet(99)).toBe(0);
        expect(maxWholeChipBet(-500)).toBe(0);
    });

    describe("requireWholeCents", () => {
        it("absorbs binary drift", () => {
            expect(1.1 * 100).not.toBe(110);
            expect(requireWholeCents(1.1 * 100, "Payout")).toBe(110);
        });

        it.each([10.5, 0.001, Number.NaN, Number.POSITIVE_INFINITY])("rejects %p", (cents) => {
            expect(() => requireWholeCents(cents, "Payout")).toThrow(/Payout is not a whole number of cents/);
        });
    });

    describe("winningsAtOdds", () => {
        it.each([
            ["3:2 blackjack on $15", 1500, { pays: 3, per: 2 }, 2250],
            ["6:5 blackjack on $1", 100, { pays: 6, per: 5 }, 120],
            ["19:20 banker on $1", 100, { pays: 19, per: 20 }, 95],
            ["19:20 banker on $37", 3700, { pays: 19, per: 20 }, 3515],
            ["35:1 straight up on $5", 500, { pays: 35, per: 1 }, 17_500],
        ])("pays %s exactly", (_bet, stake, odds, winnings) => {
            expect(winningsAtOdds(stake, odds)).toBe(winnings);
        });

        it("throws instead of rounding a fraction of a cent", () => {
            expect(() => winningsAtOdds(101, { pays: 19, per: 20 })).toThrow(/not a whole number of cents/);
        });

        it.each([
            { pays: 1, per: 0 },
            { pays: 1.5, per: 1 },
            { pays: -1, per: 1 },
        ])("rejects odds of $pays:$per", (odds) => {
            expect(() => winningsAtOdds(100, odds)).toThrow(/whole-number odds/);
        });
    });

    describe("splitCents", () => {
        it.each([
            [1000, 2, [500, 500]],
            [1001, 2, [501, 500]],
            [1000, 3, [334, 333, 333]],
            [1, 3, [1, 0, 0]],
            [0, 2, [0, 0]],
        ])("splits %i cents %i ways without losing one", (amount, shares, expected) => {
            const split = splitCents(amount, shares);
            expect(split).toEqual(expected);
            expect(split.reduce((sum, share) => sum + share, 0)).toBe(amount);
        });

        it.each([0, -1, 1.5])("rejects %p shares", (shares) => {
            expect(() => splitCents(100, shares)).toThrow(/at least one share/);
        });
    });

    it.each([
        [500, { pays: 7, per: 6 }, 583],
        [1200, { pays: 7, per: 6 }, 1400],
        [500, { pays: 2, per: 3 }, 333],
        [100_000_000_000, { pays: 19, per: 10 }, 190_000_000_000],
        [0, { pays: 7, per: 6 }, 0],
    ])("rounds the winnings on %i cents at %p down to %i", (stake, odds, winnings) => {
        expect(winningsRoundedDown(stake, odds)).toBe(winnings);
    });

    it.each([
        [0, "$0"],
        [2500, "$25"],
        [1050, "$10.50"],
        [1005, "$10.05"],
        [5, "$0.05"],
    ])("formats %i cents as %s", (cents, text) => {
        expect(formatCents(cents, "$")).toBe(text);
    });

    it.each([
        [0, "$0"],
        [1000, "$1000"],
        [37.5, "$37.50"],
        [10.05, "$10.05"],
        [0.1 + 0.2, "$0.30"],
        [1e300, "$90071992547409.91"],
    ])("formats %p chips as %s", (chips, text) => {
        expect(formatChips(chips, "$")).toBe(text);
    });
});
