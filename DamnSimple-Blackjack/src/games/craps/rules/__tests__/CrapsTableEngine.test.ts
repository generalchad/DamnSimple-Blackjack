import { DieFace } from "../../../../core/dice/Dice";
import { hasUndecidedBets, stakeCents } from "../../../../core/SharedBets";
import { CRAPS_BETS, CrapsBet, CrapsBets, Point } from "../CrapsBets";
import { CRAPS_ENGINE } from "../CrapsEngine";
import { CRAPS_RULES, CrapsRules, DEFAULT_CRAPS_RULES } from "../CrapsRules";
import { betsToPlayOut, CrapsState, NEW_CRAPS_TABLE, placeBets, rollRound, settleSeat } from "../CrapsTableEngine";
import { readCrapsState } from "../SavedCraps";

function seededInt(seed: number): (max: number) => number {
    let state = seed;
    return (max) => {
        state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
        return Math.floor((state / 2 ** 32) * max);
    };
}

const RULES = DEFAULT_CRAPS_RULES;
const table = (point: Point, bets: CrapsBets = {}): CrapsState => ({ ...NEW_CRAPS_TABLE, point, bets: { a: bets } });

function roll(state: CrapsState, dice: [DieFace, DieFace], rules = RULES) {
    const faces = [...dice];
    const { state: after, payoutsCents } = rollRound(state, rules, () => faces.shift()! - 1);
    return { point: after.point, bets: after.bets.a ?? {}, paid: payoutsCents.a ?? 0, state: after };
}

const place = (state: CrapsState, bets: CrapsBets, cents = 1_000_000, rules = RULES) =>
    placeBets(state, "a", bets, cents, rules);

describe("a roll", () => {
    it("sets the point, keeps it, and clears it on the same number or a seven", () => {
        expect(roll(table(null), [2, 2]).point).toBe(4);
        expect(roll(table(null), [5, 2]).point).toBeNull();
        expect(roll(table(null), [6, 5]).point).toBeNull();
        expect(roll(table(4), [6, 4]).point).toBe(4);
        expect(roll(table(4), [1, 3]).point).toBeNull();
        expect(roll(table(4), [1, 6]).point).toBeNull();
    });

    it("moves Come bets to their number, and pays the ones already there", () => {
        const bets: CrapsBets = { come: 10, dontCome: 20, "come-5": 15, "comeOdds-5": 20 };
        expect(roll(table(6, bets), [2, 3])).toMatchObject({
            point: 6,
            bets: { "come-5": 10, "dontCome-5": 20 },
            paid: 3_000 + 5_000,
        });
    });

    it("moves a Come bet even when the roll makes the point", () => {
        expect(roll(table(8, { pass: 10, come: 10 }), [4, 4])).toMatchObject({
            point: null,
            bets: { "come-8": 10 },
            paid: 2_000,
        });
    });

    it("pays a Place bet its winnings and leaves the bet, rounding down to the cent", () => {
        expect(roll(table(5, { "place-6": 5 }), [1, 5])).toMatchObject({ bets: { "place-6": 5 }, paid: 583 });
        expect(roll(table(5, { "place-6": 5 }), [1, 6])).toMatchObject({ bets: {}, paid: 0 });
    });

    it("turns Place bets and the Odds on Come bets off on a come-out roll", () => {
        const bets: CrapsBets = { "place-6": 12, "come-6": 10, "comeOdds-6": 20, "come-9": 10, "comeOdds-9": 30 };
        expect(roll(table(null, bets), [3, 4])).toMatchObject({ bets: { "place-6": 12 }, paid: 5_000 });
        expect(roll(table(null, bets), [3, 3])).toMatchObject({
            point: 6,
            bets: { "place-6": 12, "come-9": 10, "comeOdds-9": 30 },
            paid: 2_000 + 2_000,
        });
    });

    it("returns Don't bets on the barred number, which the rules choose", () => {
        const bets: CrapsBets = { dontPass: 10 };
        expect(roll(table(null, bets), [6, 6]).paid).toBe(1_000);
        expect(roll(table(null, bets), [1, 1]).paid).toBe(2_000);
        const british: CrapsRules = { ...RULES, barred: "two" };
        expect(roll(table(null, bets), [6, 6], british).paid).toBe(2_000);
        expect(roll(table(null, bets), [1, 1], british).paid).toBe(1_000);
    });

    it.each([
        ["twelve", 1_500, 2_000],
        ["two", 2_000, 1_500],
        ["none", 1_500, 1_500],
    ] as const)("pays the Field's best numbers by the rules: 3 to 1 on %s", (fieldTriple, onTwo, onTwelve) => {
        const rules: CrapsRules = { ...RULES, fieldTriple };
        expect(roll(table(null, { field: 5 }), [1, 1], rules).paid).toBe(onTwo);
        expect(roll(table(null, { field: 5 }), [6, 6], rules).paid).toBe(onTwelve);
        expect(roll(table(null, { field: 5 }), [1, 2], rules).paid).toBe(1_000);
    });

    it("settles several seats on the same dice, and leaves out the ones with nothing left", () => {
        const state: CrapsState = { ...table(null), bets: { a: { pass: 10 }, b: { field: 5 }, c: { anySeven: 5 } } };
        const faces = [6, 6];
        const { state: after, payoutsCents } = rollRound(state, RULES, () => faces.shift()! - 1);
        expect(payoutsCents).toEqual({ a: 0, b: 2_000, c: 0 });
        expect(after).toEqual({ point: null, bets: {}, lastRound: { dice: [6, 6], point: null, bets: state.bets } });
    });
});

describe("placing bets", () => {
    it("takes stakes, and gives them back for bets that come down", () => {
        const placed = place(table(6), { "place-8": 12, field: 5 }, 2_000);
        expect(placed).toMatchObject({ ok: true, balanceCents: 300, state: { bets: { a: { "place-8": 12 } } } });
        expect(place(table(6, { "place-8": 12, field: 5 }), {}, 300)).toMatchObject({
            ok: true,
            balanceCents: 2_000,
            state: { bets: {} },
        });
    });

    it.each<[string, Point, CrapsBets, CrapsBets]>([
        ["Pass after the come-out roll", 6, {}, { pass: 10 }],
        ["more Pass after the come-out roll", 6, { pass: 10 }, { pass: 20 }],
        ["Pass back once there is a point", 6, { pass: 10 }, {}],
        ["Don't Pass back once there is a point", 6, { dontPass: 10 }, { dontPass: 5 }],
        ["Come on a come-out roll", null, {}, { come: 10 }],
        ["a Come bet straight on a number", 6, {}, { "come-5": 10 }],
        ["a moved Come bet back", 6, { "come-5": 10 }, {}],
        ["a moved Don't Come bet back", null, { "dontCome-5": 10 }, {}],
    ])("refuses %s", (_what, point, before, bets) => {
        expect(place(table(point, before), bets)).toEqual({ ok: false, error: "BET_CLOSED" });
    });

    it("lets go of Pass before the come-out roll, and of Come and Odds while there is a point", () => {
        expect(place(table(null, { pass: 10, dontPass: 10 }), {}).ok).toBe(true);
        expect(place(table(6, { pass: 10, passOdds: 50, come: 5 }), { pass: 10 }).ok).toBe(true);
        expect(place(table(null, { "come-4": 10, "comeOdds-4": 30 }), { "come-4": 10, "comeOdds-4": 5 }).ok).toBe(true);
    });

    it.each<[string, Point, CrapsBet, CrapsBet, number]>([
        ["Pass on 4", 4, "pass", "passOdds", 30],
        ["Pass on 9", 9, "pass", "passOdds", 40],
        ["Pass on 6", 6, "pass", "passOdds", 50],
        ["Don't Pass", 10, "dontPass", "dontPassOdds", 60],
        ["Come", 6, "come-5", "comeOdds-5", 40],
        ["Don't Come", null, "dontCome-8", "dontComeOdds-8", 60],
    ])("limits the Odds on %s", (_what, point, backed, odds, most) => {
        const state = table(point, { [backed]: 10 });
        expect(place(state, { [backed]: 10, [odds]: most }).ok).toBe(true);
        expect(place(state, { [backed]: 10, [odds]: most + 1 })).toEqual({ ok: false, error: "OVER_LIMIT" });
        expect(place(table(point), { [odds]: 5 }).ok).toBe(false);
    });

    it("refuses bets that it cannot take on any table", () => {
        expect(place(table(6), { field: 4 })).toEqual({ ok: false, error: "BELOW_MINIMUM" });
        expect(place(table(6), { field: 11 }, 1_050)).toEqual({ ok: false, error: "INSUFFICIENT_FUNDS" });
        for (const bets of [{ hardEight: 5 }, { field: 5.5 }, { field: -5 }, { field: NaN }, { "place-7": 5 }]) {
            expect(place(table(6), bets as CrapsBets)).toEqual({ ok: false, error: "INVALID_BET" });
        }
    });
});

describe("the bets of a player who leaves", () => {
    it("are played out where they are closed, and come back where they are open", () => {
        const bets: CrapsBets = { pass: 10, passOdds: 20, come: 5, "come-5": 10, "comeOdds-5": 20, "place-8": 12 };
        expect(betsToPlayOut(table(6, bets), "a")).toEqual({ pass: 10, "come-5": 10 });
        expect(betsToPlayOut(table(null, { pass: 10, "dontCome-4": 5, field: 5 }), "a")).toEqual({ "dontCome-4": 5 });
        expect(betsToPlayOut(table(6, bets), "b")).toEqual({});
    });
});

describe("random play", () => {
    const pick = <T>(items: readonly T[], randomInt: (max: number) => number): T => items[randomInt(items.length)];

    it("conserves every cent, for several seats and under any rules", () => {
        const randomInt = seededInt(71);
        let rolls = 0;
        let accepted = 0;
        for (let game = 0; game < 60; game++) {
            const rules = Object.fromEntries(
                Object.entries(CRAPS_RULES.options).map(([id, { choices }]) => [
                    id,
                    pick<{ value: string }>(choices, randomInt).value,
                ]),
            ) as unknown as CrapsRules;
            const cents: Record<string, number> = { a: 1_000_000, b: 1_000_000, c: 1_000_000 };
            let state = NEW_CRAPS_TABLE;
            const worth = () =>
                Object.keys(cents).reduce((sum, seat) => sum + cents[seat] + stakeCents(state, seat), 0);
            for (let turn = 0; turn < 250; turn++) {
                for (const seat of Object.keys(cents)) {
                    const before = worth();
                    const bets = {
                        ...state.bets[seat],
                        [pick(CRAPS_BETS, randomInt)]: randomInt(4) * (5 + randomInt(9)),
                    };
                    const step = placeBets(state, seat, bets, cents[seat], rules);
                    if (step.ok) {
                        accepted++;
                        state = step.state;
                        cents[seat] = step.balanceCents;
                    }
                    expect(worth()).toBe(before);
                    // A player can leave at any moment, with nothing in the wallet.
                    expect(placeBets(state, seat, betsToPlayOut(state, seat), 0, rules).ok).toBe(true);
                }
                const before = worth();
                const { state: after, payoutsCents } = rollRound(state, rules, randomInt);
                const won = Object.keys(state.bets)
                    .flatMap((seat) => Object.values(settleSeat(after.lastRound!, seat, rules).results))
                    .reduce(
                        (sum, { stakeCents: stake, payoutCents, keptCents }) => sum + payoutCents + keptCents - stake,
                        0,
                    );
                state = after;
                Object.entries(payoutsCents).forEach(([seat, paid]) => (cents[seat] += paid));
                expect(worth()).toBe(before + won);
                // Whatever play leads to is a save that reads back whole.
                expect(readCrapsState(JSON.parse(JSON.stringify(state)), rules)).toEqual({ state, returnedCents: {} });
                rolls++;
            }
        }
        expect(rolls).toBe(15_000);
        expect(accepted).toBeGreaterThan(10_000);
    });
});

describe("reading a saved table", () => {
    const sound = table(6, { pass: 10, passOdds: 50, "come-4": 5 });

    it.each([null, undefined, "table", 7, [], {}])("starts a new table from %j", (saved) => {
        expect(CRAPS_ENGINE.readState(saved, RULES, () => 0)).toEqual({ state: NEW_CRAPS_TABLE, returnedCents: {} });
    });

    it.each<[string, object, number]>([
        ["a point that is none", { ...sound, point: 7 }, 6_500],
        ["Odds without a point", { ...sound, point: null }, 6_500],
        ["Odds over their limit", table(6, { pass: 10, passOdds: 51 }), 6_100],
        ["Odds without their bet", table(6, { "comeOdds-4": 5 }), 500],
        ["a Come bet on a come-out roll", table(null, { come: 5 }), 500],
        ["a bet that does not exist", table(6, { pass: 10, dragon: 5 } as CrapsBets), 1_000],
        ["a bet that is too small", table(6, { pass: 3 }), 300],
        ["a broken amount", table(6, { pass: 10, field: -5 }), 1_000],
    ])("gives the readable stakes back from %s", (_what, saved, cents) => {
        expect(readCrapsState(saved, RULES)).toEqual({ state: NEW_CRAPS_TABLE, returnedCents: { a: cents } });
    });

    it("drops only the last roll when just that cannot be right", () => {
        const { state } = roll(sound, [1, 2]);
        const { lastRound } = state;
        for (const broken of [
            { ...lastRound, dice: [1] },
            { ...lastRound, dice: [1, 7] },
            { ...lastRound, point: 11 },
            { ...lastRound, bets: { a: { pass: "ten" } } },
            "roll",
        ]) {
            const read = readCrapsState({ ...state, lastRound: broken }, RULES);
            expect(read).toEqual({ state: { ...state, lastRound: null }, returnedCents: {} });
        }
        expect(hasUndecidedBets(state)).toBe(true);
    });
});
