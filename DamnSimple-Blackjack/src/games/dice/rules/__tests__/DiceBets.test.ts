import { CHO_HAN, createChoHan } from "../ChoHan";
import { DiceGame, DieFace, DIE_FACES, rollDice, settleDiceBets } from "../DiceBets";
import { SIC_BO } from "../SicBo";

function everyRoll(game: DiceGame): DieFace[][] {
    return Array.from({ length: game.diceCount }).reduce<DieFace[][]>(
        (rolls) => rolls.flatMap((roll) => DIE_FACES.map((face) => [...roll, face])),
        [[]],
    );
}

const payout = (game: DiceGame, zoneId: string, dice: DieFace[], chips = 10): number =>
    settleDiceBets(game, new Map([[zoneId, chips]]), dice)[0].payoutCents;

/** How many rolls win, and the average returned per cent staked over every roll. */
function overEveryRoll(game: DiceGame, zoneId: string): { wins: number; returned: number } {
    const payouts = everyRoll(game).map((dice) => payout(game, zoneId, dice, 1));
    return {
        wins: payouts.filter((cents) => cents > 0).length,
        returned: payouts.reduce((sum, cents) => sum + cents, 0) / payouts.length / 100,
    };
}

describe("Sic Bo", () => {
    // Winning rolls out of 216, and the pay to one, on the Macau pay table.
    const fixedPays: Array<[string, number, number]> = [
        ["small", 105, 1],
        ["big", 105, 1],
        ["total-4", 3, 50],
        ["total-5", 6, 18],
        ["total-6", 10, 14],
        ["total-7", 15, 12],
        ["total-8", 21, 8],
        ["total-9", 25, 6],
        ["total-10", 27, 6],
        ["total-11", 27, 6],
        ["total-12", 25, 6],
        ["total-13", 21, 8],
        ["total-14", 15, 12],
        ["total-15", 10, 14],
        ["total-16", 6, 18],
        ["total-17", 3, 50],
        ["any-triple", 6, 24],
        ...DIE_FACES.map((face): [string, number, number] => [`double-${face}`, 16, 8]),
        ...DIE_FACES.map((face): [string, number, number] => [`triple-${face}`, 1, 150]),
    ];

    it.each(fixedPays)("%s wins on %i of 216 rolls and pays %i to 1", (zoneId, wins, pays) => {
        const { wins: counted, returned } = overEveryRoll(SIC_BO, zoneId);
        expect(counted).toBe(wins);
        expect(returned).toBeCloseTo((wins * (pays + 1)) / 216, 10);
    });

    it.each(DIE_FACES)("pays a single %i once for each die that shows it", (face) => {
        const other = face === 6 ? 1 : 6;
        expect(payout(SIC_BO, `single-${face}`, [other, other, other])).toBe(0);
        expect(payout(SIC_BO, `single-${face}`, [other, face, other])).toBe(2_000);
        expect(payout(SIC_BO, `single-${face}`, [face, other, face])).toBe(3_000);
        expect(payout(SIC_BO, `single-${face}`, [face, face, face])).toBe(4_000);
        expect(overEveryRoll(SIC_BO, `single-${face}`).returned).toBeCloseTo(1 - 17 / 216, 10);
    });

    it("covers every bet, each once", () => {
        const ids = SIC_BO.zones.map(({ id }) => id);
        expect(new Set(ids).size).toBe(ids.length);
        expect([...ids].sort()).toEqual(
            [...fixedPays.map(([id]) => id), ...DIE_FACES.map((face) => `single-${face}`)].sort(),
        );
    });

    it("takes Small and Big on every triple, while totals still win", () => {
        for (const face of DIE_FACES) {
            expect(payout(SIC_BO, "small", [face, face, face])).toBe(0);
            expect(payout(SIC_BO, "big", [face, face, face])).toBe(0);
        }
        expect(payout(SIC_BO, "total-9", [3, 3, 3])).toBe(7_000);
        expect(payout(SIC_BO, "double-3", [3, 3, 3])).toBe(9_000);
    });

    it("settles several bets on one roll", () => {
        const bets = new Map([
            ["small", 10],
            ["big", 5],
            ["total-10", 1],
            ["double-2", 2],
        ]);
        expect(settleDiceBets(SIC_BO, bets, [2, 6, 2])).toEqual([
            { zoneId: "small", stakeCents: 1_000, payoutCents: 2_000 },
            { zoneId: "big", stakeCents: 500, payoutCents: 0 },
            { zoneId: "total-10", stakeCents: 100, payoutCents: 700 },
            { zoneId: "double-2", stakeCents: 200, payoutCents: 1_800 },
        ]);
    });
});

describe("Cho-Han", () => {
    it("splits every roll evenly between Cho and Han", () => {
        for (const dice of everyRoll(CHO_HAN)) {
            const winner = (dice[0] + dice[1]) % 2 === 0 ? "cho" : "han";
            const loser = winner === "cho" ? "han" : "cho";
            expect(payout(CHO_HAN, winner, dice)).toBe(1_950);
            expect(payout(CHO_HAN, loser, dice)).toBe(0);
        }
        expect(overEveryRoll(CHO_HAN, "cho")).toEqual({ wins: 18, returned: 0.975 });
        expect(overEveryRoll(CHO_HAN, "han")).toEqual({ wins: 18, returned: 0.975 });
    });

    it("pays exact cents on any whole-chip bet, at any commission", () => {
        for (let percent = 0; percent <= 100; percent++) {
            const game = createChoHan(percent);
            for (const chips of [1, 3, 37, 999]) {
                expect(payout(game, "cho", [1, 1], chips)).toBe(chips * (200 - percent));
            }
        }
    });

    it.each([-1, 101, 2.5, Number.NaN])("refuses a commission of %p percent", (percent) => {
        expect(() => createChoHan(percent)).toThrow(/whole commission/);
    });
});

describe("dice tables", () => {
    it("rolls the right number of dice, and every face", () => {
        const drawn = [0, 3, 5];
        expect(rollDice(SIC_BO, () => drawn.shift() as number)).toEqual([1, 4, 6]);
        expect(rollDice(CHO_HAN, (max) => max - 1)).toEqual([6, 6]);
        expect(() => rollDice(CHO_HAN, () => 6)).toThrow(/from 0 to 5/);
    });

    it("refuses unknown bets, broken stakes and impossible rolls", () => {
        expect(() => payout(SIC_BO, "total-3", [1, 1, 1])).toThrow(/no bet called total-3/);
        expect(() => payout(SIC_BO, "small", [1, 2, 3], 1.5)).toThrow(RangeError);
        expect(() => payout(SIC_BO, "small", [1, 2, 3], -1)).toThrow(RangeError);
        expect(() => payout(SIC_BO, "small", [1, 2])).toThrow(/cannot settle/);
        expect(() => payout(CHO_HAN, "cho", [7 as DieFace, 1])).toThrow(/cannot settle/);
    });
});
