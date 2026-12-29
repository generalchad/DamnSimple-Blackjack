import { standardRules, versionRules } from "../../../../core/RuleOptions";
import { playMatch } from "../../../__tests__/playMatch";
import { distanceFromMiddle, isStart, LINES, startNear, valueAt } from "../CrokinoleBoard";
import { CROKINOLE_ENGINE, CrokinoleMove, CrokinoleState, roundScore } from "../CrokinoleEngine";
import { CROKINOLE_RULES, CrokinoleRules } from "../CrokinoleRules";
import { describeFlick } from "../CrokinoleText";

const RULES = standardRules(CROKINOLE_RULES);
const first = () => 0;
const START = { x: 0, z: LINES.outer };
/** Straight ahead for the first player, from the middle of their part of the line. */
const ahead = (power: number): CrokinoleMove => ({ place: START, aim: { x: 0, z: -1 }, power });

const board = (changes: Partial<CrokinoleState> = {}): CrokinoleState => ({
    ...CROKINOLE_ENGINE.newMatch(RULES, 2, 0, first),
    ...changes,
});

function flick(state: CrokinoleState, move: CrokinoleMove, rules: CrokinoleRules = RULES): CrokinoleState {
    const step = CROKINOLE_ENGINE.play(state, move, rules, first);
    expect(step).not.toBeNull();
    return step!.state;
}

/** The power that stops a disc in the hole when it is shot straight at it. */
const TO_THE_HOLE = Array.from({ length: 60 }, (_, index) => index + 1).find(
    (power) => flick(board(), ahead(power)).twenties[0] === 1,
)!;

describe("a shot", () => {
    it("scores 20 in the hole, and the disc is taken out", () => {
        const after = flick(board(), ahead(TO_THE_HOLE));
        expect(after.discs).toEqual([]);
        expect(roundScore(after, 0)).toBe(20);
        expect(describeFlick(after, ["You", "Seat 2"])).toBe("You sank a 20");
        expect(after).toMatchObject({ player: 1, discsLeft: [7, 8] });
    });

    it("skims over the hole when it is fast", () => {
        expect(flick(board(), ahead(100)).twenties).toEqual([0, 0]);
    });

    it("has to reach the middle ring while the other player has no discs", () => {
        expect(flick(board(), ahead(5)).lastFlick?.fault).toBe("hiding");
        const relaxed = flick(board(), ahead(12), { ...RULES, noHiding: false });
        expect(relaxed.lastFlick?.fault).toBeNull();
    });

    it("has to hit one of the other player's discs if there are any", () => {
        const target = { x: 0.15, z: -0.1, owner: 1 };
        const missed = flick(board({ discs: [target] }), ahead(TO_THE_HOLE));
        expect(missed).toMatchObject({ discs: [target], twenties: [0, 0], lastFlick: { fault: "no-hit" } });
        const hit = flick(board({ discs: [{ x: 0, z: 0.1, owner: 1 }] }), ahead(60));
        expect(hit.lastFlick?.fault).toBeNull();
    });

    it("may hit it with another disc of the same player", () => {
        const discs = [
            { x: 0, z: 0.2, owner: 0 },
            { x: 0, z: 0.12, owner: 1 },
        ];
        expect(flick(board({ discs }), ahead(60)).lastFlick?.fault).toBeNull();
        // Without one to hit behind it, the disc that was pushed goes too.
        const alone = flick(board({ discs: [discs[0], { x: 0.2, z: -0.1, owner: 1 }] }), ahead(45));
        expect(alone.discs).toEqual([{ x: 0.2, z: -0.1, owner: 1 }]);
    });

    it("starts on the line, in the player's own quarter, where no disc lies", () => {
        const refused = [
            { ...ahead(30), place: { x: 0, z: 0.2 } },
            { ...ahead(30), place: { x: 0, z: -LINES.outer } },
            { ...ahead(30), place: { x: LINES.outer, z: 0 } },
        ];
        refused.forEach((move) => expect(CROKINOLE_ENGINE.play(board(), move, RULES, first)).toBeNull());
        const blocked = board({ discs: [{ x: 0, z: 0.28, owner: 1 }] });
        expect(CROKINOLE_ENGINE.play(blocked, ahead(30), RULES, first)).toBeNull();
    });
});

describe("the line that discs are shot from", () => {
    it("gives the nearest spot of the player's quarter", () => {
        for (const spot of [START, { x: 1, z: 0.1 }, { x: -3, z: -2 }, { x: 0, z: 0 }]) {
            for (const player of [0, 1]) {
                const start = startNear(spot, player);
                expect(distanceFromMiddle(start)).toBeCloseTo(LINES.outer, 9);
                expect(isStart(start, player)).toBe(true);
                expect(isStart(start, 1 - player)).toBe(false);
            }
        }
    });

    it("scores a disc that touches a line with the lower value", () => {
        expect([0.05, LINES.fifteen - 0.01, 0.15, LINES.ten - 0.01, 0.25].map((x) => valueAt({ x, z: 0 }))).toEqual([
            15, 10, 10, 5, 5,
        ]);
    });
});

describe("a round", () => {
    const lastShot = board({
        discsLeft: [1, 0],
        twenties: [1, 0],
        starter: 1,
        discs: [{ x: 0.2, z: -0.15, owner: 1 }],
    });
    const away = { ...ahead(100), aim: { x: 1, z: 0.1 } };

    it("gives 2 points to the higher score, and the other player starts the next one", () => {
        const after = flick(lastShot, away);
        expect(after).toMatchObject({ points: [2, 0], round: 2, starter: 0, player: 0, discs: [], twenties: [0, 0] });
        expect(after.discsLeft).toEqual([8, 8]);
        expect(describeFlick(after, [])).toBe("Round over, 20 to 5");
    });

    it("gives the difference in a game to 100", () => {
        const rules = { ...RULES, scoring: "hundred" as const };
        expect(flick(lastShot, away, rules).points).toEqual([15, 0]);
        const won = flick({ ...lastShot, points: [90, 95] }, away, rules);
        expect(CROKINOLE_ENGINE.turnOf(won)).toBeNull();
        expect(CROKINOLE_ENGINE.winnerOf(won)).toBe(0);
    });

    it("is the last one after four, and the match can be a draw", () => {
        const over = flick({ ...lastShot, round: 4, points: [2, 4] }, away);
        expect(over).toMatchObject({ isOver: true, points: [4, 4], lastRound: [20, 5] });
        expect(CROKINOLE_ENGINE.winnerOf(over)).toBeNull();
        expect(CROKINOLE_ENGINE.play(over, ahead(30), RULES, first)).toBeNull();
    });
});

describe("the computer", () => {
    it.each(CROKINOLE_RULES.versions)("plays $name to its end", (version) => {
        const { state } = playMatch(CROKINOLE_ENGINE, versionRules(CROKINOLE_RULES, version), ["hard", "easy"], 4, 900);
        expect(state.isOver).toBe(true);
    });

    it("wins most matches when it plays well", () => {
        const points = [1, 2, 3, 4].map(
            (seed) => playMatch(CROKINOLE_ENGINE, RULES, ["easy", "hard"], seed, 200).state.points,
        );
        expect(points.filter(([easy, hard]) => hard > easy).length).toBeGreaterThanOrEqual(3);
    });
});

describe("shots from outside", () => {
    it.each([
        null,
        {},
        { ...ahead(30), power: 0 },
        { ...ahead(30), power: 101 },
        { ...ahead(30), aim: { x: 0, z: 0 } },
        { ...ahead(30), place: { x: "0", z: 0 } },
    ])("does not read %j", (move) => expect(CROKINOLE_ENGINE.readMove(move)).toBeNull());

    it("does not read a broken match", () => {
        const state = board();
        const broken = [
            null,
            { ...state, player: 2 },
            { ...state, discs: [{ x: 2, z: 0, owner: 0 }] },
            { ...state, discsLeft: [0, 8] },
        ];
        broken.forEach((saved) => expect(CROKINOLE_ENGINE.readMatch(saved, RULES, 2)).toBeNull());
        expect(CROKINOLE_ENGINE.readMatch(state, RULES, 3)).toBeNull();
    });
});
