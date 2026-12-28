import { CRAPS_ZONES } from "../../scenes/craps/CrapsLayout";
import { DEFAULT_CRAPS_RULES } from "../../games/craps/rules/CrapsRules";
import { crapsMessage, CrapsView, describeCrapsTable, nameOfSpot, RollOutcome } from "../CrapsMessages";

const BETTING: CrapsView = {
    phase: "betting",
    point: null,
    rules: DEFAULT_CRAPS_RULES,
    shownCents: 100_000,
    bets: {},
    chip: 5,
    spot: "pass",
    outcome: null,
    isOutcomeShown: false,
    refusal: null,
    canAdd: true,
    canClear: false,
    isOutOfFunds: false,
};
const POINT_MADE: RollOutcome = { dice: [2, 4], point: 6, isDecided: true, netCents: 1_100 };
const SEVEN_OUT: RollOutcome = { dice: [3, 4], point: 6, isDecided: true, netCents: -1_000 };
const NEW_POINT: RollOutcome = { dice: [4, 4], point: null, isDecided: false, netCents: 0 };
const ADVICE = "Out of chips. Use Reset Funds in Settings.";

const after = (outcome: RollOutcome): CrapsView => ({ ...BETTING, outcome, isOutcomeShown: true });

describe("crapsMessage", () => {
    it.each<[string, CrapsView, string]>([
        ["before the first bet", BETTING, "Bet the Pass Line to start"],
        ["with a point and no bets", { ...BETTING, point: 6 }, "The point is 6. Bet on Come, a number or the Field"],
        ["once there is a bet", { ...BETTING, bets: { pass: 5 } }, "Toss the dice, or press Roll"],
        [
            "when Odds would help",
            { ...BETTING, point: 6, bets: { pass: 5 } },
            "Tap the Pass Line to add Odds, or toss the dice",
        ],
        [
            "when Odds would help a bet against the dice",
            { ...BETTING, point: 6, bets: { dontPass: 5 } },
            "Tap Don't Pass to add Odds, or toss the dice",
        ],
        [
            "when there are Odds already",
            { ...BETTING, point: 6, bets: { pass: 5, passOdds: 5 } },
            "Toss the dice, or press Roll",
        ],
        ["with the dice in hand", { ...BETTING, phase: "holding" }, "Shake them, then flick away from you"],
        ["while the dice fly", { ...after(POINT_MADE), phase: "throwing" }, "No more bets"],
        ["after the point comes", after(POINT_MADE), "You rolled 6. You made the point. You win $11!"],
        ["after a seven", after(SEVEN_OUT), "You rolled 7. Seven out. You lose $10."],
        ["after a new point", after(NEW_POINT), "You rolled 8. The point is 8."],
        ["with nothing left to bet", { ...BETTING, isOutOfFunds: true }, ADVICE],
        ["without a bet to roll for", { ...BETTING, refusal: "noBets" }, "Make a bet first."],
        [
            "for a spot that opens later",
            { ...BETTING, spot: "come", refusal: "closed" },
            "Come opens once there is a point.",
        ],
        [
            "for a spot that chips only move to",
            { ...BETTING, spot: "come-6", refusal: "closed" },
            "Bet on Come. A roll of 6 moves the bet here.",
        ],
    ])("says what matters %s", (_when, view, text) => {
        expect(crapsMessage(view, "$").text).toBe(text);
    });

    it("lights up only when the player comes out ahead", () => {
        expect([POINT_MADE, SEVEN_OUT, NEW_POINT].map((outcome) => crapsMessage(after(outcome), "$").tone)).toEqual([
            "win",
            "neutral",
            "neutral",
        ]);
    });
});

describe("describeCrapsTable", () => {
    const say = (view: CrapsView, previous: CrapsView | null): string | null => describeCrapsTable(view, previous, "$");
    const keys = "Choose a chip with 1 to 4 and a spot with the arrow keys. Space bets, and Enter rolls the dice.";

    it("greets a player with where the round is, and with a roll they did not see the end of", () => {
        expect(say(BETTING, null)).toBe(`Craps. First roll. Funds $1000. ${keys}`);
        expect(say({ ...BETTING, point: 6, bets: { pass: 5, field: 5 } }, null)).toBe(
            `Craps. The point is 6. Your bets are $10. Funds $1000. ${keys}`,
        );
        expect(say(after(SEVEN_OUT), null)).toBe(
            `Craps. You rolled 7. Seven out. You lose $10. First roll. Funds $1000. ${keys}`,
        );
        expect(say({ ...after(NEW_POINT), point: 8 }, null)).toBe(
            `Craps. You rolled 8. The point is 8. Funds $1000. ${keys}`,
        );
    });

    it("keeps the roll to itself until the dice can be read, then says it with what to do next", () => {
        const throwing: CrapsView = { ...BETTING, phase: "throwing", bets: { pass: 10 } };
        expect(say(throwing, { ...BETTING, bets: { pass: 10 } })).toBeNull();
        expect(say(after(SEVEN_OUT), throwing)).toBe(
            "You rolled 7. Seven out. You lose $10. Funds $1000. Bet the Pass Line to start.",
        );
    });

    it("names each spot with what it pays and what is on it", () => {
        const at = (view: Partial<CrapsView>): string | null =>
            say({ ...BETTING, ...view }, { ...BETTING, ...view, spot: "field" });
        expect(at({ spot: "place-4" })).toBe("Place 4. Pays 9 to 5. No bet.");
        expect(at({ spot: "pass", bets: { pass: 10, passOdds: 20 }, point: 5 })).toBe(
            "Pass Line. Odds pay 3 to 2. Bet $10, Odds $20.",
        );
        expect(at({ spot: "dontCome-10", bets: { "dontCome-10": 5 }, point: 5 })).toBe(
            "Don't Come on 10. Odds pay 1 to 2. Bet $5.",
        );
        expect(say({ ...BETTING, spot: "field" }, BETTING)).toBe(
            "Field. Pays 1 to 1, but 2 to 1 on 2 and 3 to 1 on 12. No bet.",
        );
    });

    it("says each change to the bets, the chip and the funds, and every refusal once", () => {
        expect(say({ ...BETTING, bets: { pass: 5 }, shownCents: 99_500 }, BETTING)).toBe(
            "Pass Line. Bet $5. Total $5. Funds $995.",
        );
        expect(say({ ...BETTING, chip: 100 }, BETTING)).toBe("$100 chip.");
        const refused: CrapsView = { ...BETTING, refusal: "noBets" };
        expect(say(refused, BETTING)).toBe("Make a bet first.");
        expect(say({ ...refused }, refused)).toBeNull();
    });

    it("has a name of its own for every spot", () => {
        expect(new Set(CRAPS_ZONES.map(({ id }) => nameOfSpot(id))).size).toBe(CRAPS_ZONES.length);
    });
});
