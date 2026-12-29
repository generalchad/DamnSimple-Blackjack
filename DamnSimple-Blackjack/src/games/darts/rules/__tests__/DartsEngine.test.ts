import { standardRules, versionRules } from "../../../../core/RuleOptions";
import { playMatch } from "../../../__tests__/playMatch";
import { seededRandom } from "../../../__tests__/seededRandom";
import { middleOf, nameOfScore, NUMBERS, scoreAt } from "../DartBoard";
import { DARTS_ENGINE, DartsMove, DartsState } from "../DartsEngine";
import { DARTS_RULES, DartsRules } from "../DartsRules";
import { describeVisit } from "../DartsText";

const WORLD = standardRules(DARTS_RULES);
/** The hand scatters nothing, so that darts land where they are thrown. */
const steady = (maxExclusive: number) => Math.floor(maxExclusive / 2);

function visit(state: DartsState, rules: DartsRules, ...darts: DartsMove[]): DartsState {
    return darts.reduce((now, dart) => {
        const step = DARTS_ENGINE.play(now, dart, rules, steady);
        expect(step).not.toBeNull();
        return step!.state;
    }, state);
}

const start = (rules = WORLD, changes: Partial<DartsState> = {}): DartsState => ({
    ...DARTS_ENGINE.newMatch(rules, 2, 0, steady),
    ...changes,
});
/** A leg in which the first player has this much left. */
const withLeft = (points: number): DartsState =>
    start(WORLD, { left: [points, 100], leftBefore: points, hasOpened: [true, true], hadOpenedBefore: true });
const [T20, S20, D20, D1, S1, MISS] = [
    middleOf(20, 3),
    middleOf(20, 1),
    middleOf(20, 2),
    middleOf(1, 2),
    middleOf(1, 1),
    { right: 200, up: 200 },
];

describe("the board", () => {
    it("scores the middle of every field as that field", () => {
        for (const number of NUMBERS) {
            for (const times of [1, 2, 3] as const) {
                expect(scoreAt(middleOf(number, times))).toEqual({ points: number * times, times, number });
            }
        }
        expect(scoreAt(middleOf(25, 2)).points).toBe(50);
        expect(scoreAt(middleOf(25, 1)).points).toBe(25);
        expect(scoreAt(MISS).points).toBe(0);
    });

    it("has 6 on the right and 11 on the left", () => {
        expect(scoreAt({ right: 130, up: 0 }).number).toBe(6);
        expect(scoreAt({ right: -130, up: 0 }).number).toBe(11);
        expect(nameOfScore(scoreAt(T20))).toBe("Treble 20");
    });
});

describe("501", () => {
    it("takes three darts off a player's points, and then it is the next player's turn", () => {
        const after = visit(start(), WORLD, T20, T20, T20);
        expect(after.left).toEqual([321, 501]);
        expect(after).toMatchObject({ player: 1, thrown: 0, lastVisit: { player: 0, points: 180, isBust: false } });
        expect(after.darts).toHaveLength(3);
        expect(describeVisit(after, ["You", "Seat 2"])).toBe("You scored 180");
        expect(visit(after, WORLD, S20).darts).toHaveLength(1);
    });

    it("is won by a double that leaves nothing", () => {
        const after = visit(withLeft(60), WORLD, S20, D20);
        expect(DARTS_ENGINE.turnOf(after)).toBeNull();
        expect(DARTS_ENGINE.winnerOf(after)).toBe(0);
        expect(DARTS_ENGINE.play(after, S20, WORLD, steady)).toBeNull();
    });

    it.each([
        ["below 0", 30, [S20, S20]],
        ["to 1", 21, [S20]],
        ["to 0 without a double", 40, [S20, S20]],
    ])("goes back to what it was after going %s", (_, points, darts) => {
        const after = visit(withLeft(points), WORLD, ...darts);
        expect(after.left[0]).toBe(points);
        expect(after).toMatchObject({ player: 1, winner: null, lastVisit: { isBust: true, points: 0 } });
    });

    it("can end on any dart if the players choose so", () => {
        expect(visit(withLeft(20), { ...WORLD, finish: "any" }, S20).winner).toBe(0);
    });

    it("can count only from the first double", () => {
        const rules = { ...WORLD, opening: "double" as const };
        const after = visit(start(rules), rules, T20, D1, S1);
        expect(after.left[0]).toBe(498);
        expect(after.hasOpened).toEqual([true, false]);
    });

    it("goes round the table with more players", () => {
        let state = DARTS_ENGINE.newMatch(WORLD, 3, 2, steady);
        state = visit(state, WORLD, S1, S1, S1);
        expect(state.player).toBe(0);
    });
});

describe("the computer", () => {
    it.each(DARTS_RULES.versions)("plays $name to its end", (version) => {
        const { state } = playMatch(DARTS_ENGINE, versionRules(DARTS_RULES, version), ["easy", "hard"], 3, 600);
        expect(state.winner).not.toBeNull();
    });

    it("wins most legs when it plays well", () => {
        const wins = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(
            (seed) => playMatch(DARTS_ENGINE, WORLD, ["easy", "hard"], seed, 600).state.winner === 1,
        );
        expect(wins.length).toBeGreaterThanOrEqual(7);
    });
});

describe("darts from outside", () => {
    it.each([null, 5, { right: 1 }, { right: "1", up: 2 }, { right: 1, up: Infinity }, { right: 9_999, up: 0 }])(
        "does not read %j",
        (move) => expect(DARTS_ENGINE.readMove(move)).toBeNull(),
    );

    it("does not read a broken match", () => {
        const state = start();
        const broken = [null, { ...state, left: [501] }, { ...state, player: 2 }, { ...state, darts: [{}] }];
        broken.forEach((saved) => expect(DARTS_ENGINE.readMatch(saved, WORLD, 2)).toBeNull());
    });

    it("scatters a dart only a little", () => {
        const randomInt = seededRandom(9);
        for (let dart = 0; dart < 200; dart++) {
            const { state } = DARTS_ENGINE.play(start(), { right: 0, up: 0 }, WORLD, randomInt)!;
            const [{ right, up }] = state.darts;
            expect(Math.hypot(right, up)).toBeLessThan(18);
        }
    });
});
