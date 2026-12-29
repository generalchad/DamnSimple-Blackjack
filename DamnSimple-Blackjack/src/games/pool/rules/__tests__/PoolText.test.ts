import { standardRules } from "../../../../core/RuleOptions";
import { seededRandom } from "../../../__tests__/seededRandom";
import { POOL_ENGINE } from "../PoolEngine";
import { POOL_RULES, PoolRules } from "../PoolRules";
import type { PoolState, ShotReport } from "../PoolState";
import { describeLastShot, describeTask } from "../PoolText";

const EIGHT_BALL = standardRules(POOL_RULES);
const BLACKBALL: PoolRules = { ...EIGHT_BALL, game: "blackball" };
const NAMES = ["You", "Computer"];

/** What the sign says after a shot by the first player, or by the one given. */
function tell(balls: readonly number[], rules = EIGHT_BALL, changes: Partial<ShotReport> = {}): string | null {
    const potted = balls.map((ball) => ({ ball, pocket: 0 }));
    const lastShot = { player: 0, potted, foul: null, wasBreak: false, ...changes };
    return describeLastShot({ ...start(rules), lastShot }, NAMES, rules);
}

const start = (rules: PoolRules): PoolState => POOL_ENGINE.newMatch(rules, 2, 0, seededRandom(1));

it("says what every shot did, so that nobody wonders whose turn it is", () => {
    expect(describeLastShot(start(EIGHT_BALL), NAMES, EIGHT_BALL)).toBeNull();
    expect(tell([])).toBe("Nothing went down");
    expect(tell([4])).toBe("You potted the 4");
    expect(tell([12, 4, 9], EIGHT_BALL, { player: 1 })).toBe("Computer potted the 4, 9 and 12");
    expect(tell([4], EIGHT_BALL, { foul: "scratch" })).toBe("Foul: The cue ball went down");
});

it("names the balls of blackball by their colour, because they have no numbers", () => {
    expect(tell([2], BLACKBALL)).toBe("You potted a red");
    expect(tell([10, 3, 1], BLACKBALL)).toBe("You potted 2 reds and a yellow");
    expect(tell([8], BLACKBALL)).toBe("You potted the black");
});

it("tells a player who potted a ball to go on", () => {
    const state: PoolState = { ...start(EIGHT_BALL), isBreak: false, cueBall: "none" };
    const lastShot = { player: 0, potted: [{ ball: 4, pocket: 0 }], foul: null, wasBreak: true };
    expect(describeTask({ ...state, lastShot }, false, null)).toBe("Shoot again");
    expect(describeTask({ ...state, lastShot: { ...lastShot, player: 1 } }, false, null)).toBeNull();
});
