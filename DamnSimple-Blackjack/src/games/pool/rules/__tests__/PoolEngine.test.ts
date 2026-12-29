import type { FlatVector } from "../../../../casino/motion/FlatSurface";
import { standardRules, versionRules } from "../../../../core/RuleOptions";
import { playMatch } from "../../../__tests__/playMatch";
import { seededRandom } from "../../../__tests__/seededRandom";
import { POOL_ENGINE } from "../PoolEngine";
import { POOL_RULES, PoolRules, tableFor } from "../PoolRules";
import type { BallPlaces } from "../PoolShot";
import { ballsLeft, ballsOn, ballsToCall, canPlaceCueBall, isFree, mustCall, PoolMove, PoolState } from "../PoolState";

const rulesOf = (id: string): PoolRules =>
    versionRules(
        POOL_RULES,
        POOL_RULES.versions.find((one) => one.id === id)!,
    );
const EIGHT_BALL = rulesOf("world");
const EVERY_SHOT = rulesOf("called");
const NINE_BALL = rulesOf("nine-ball");
const BLACKBALL = rulesOf("blackball");
const random = seededRandom(5);

/** A table with only these balls on it, in the middle of a frame. */
function frame(rules: PoolRules, places: Record<number, FlatVector>, changes: Partial<PoolState> = {}): PoolState {
    const start = POOL_ENGINE.newMatch(rules, 2, 0, random);
    const balls = start.balls.map((_, ball) => places[ball] ?? null);
    return { ...start, balls, isBreak: false, cueBall: "none", ...changes };
}

/** The same balls, with some of them somewhere else. */
const moved = (balls: BallPlaces, places: Record<number, FlatVector | null>): BallPlaces =>
    balls.map((place, ball) => (ball in places ? places[ball] : place));

const shoot = (aim: FlatVector, changes: Partial<PoolMove> = {}): PoolMove => ({
    aim,
    power: 35,
    follow: 0,
    side: 0,
    raise: 0,
    place: null,
    call: null,
    ...changes,
});

function play(state: PoolState, move: PoolMove, rules: PoolRules): PoolState {
    const step = POOL_ENGINE.play(state, move, rules, random);
    expect(step).not.toBeNull();
    return step!.state;
}

/** The far corner on the side of +Z, which is pocket 5. A ball here goes in when it is hit along `INTO_CORNER`. */
const CORNER = 5;
const INTO_CORNER = { x: 1, z: 1 };
const BY_CORNER = { x: 1.05, z: 0.415 };
const BEHIND = { x: 0.75, z: 0.115 };
const AWAY = { x: -1, z: -0.4 };
/** Struck low, so that the cue ball does not follow. */
const INTO_IT = shoot(INTO_CORNER, { follow: -3 });
const calling = (ball: number, pocket: number): PoolMove => ({ ...INTO_IT, call: { ball, pocket } });
/** On the other half of the table, where nothing in these shots goes. */
const [FAR, FAR_TOO] = [
    { x: -0.9, z: 0.5 },
    { x: -0.4, z: -0.5 },
];

describe("the rack", () => {
    it.each(POOL_RULES.versions)("of $name has room for every ball, and a cue ball that may lie there", (version) => {
        const rules = versionRules(POOL_RULES, version);
        for (let seed = 1; seed <= 20; seed++) {
            const state = POOL_ENGINE.newMatch(rules, 2, 1, seededRandom(seed));
            expect(ballsLeft(state.balls)).toHaveLength(rules.game === "nine-ball" ? 9 : 15);
            state.balls.forEach((place, ball) => expect(isFree(tableFor(rules), state.balls, ball, place!)).toBe(true));
            expect(canPlaceCueBall(state, rules, state.balls[0]!)).toBe(true);
            expect(POOL_ENGINE.turnOf(state)).toBe(1);
        }
    });

    it("has the one in front and the nine in the middle, or the eight in the middle", () => {
        const nine = POOL_ENGINE.newMatch(NINE_BALL, 2, 0, random).balls;
        expect(Math.min(...nine.slice(1).map((place) => place!.x))).toBe(nine[1]!.x);
        expect(nine[9]!.z).toBeCloseTo(0, 3);
        const eight = POOL_ENGINE.newMatch(EIGHT_BALL, 2, 0, random).balls;
        expect(eight[8]!.z).toBeCloseTo(0, 3);
        expect(POOL_ENGINE.newMatch(BLACKBALL, 2, 0, random).balls[8]!.x).toBeCloseTo(tableFor(BLACKBALL).footSpot, 3);
    });
});

describe("eight-ball", () => {
    const open = frame(EIGHT_BALL, { 0: BEHIND, 3: BY_CORNER, 8: AWAY, 9: FAR, 10: FAR_TOO });

    it("gives a player the group of the first ball that they pot, and another shot", () => {
        const after = play(open, INTO_IT, EIGHT_BALL);
        expect(after.lastShot).toMatchObject({ player: 0, foul: null, potted: [{ ball: 3, pocket: CORNER }] });
        expect(after.groups).toEqual(["low", "high"]);
        expect(after.player).toBe(0);
    });

    it("passes the turn when a shot pots nothing, and leaves the cue ball where it lies", () => {
        const after = play(open, shoot({ x: 1, z: 0.93 }, { power: 20 }), EIGHT_BALL);
        expect(after.lastShot).toMatchObject({ foul: null, potted: [] });
        expect(after).toMatchObject({ player: 1, cueBall: "none", groups: [null, null] });
    });

    it.each([
        ["no-hit", shoot({ x: 0, z: 1 }), open],
        [
            "no-cushion",
            shoot(INTO_CORNER, { power: 1 }),
            { ...open, balls: moved(open.balls, { 0: { x: 0.99, z: 0.355 } }) },
        ],
        ["wrong-ball", INTO_IT, { ...open, groups: ["high", "low"] as const }],
        ["wrong-ball", INTO_IT, { ...open, balls: moved(open.balls, { 3: AWAY, 8: BY_CORNER }) }],
    ])("calls %s a foul, and gives the other player the cue ball", (foul, move, state) => {
        // The last case pots the eight, which also ends the frame.
        const after = play(state, move, EIGHT_BALL);
        expect(after.lastShot?.foul).toBe(foul);
        expect(after.winner === null ? after.player : after.winner).toBe(1);
        if (after.winner === null) {
            expect(after.cueBall).toBe("anywhere");
        }
    });

    it("puts the cue ball back on the table after a scratch", () => {
        const state = frame(EIGHT_BALL, { 0: BY_CORNER, 3: FAR, 8: AWAY });
        const after = play(state, shoot(INTO_CORNER), EIGHT_BALL);
        expect(after.lastShot?.foul).toBe("scratch");
        expect(after.balls[0]).not.toBeNull();
        expect(after).toMatchObject({ player: 1, cueBall: "anywhere" });
        const moved = play(after, shoot({ x: 0, z: 1 }, { place: { x: 0, z: 0 } }), EIGHT_BALL);
        expect(moved.lastShot?.player).toBe(1);
        const onTop = shoot({ x: 0, z: 1 }, { place: FAR });
        expect(POOL_ENGINE.play(after, onTop, EIGHT_BALL, random)).toBeNull();
    });

    it("wants a pocket for the eight, and is won only in that one", () => {
        const last = frame(EIGHT_BALL, { 0: BEHIND, 8: BY_CORNER, 9: FAR }, { groups: ["low", "high"] });
        expect(mustCall(last, EIGHT_BALL)).toBe(true);
        expect(POOL_ENGINE.play(last, INTO_IT, EIGHT_BALL, random)).toBeNull();
        expect(play(last, calling(8, CORNER), EIGHT_BALL).winner).toBe(0);
        expect(play(last, calling(8, 0), EIGHT_BALL).winner).toBe(1);
        expect(play(last, INTO_IT, { ...EIGHT_BALL, calls: "none" }).winner).toBe(0);
    });

    it("asks for the ball and the pocket of every shot but the break, if the players choose that", () => {
        const start = POOL_ENGINE.newMatch(EVERY_SHOT, 2, 0, random);
        expect(ballsToCall(start, EVERY_SHOT)).toEqual([]);
        expect(ballsToCall(open, EVERY_SHOT)).toEqual([3, 9, 10]);
        expect(ballsToCall(open, EIGHT_BALL)).toEqual([]);
        expect(POOL_ENGINE.play(open, INTO_IT, EVERY_SHOT, random)).toBeNull();
        expect(POOL_ENGINE.play(open, calling(8, CORNER), EVERY_SHOT, random)).toBeNull();
        const called = play(open, calling(3, CORNER), EVERY_SHOT);
        expect(called).toMatchObject({ player: 0, groups: ["low", "high"], lastShot: { isUncalled: false } });
    });

    it.each([
        [3, 0],
        [9, CORNER],
    ])("passes the turn when the %i was called into pocket %i and the 3 went into another", (ball, pocket) => {
        const after = play(open, calling(ball, pocket), EVERY_SHOT);
        expect(after).toMatchObject({ player: 1, cueBall: "none", groups: [null, null] });
        expect(after.lastShot).toMatchObject({ foul: null, isUncalled: true });
        expect(after.balls[3]).toBeNull();
    });

    it("is lost when the eight goes down too early", () => {
        const early = frame(
            EIGHT_BALL,
            { 0: BEHIND, 3: FAR_TOO, 8: BY_CORNER, 9: FAR },
            {
                groups: ["low", "high"],
            },
        );
        expect(play(early, INTO_IT, EIGHT_BALL).winner).toBe(1);
    });

    it("has the other player break again after a break that moves too little", () => {
        const start = POOL_ENGINE.newMatch(EIGHT_BALL, 2, 0, random);
        const after = play(start, shoot({ x: 1, z: 0 }, { power: 5 }), EIGHT_BALL);
        expect(after).toMatchObject({ player: 1, isBreak: true, cueBall: "behind-line" });
        expect(ballsLeft(after.balls)).toHaveLength(15);
        expect(after.lastShot?.foul).toBe("weak-break");
    });
});

describe("nine-ball", () => {
    it("is won with the nine, if the lowest ball is hit first", () => {
        const state = frame(NINE_BALL, { 0: BEHIND, 9: BY_CORNER });
        expect(play(state, INTO_IT, NINE_BALL).winner).toBe(0);
        const early = frame(NINE_BALL, { 0: BEHIND, 2: FAR, 9: BY_CORNER });
        const after = play(early, INTO_IT, NINE_BALL);
        expect(after).toMatchObject({ winner: null, player: 1, cueBall: "anywhere" });
        expect(after.balls[9]).not.toBeNull();
        expect(ballsOn(after, NINE_BALL)).toEqual([2]);
    });

    it("puts a nine back that nobody called, where every shot is called", () => {
        const rules: PoolRules = { ...NINE_BALL, calls: "every" };
        const state = frame(rules, { 0: BEHIND, 9: BY_CORNER });
        expect(play(state, calling(9, CORNER), rules).winner).toBe(0);
        const after = play(state, calling(9, 0), rules);
        expect(after).toMatchObject({ winner: null, player: 1 });
        expect(after.balls[9]).not.toBeNull();
    });

    it("is lost by three fouls in a row, unless the players choose to play on", () => {
        const state = frame(NINE_BALL, { 0: BEHIND, 2: FAR, 9: AWAY }, { foulsInRow: [2, 0] });
        const miss = shoot({ x: 0, z: 1 }, { power: 5 });
        expect(play(state, miss, NINE_BALL).winner).toBe(1);
        expect(play(state, miss, { ...NINE_BALL, threeFouls: false }).winner).toBeNull();
        const good = play(state, shoot({ x: FAR.x - BEHIND.x, z: FAR.z - BEHIND.z }), NINE_BALL);
        expect(good.foulsInRow[0]).toBe(0);
    });
});

describe("blackball", () => {
    const [near, left, middle] = [
        { x: 0.5, z: 0.2 },
        { x: 0.5, z: -0.2 },
        { x: 0, z: 0 },
    ];
    /** Behind a ball by the far corner of the smaller table. */
    const [ball, behind] = [
        { x: 0.75, z: 0.3 },
        { x: 0.55, z: 0.1 },
    ];
    const groups = ["low", "high"] as const;

    it("gives a free shot at any ball after a foul, and a visit after that", () => {
        const table = { 0: middle, 1: near, 8: { x: -0.6, z: 0.2 }, 9: left };
        const fouled = play(frame(BLACKBALL, table, { groups }), shoot({ x: 0, z: 1 }, { power: 5 }), BLACKBALL);
        expect(fouled).toMatchObject({ player: 1, isFreeShot: true, cueBall: "behind-line" });
        expect(ballsOn(fouled, BLACKBALL)).toEqual([1, 8, 9]);
        const cue = fouled.balls[0]!;
        const free = play(fouled, shoot({ x: near.x - cue.x, z: near.z - cue.z }, { power: 45 }), BLACKBALL);
        expect(free.lastShot?.foul).toBeNull();
        expect(free).toMatchObject({ player: 1, isFreeShot: false, cueBall: "none" });
        expect(ballsOn(free, BLACKBALL)).toEqual([9]);
    });

    it("calls it a foul to pot only a ball of the other player", () => {
        const chain = { 0: { x: 0.35, z: -0.1 }, 1: behind, 8: { x: -0.6, z: 0.2 }, 9: ball };
        const after = play(frame(BLACKBALL, chain, { groups }), shoot(INTO_CORNER, { follow: -3 }), BLACKBALL);
        expect(after.lastShot).toMatchObject({ foul: "other-group", potted: [{ ball: 9 }] });
        expect(after).toMatchObject({ player: 1, isFreeShot: true });
    });

    it("has the same player break again when the black goes down on the break", () => {
        const table = { 0: behind, 1: near, 8: ball, 9: left };
        const after = play(frame(BLACKBALL, table, { isBreak: true }), INTO_IT, BLACKBALL);
        expect(after).toMatchObject({ player: 0, isBreak: true, winner: null });
        expect(ballsLeft(after.balls)).toHaveLength(15);
    });
});

describe("balls that fly", () => {
    const LONG = { x: 1, z: 0 };
    /** The cue ball, the ball in its way, and the one behind that. */
    const [FIRST, SECOND, THIRD] = [-0.6, -0.25, 0.4].map((x) => ({ x, z: 0 }));
    const JUMP = shoot(LONG, { power: 70, raise: 5 });
    const TOO_HARD = shoot(LONG, { power: 100, raise: 5 });
    const groups = ["low", "high"] as const;

    it("may jump over a ball in eight-ball", () => {
        const table = { 0: FIRST, 9: SECOND, 1: THIRD, 8: FAR, 2: FAR_TOO };
        const after = play(frame(EIGHT_BALL, table, { groups }), JUMP, EIGHT_BALL);
        expect(after.lastShot).toMatchObject({ foul: null });
    });

    it("may not jump over a ball in blackball", () => {
        const table = { 0: FIRST, 9: SECOND, 1: THIRD, 8: { x: -0.7, z: 0.3 } };
        const after = play(frame(BLACKBALL, table, { groups }), JUMP, BLACKBALL);
        expect(after.lastShot).toMatchObject({ foul: "jump" });
        expect(after).toMatchObject({ player: 1, isFreeShot: true, cueBall: "behind-line" });
    });

    it.each([
        ["eight-ball", EIGHT_BALL],
        ["nine-ball", NINE_BALL],
        ["blackball", BLACKBALL],
    ])("fouls in %s when the cue ball leaves the table, and puts it back", (_, rules) => {
        const table = { 0: FIRST, 1: SECOND, 8: { x: -0.7, z: 0.3 }, 9: { x: -0.4, z: -0.3 } };
        const after = play(frame(rules, table), TOO_HARD, rules);
        expect(after.lastShot).toMatchObject({ foul: "off-table", potted: [] });
        expect(after).toMatchObject({ player: 1, winner: null });
        expect(canPlaceCueBall(after, rules, after.balls[0]!)).toBe(true);
    });

    /** A ball hit from above by a very hard shot springs off the cloth and over the end cushion. */
    const knockOff = (rules: PoolRules, ball: number, others: Record<number, FlatVector>): PoolState => {
        const x = tableFor(rules).length / 2 - 0.27;
        const table = { ...others, 0: { x: x - 0.24, z: 0 }, [ball]: { x, z: 0 } };
        const after = play(
            frame(rules, table, { groups }),
            shoot(LONG, { power: 100, raise: 2, call: { ball, pocket: 0 } }),
            rules,
        );
        expect(after.lastShot).toMatchObject({ foul: "off-table" });
        return after;
    };

    it("leaves a ball off the table in eight-ball", () => {
        const after = knockOff(EIGHT_BALL, 1, { 2: FAR, 8: FAR_TOO });
        expect(after).toMatchObject({ player: 1, winner: null, cueBall: "anywhere" });
        expect(ballsLeft(after.balls)).toEqual([2, 8]);
    });

    it("loses the frame when the eight leaves the table", () => {
        expect(knockOff(EIGHT_BALL, 8, { 9: FAR_TOO }).winner).toBe(1);
    });

    it("puts only the nine back in nine-ball", () => {
        expect(ballsLeft(knockOff(NINE_BALL, 1, { 2: FAR, 9: FAR_TOO }).balls)).toEqual([2, 9]);
        expect(ballsLeft(knockOff(NINE_BALL, 9, { 1: FAR }).balls)).toEqual([1, 9]);
    });

    it("puts every ball back in blackball, the black on its spot", () => {
        const { balls } = knockOff(BLACKBALL, 8, { 1: { x: -0.7, z: 0.3 }, 9: { x: -0.4, z: -0.3 } });
        expect(ballsLeft(balls)).toEqual([1, 8, 9]);
        expect(balls[8]).toEqual({ x: tableFor(BLACKBALL).footSpot, z: 0 });
        const others = { 8: { x: -0.7, z: 0.3 }, 9: { x: -0.4, z: -0.3 } };
        expect(ballsLeft(knockOff(BLACKBALL, 1, others).balls)).toEqual([1, 8, 9]);
    });
});

describe("the computer", () => {
    it.each(POOL_RULES.versions)("plays $name to its end, with legal moves only", (version) => {
        const rules = versionRules(POOL_RULES, version);
        const { state } = playMatch(POOL_ENGINE, rules, ["hard", "easy"], 11, 250);
        expect([0, 1]).toContain(POOL_ENGINE.winnerOf(state));
    });
});

describe("moves and matches from outside", () => {
    const good = INTO_IT;

    it.each([
        null,
        "a shot",
        { ...good, aim: { x: 0, z: 0 } },
        { ...good, aim: { x: NaN, z: 1 } },
        { ...good, power: 0 },
        { ...good, power: 50.5 },
        { ...good, side: 4 },
        { ...good, raise: 6 },
        { ...good, raise: -1 },
        { ...good, raise: null },
        { ...good, place: { x: 1 } },
        { ...good, call: { ball: 3, pocket: 6 } },
        { ...good, call: { ball: 0, pocket: 1 } },
        { ...good, call: 3 },
    ])("does not read %j as a move", (move) => expect(POOL_ENGINE.readMove(move)).toBeNull());

    it("reads a move without a raise as one with a level cue", () => {
        const { raise, ...older } = good;
        expect(POOL_ENGINE.readMove(older)).toEqual({ ...older, raise });
    });

    it("does not read a broken match", () => {
        const rules = standardRules(POOL_RULES);
        const state = POOL_ENGINE.newMatch(rules, 2, 0, random);
        const broken: unknown[] = [
            null,
            { ...state, player: 2 },
            { ...state, balls: state.balls.slice(1) },
            { ...state, balls: moved(state.balls, { 0: null }) },
            { ...state, balls: moved(state.balls, { 1: state.balls[2] }) },
            { ...state, groups: ["low"] },
        ];
        broken.forEach((saved) => expect(POOL_ENGINE.readMatch(saved, rules, 2)).toBeNull());
        expect(POOL_ENGINE.readMatch(state, rules, 3)).toBeNull();
        expect(POOL_ENGINE.readMatch(state, NINE_BALL, 2)).toBeNull();
    });
});
