import { CrapsBet, CrapsBets, Point, settleBets } from "../CrapsBets";
import { CRAPS_RULES, CrapsRules, DEFAULT_CRAPS_RULES } from "../CrapsRules";
import { describeCraps } from "../CrapsText";

const textOf = (rules: CrapsRules): string => describeCraps(rules).join(" ");

/** What a bet of 100 wins for each chip on it. */
function winOf(bet: CrapsBet, total: number, point: Point, rules: CrapsRules, others: CrapsBets = {}): number {
    const { payoutCents, keptCents, stakeCents } = settleBets({ ...others, [bet]: 100 }, total, point, rules).results[
        bet
    ]!;
    return (payoutCents + keptCents - stakeCents) / stakeCents;
}

describe("describeCraps", () => {
    it("says something else for every choice a player can make", () => {
        for (const [id, { choices }] of Object.entries(CRAPS_RULES.options)) {
            const texts = choices.map(({ value }) => textOf({ ...DEFAULT_CRAPS_RULES, [id]: value }));
            expect(new Set(texts).size).toBe(choices.length);
        }
    });

    it.each([
        ["twelve", "2:1 on 2 and 3:1 on 12"],
        ["two", "3:1 on 2 and 2:1 on 12"],
        ["none", "2:1 on 2 and 12"],
    ] as const)("promises what the Field pays when %s pays triple", (fieldTriple, words) => {
        const rules = { ...DEFAULT_CRAPS_RULES, fieldTriple };
        expect(textOf(rules)).toContain(words);
        expect([2, 12].map((total) => winOf("field", total, null, rules))).toEqual(
            { twelve: [2, 3], two: [3, 2], none: [2, 2] }[fieldTriple],
        );
    });

    it.each([
        ["twelve", 12, "first roll of 2 or 3, comes back on 12"],
        ["two", 2, "first roll of 3 or 12, comes back on 2"],
    ] as const)("names the roll that returns a Don't bet when it is %s", (barred, total, words) => {
        const rules = { ...DEFAULT_CRAPS_RULES, barred };
        expect(textOf(rules)).toContain(words);
        expect(winOf("dontPass", total, null, rules)).toBe(0);
    });

    it("promises what Place bets, Odds and the one-roll bets pay", () => {
        const text = textOf(DEFAULT_CRAPS_RULES);
        expect(text).toContain("They pay 9:5 on 4 and 10, 7:5 on 5 and 9, and 7:6 on 6 and 8");
        expect(text).toContain("They pay 2:1 on 4 and 10, 3:2 on 5 and 9, and 6:5 on 6 and 8");
        expect(text).toContain("Any Seven pays 4:1, and Any Craps, on 2, 3 or 12, pays 7:1");
        expect(winOf("place-10", 10, 6, DEFAULT_CRAPS_RULES)).toBeCloseTo(9 / 5);
        expect(winOf("place-5", 5, 6, DEFAULT_CRAPS_RULES)).toBeCloseTo(7 / 5);
        expect(winOf("passOdds", 9, 9, DEFAULT_CRAPS_RULES, { pass: 100 })).toBeCloseTo(3 / 2);
        expect(winOf("anySeven", 7, 6, DEFAULT_CRAPS_RULES)).toBe(4);
        expect(winOf("anyCraps", 3, 6, DEFAULT_CRAPS_RULES)).toBe(7);
        expect(textOf({ ...DEFAULT_CRAPS_RULES, placeTensPay: "19-to-10" })).toContain("They pay 9½:5 on 4 and 10");
    });

    it("gives the most Odds, by number only where it differs", () => {
        expect(textOf(DEFAULT_CRAPS_RULES)).toContain(
            "up to 3 times your bet on 4 and 10, 4 times on 5 and 9, and 5 times on 6 and 8",
        );
        expect(textOf({ ...DEFAULT_CRAPS_RULES, oddsLimit: "10x" })).toContain("up to 10 times your bet.");
    });
});
