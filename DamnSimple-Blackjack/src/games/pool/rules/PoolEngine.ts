import type { FlatVector } from "../../../casino/motion/FlatSurface";
import type { MatchEngine } from "../../../core/Match";
import { isRecord } from "../../../utils/isRecord";
import { choosePoolMove } from "./PoolComputer";
import { POOL_RULES, PoolRules, tableFor } from "./PoolRules";
import { HARDEST_SHOT, MOST_RAISE, MOST_SPIN, playShot, ShotResult } from "./PoolShot";
import {
    BallGroup,
    ballsLeft,
    ballsOn,
    ballsToCall,
    EIGHT,
    freePlaceNear,
    groupOf,
    isOnEight,
    mustCall,
    NINE,
    otherGroup,
    PoolCall,
    PoolFoul,
    PoolMove,
    PoolState,
    rackBalls,
    ShotReport,
    withCueBall,
} from "./PoolState";

/** How many balls have to reach a cushion, or cross the middle in blackball, if a break pots none. */
const BREAK_CUSHIONS = 4;
const BREAK_CROSSINGS = 2;
const MOST_FOULS = 3;
/** How long the players look at the table after the last ball stops. */
const SETTLE_MS = 700;
const POCKETS = 6;

function newFrame(rules: PoolRules, player: number, randomInt: (maxExclusive: number) => number): PoolState {
    return {
        balls: rackBalls(rules, randomInt),
        player,
        winner: null,
        isBreak: true,
        groups: [null, null],
        cueBall: "behind-line",
        isFreeShot: false,
        foulsInRow: [0, 0],
        lastShot: null,
    };
}

function isPot({ potted }: ShotResult, isWanted: (ball: number) => boolean): boolean {
    return potted.some(({ ball }) => isWanted(ball));
}

function foulOf(state: PoolState, rules: PoolRules, shot: ShotResult): PoolFoul | null {
    const { potted, firstHit, hasReachedCushion, cushionedBalls, crossedMiddle, offTable, hasJumped } = shot;
    const hasPotted = isPot(shot, (ball) => ball !== 0);
    const isStrong = rules.game === "blackball" ? crossedMiddle >= BREAK_CROSSINGS : cushionedBalls >= BREAK_CUSHIONS;
    if (offTable.length > 0) {
        return "off-table";
    }
    if (state.isBreak && !hasPotted && !isStrong) {
        return "weak-break";
    }
    if (potted.some(({ ball }) => ball === 0)) {
        return "scratch";
    }
    if (rules.game === "blackball" && hasJumped) {
        return "jump";
    }
    if (firstHit === null) {
        return "no-hit";
    }
    if (!ballsOn(state, rules).includes(firstHit)) {
        return "wrong-ball";
    }
    if (!hasPotted && !hasReachedCushion && !state.isBreak) {
        return "no-cushion";
    }
    const group = state.groups[state.player];
    const isOpen = state.isBreak || state.isFreeShot || group === null;
    const hasPottedOwn = isPot(shot, (ball) => ball === EIGHT || groupOf(ball) === group);
    return rules.game === "blackball" && !isOpen && hasPotted && !hasPottedOwn ? "other-group" : null;
}

/** The balls after a shot, with the cue ball back on the table, and those on the spot that must not be gone yet. */
function tidied(rules: PoolRules, { places, offTable }: ShotResult, respot: number | null): (FlatVector | null)[] {
    const table = tableFor(rules);
    const balls = [...places];
    // In blackball, every ball that left the table comes back: the black first, then the reds, then the yellows.
    const isBlackball = rules.game === "blackball";
    const returned = isBlackball ? offTable.filter((ball) => ball !== 0 && ball !== EIGHT).sort((a, b) => a - b) : [];
    const first = isBlackball && offTable.includes(EIGHT) ? EIGHT : respot;
    for (const ball of first === null ? returned : [first, ...returned]) {
        balls[ball] = freePlaceNear(table, balls, ball, table.footSpot, 1);
    }
    balls[0] ??= freePlaceNear(table, balls, 0, table.headLine, -1);
    return balls;
}

/** The match after somebody has the next shot, by what they may do with the cue ball. */
function passTurn(state: PoolState, rules: PoolRules, foul: PoolFoul | null, wasBreak: boolean): PoolState {
    const { player } = state;
    if (rules.game === "blackball") {
        return foul === null
            ? { ...state, player: 1 - player, cueBall: "none" }
            : { ...state, player: 1 - player, isFreeShot: true, cueBall: "behind-line" };
    }
    const freedom = wasBreak && rules.game === "eight-ball" ? "behind-line" : rules.cueBall;
    return { ...state, player: 1 - player, cueBall: foul === null ? "none" : freedom };
}

/** Whether the called ball went where the player said. A shot that needed no call always counts. */
function wentAsCalled(state: PoolState, rules: PoolRules, { call }: PoolMove, { potted }: ShotResult): boolean {
    return !mustCall(state, rules) || potted.some(({ ball, pocket }) => ball === call?.ball && pocket === call.pocket);
}

function winEight(state: PoolState, rules: PoolRules, move: PoolMove, shot: ShotResult, foul: PoolFoul | null) {
    const { player } = state;
    // In blackball, the last ball of a group and the black may go down together.
    const isDue = isOnEight(state, player, rules.game === "blackball" ? shot.places : state.balls);
    return isDue && foul === null && wentAsCalled(state, rules, move, shot) ? player : 1 - player;
}

function afterEightBall(state: PoolState, move: PoolMove, rules: PoolRules, shot: ShotResult): PoolState {
    const { player } = state;
    const foul = foulOf(state, rules, shot);
    // Off the table counts as down for the eight, but not for the black.
    const eightWentDown =
        isPot(shot, (ball) => ball === EIGHT) || (rules.game === "eight-ball" && shot.offTable.includes(EIGHT));
    const isUncalled = foul === null && shot.potted.length > 0 && !wentAsCalled(state, rules, move, shot);
    const lastShot = { player, potted: shot.potted, foul, wasBreak: state.isBreak, isUncalled };
    const next: PoolState = { ...state, lastShot, isBreak: false, cueBall: "none", isFreeShot: false };
    if (eightWentDown && !state.isBreak) {
        const balls = tidied(rules, shot, null);
        return { ...next, balls, winner: winEight(state, rules, move, shot, foul) };
    }
    const balls = tidied(rules, shot, eightWentDown ? EIGHT : null);
    if (foul !== null) {
        return passTurn({ ...next, balls }, rules, foul, state.isBreak);
    }
    if (isUncalled) {
        // What went down stays down, and decides nothing.
        return passTurn({ ...next, balls }, rules, null, false);
    }
    const colours = shot.potted.flatMap(({ ball }) => groupOf(ball) ?? []);
    let { groups } = state;
    // In blackball, balls of both groups at once decide nothing.
    const isDecided = colours.length > 0 && (rules.game !== "blackball" || new Set(colours).size === 1);
    if (!state.isBreak && !state.isFreeShot && groups[player] === null && isDecided) {
        const own: BallGroup = colours[0];
        groups = player === 0 ? [own, otherGroup(own)] : [otherGroup(own), own];
    }
    const isOwn = (group: BallGroup): boolean => groups[player] === null || group === groups[player];
    if (state.isFreeShot || colours.some(isOwn) || eightWentDown) {
        return { ...next, balls, groups };
    }
    return passTurn({ ...next, balls, groups }, rules, null, false);
}

function afterNineBall(state: PoolState, move: PoolMove, rules: PoolRules, shot: ShotResult): PoolState {
    const { player } = state;
    const foul = foulOf(state, rules, shot);
    const nineWentDown = isPot(shot, (ball) => ball === NINE) || shot.offTable.includes(NINE);
    const isUncalled = foul === null && shot.potted.length > 0 && !wentAsCalled(state, rules, move, shot);
    const lastShot = { player, potted: shot.potted, foul, wasBreak: state.isBreak, isUncalled };
    const fouls = foul === null ? 0 : state.foulsInRow[player] + 1;
    const foulsInRow = state.foulsInRow.map((count, index) => (index === player ? fouls : count));
    const next: PoolState = { ...state, lastShot, isBreak: false, cueBall: "none", foulsInRow };
    if (foul !== null) {
        const balls = tidied(rules, shot, nineWentDown ? NINE : null);
        if (rules.threeFouls && fouls >= MOST_FOULS) {
            return { ...next, balls, winner: 1 - player };
        }
        return passTurn({ ...next, balls }, rules, foul, false);
    }
    const balls = tidied(rules, shot, isUncalled && nineWentDown ? NINE : null);
    if (isUncalled) {
        return passTurn({ ...next, balls }, rules, null, false);
    }
    if (nineWentDown) {
        return { ...next, balls, winner: player };
    }
    return shot.potted.length > 0 ? { ...next, balls } : passTurn({ ...next, balls }, rules, null, false);
}

/** Who breaks a new rack after a break that does not count, or null if the frame goes on. */
function nextBreaker(state: PoolState, { game }: PoolRules, lastShot: ShotReport | null): number | null {
    if (!state.isBreak || lastShot === null) {
        return null;
    }
    if (game === "blackball" && lastShot.potted.some(({ ball }) => ball === EIGHT)) {
        return state.player;
    }
    return game === "eight-ball" && lastShot.foul === "weak-break" ? 1 - state.player : null;
}

function readVector(value: unknown): FlatVector | null {
    if (!isRecord(value)) {
        return null;
    }
    const { x, z } = value;
    const isPlace = [x, z].every((number) => typeof number === "number" && Math.abs(number) <= 10);
    return isPlace ? { x: x as number, z: z as number } : null;
}

function isStep(value: unknown, least: number, most: number): value is number {
    return typeof value === "number" && Number.isInteger(value) && value >= least && value <= most;
}

function readPoolMove(value: unknown): PoolMove | null {
    if (!isRecord(value)) {
        return null;
    }
    // A page that was loaded before cues could be raised leaves that out.
    const { power, follow, side, raise = 0 } = value;
    const call = value.call === null ? null : readCall(value.call);
    const aim = readVector(value.aim);
    const place = value.place === null ? null : readVector(value.place);
    const isSound =
        aim !== null &&
        // Too short to point anywhere for certain.
        aim.x * aim.x + aim.z * aim.z > 1e-6 &&
        (value.place === null || place !== null) &&
        isStep(power, 1, HARDEST_SHOT) &&
        isStep(follow, -MOST_SPIN, MOST_SPIN) &&
        isStep(side, -MOST_SPIN, MOST_SPIN) &&
        isStep(raise, 0, MOST_RAISE) &&
        (value.call === null || call !== null);
    return isSound ? { aim, place, power, follow, side, raise, call } : null;
}

function readCall(value: unknown): PoolCall | null {
    if (!isRecord(value)) {
        return null;
    }
    const { ball, pocket } = value;
    return isStep(ball, 1, 15) && isStep(pocket, 0, POCKETS - 1) ? { ball, pocket } : null;
}

function readBalls(value: unknown, count: number): (FlatVector | null)[] | null {
    if (!Array.isArray(value) || value.length !== count) {
        return null;
    }
    const balls = (value as unknown[]).map((place) => (place === null ? null : readVector(place)));
    const isSound = balls.every((place, index) => (place === null) === ((value as unknown[])[index] === null));
    return isSound && balls[0] !== null ? balls : null;
}

const GROUPS: readonly unknown[] = [null, "low", "high"];
const FREEDOMS: readonly unknown[] = ["none", "behind-line", "anywhere"];

function readPoolState(saved: unknown, rules: PoolRules, playerCount: number): PoolState | null {
    if (!isRecord(saved) || playerCount !== 2) {
        return null;
    }
    const balls = readBalls(saved.balls, rules.game === "nine-ball" ? 10 : 16);
    const { player, winner, isBreak, groups, cueBall, isFreeShot, foulsInRow, lastShot } = saved;
    const isPair = (value: unknown, isPart: (part: unknown) => boolean): boolean =>
        Array.isArray(value) && value.length === 2 && value.every(isPart);
    const isSound =
        balls !== null &&
        isStep(player, 0, 1) &&
        (winner === null || isStep(winner, 0, 1)) &&
        [isBreak, isFreeShot].every((flag) => typeof flag === "boolean") &&
        isPair(groups, (group) => GROUPS.includes(group)) &&
        FREEDOMS.includes(cueBall) &&
        isPair(foulsInRow, (count) => isStep(count, 0, MOST_FOULS)) &&
        (lastShot === null || (isRecord(lastShot) && Array.isArray(lastShot.potted))) &&
        (winner !== null || ballsLeft(balls).includes(rules.game === "nine-ball" ? NINE : EIGHT));
    if (!isSound) {
        return null;
    }
    try {
        // The simulator refuses balls that lie inside each other.
        playShot(tableFor(rules), balls, { aim: { x: 0, z: 1 }, power: 1, follow: 0, side: 0, raise: 0 });
    } catch {
        return null;
    }
    return { ...(saved as unknown as PoolState), balls };
}

export const POOL_ENGINE: MatchEngine<PoolState, PoolMove, PoolRules> = {
    id: "pool",
    ruleList: POOL_RULES,
    fewestPlayers: 2,
    mostPlayers: 2,
    // Players walk round the table for each shot.
    moveMs: 90_000,
    // The computer does too.
    computerMs: 3_400,
    newMatch: (rules, _playerCount, firstPlayer, randomInt) => newFrame(rules, firstPlayer, randomInt),
    turnOf: ({ player, winner }) => (winner === null ? player : null),
    winnerOf: ({ winner }) => winner,
    readMove: readPoolMove,
    play: (state, move, rules, randomInt) => {
        const placed = state.winner === null ? withCueBall(state, rules, move.place) : null;
        const callable = ballsToCall(state, rules);
        const isCallSound = callable.length === 0 || (move.call !== null && callable.includes(move.call.ball));
        if (placed === null || !isCallSound) {
            return null;
        }
        const shot = playShot(tableFor(rules), placed.balls, move);
        const after =
            rules.game === "nine-ball"
                ? afterNineBall(placed, move, rules, shot)
                : afterEightBall(placed, move, rules, shot);
        const showMs = shot.seconds * 1000 + SETTLE_MS;
        const breaker = nextBreaker(state, rules, after.lastShot);
        if (breaker !== null) {
            const again = newFrame(rules, breaker, randomInt);
            return { state: { ...again, lastShot: after.lastShot }, showMs };
        }
        return { state: after, showMs };
    },
    chooseMove: choosePoolMove,
    readMatch: readPoolState,
};
