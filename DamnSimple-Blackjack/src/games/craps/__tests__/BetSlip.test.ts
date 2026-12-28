import { addChip, betOn, CrapsSpot, removeChip, SlipStep } from "../BetSlip";
import { CrapsBets, Point } from "../rules/CrapsBets";
import { CrapsRules, DEFAULT_CRAPS_RULES } from "../rules/CrapsRules";

const add = (
    bets: CrapsBets,
    spot: CrapsSpot,
    chip: number,
    point: Point = null,
    { funds = 1000, rules = DEFAULT_CRAPS_RULES }: { funds?: number; rules?: CrapsRules } = {},
): SlipStep => addChip(bets, spot, chip, { point, rules, funds });

describe("chips on a Craps table", () => {
    it("go on the spot, and add up", () => {
        expect(add({}, "pass", 25)).toEqual({ bets: { pass: 25 } });
        expect(add({ pass: 25 }, "field", 5)).toEqual({ bets: { pass: 25, field: 5 } });
        expect(add({ field: 5 }, "field", 5)).toEqual({ bets: { field: 10 } });
    });

    it("become Odds once the bet under them has a number", () => {
        expect(betOn("pass", { pass: 10 }, null)).toBe("pass");
        expect(betOn("pass", { pass: 10 }, 6)).toBe("passOdds");
        expect(betOn("come", { come: 10 }, 6)).toBe("come");
        expect(betOn("come-4", { "come-4": 10 }, 6)).toBe("comeOdds-4");
        expect(add({ pass: 10 }, "pass", 25, 6)).toEqual({ bets: { pass: 10, passOdds: 25 } });
        expect(add({ "dontCome-4": 10 }, "dontCome-4", 5, 6)).toEqual({
            bets: { "dontCome-4": 10, "dontComeOdds-4": 5 },
        });
    });

    it("stop at the most Odds that the rules allow", () => {
        expect(add({ pass: 10, passOdds: 25 }, "pass", 100, 6)).toEqual({ bets: { pass: 10, passOdds: 50 } });
        expect(add({ pass: 10, passOdds: 50 }, "pass", 5, 6)).toEqual({ refusal: "oddsLimit" });
        const rules: CrapsRules = { ...DEFAULT_CRAPS_RULES, oddsLimit: "1x" };
        expect(add({ pass: 10 }, "pass", 100, 6, { rules })).toEqual({ bets: { pass: 10, passOdds: 10 } });
    });

    it("wait for the right moment of the round", () => {
        expect(add({}, "come", 5)).toEqual({ refusal: "closed" });
        expect(add({}, "pass", 5, 6)).toEqual({ refusal: "closed" });
        expect(add({}, "come-6", 5, 6)).toEqual({ refusal: "closed" });
        expect(add({}, "come", 5, 6)).toEqual({ bets: { come: 5 } });
        expect(add({}, "place-6", 5)).toEqual({ bets: { "place-6": 5 } });
    });

    it("are never more than the player has, nor a bet too small to make", () => {
        expect(add({ pass: 30 }, "field", 100, null, { funds: 60 })).toEqual({ bets: { pass: 30, field: 30 } });
        expect(add({ pass: 30 }, "field", 100, null, { funds: 34 })).toEqual({ refusal: "funds" });
        expect(add({ pass: 30 }, "pass", 100, null, { funds: 34 })).toEqual({ bets: { pass: 34 } });
        expect(add({ pass: 30 }, "field", 5, null, { funds: 30 })).toEqual({ refusal: "funds" });
    });

    it("come back off, Odds first, while the dice do not hold them", () => {
        expect(removeChip({ pass: 30 }, "pass", 25, null)).toEqual({ bets: { pass: 5 } });
        expect(removeChip({ pass: 27 }, "pass", 25, null)).toEqual({ bets: {} });
        expect(removeChip({ pass: 10, passOdds: 25 }, "pass", 25, 6)).toEqual({ bets: { pass: 10 } });
        expect(removeChip({ pass: 10 }, "pass", 5, 6)).toEqual({ refusal: "committed" });
        expect(removeChip({ pass: 10 }, "field", 5, 6)).toEqual({ bets: { pass: 10 } });
    });
});
