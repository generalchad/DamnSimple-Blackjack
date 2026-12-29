import type { MatchEngine, MatchLevel } from "../../../core/Match";
import type { RandomInt } from "../../../core/RandomInt";
import { isRecord } from "../../../utils/isRecord";
import { BoardSpot, middleOf, RINGS, scoreAt } from "./DartBoard";
import { DARTS_RULES, DartsRules } from "./DartsRules";

export const DARTS_IN_A_VISIT = 3;

/** How a visit to the board went. */
export interface VisitReport {
    readonly player: number;
    readonly points: number;
    /** The player went below 0, or to 0 without the right last dart. Their points went back to what they were. */
    readonly isBust: boolean;
}

export interface DartsState {
    /** What each player has left. */
    readonly left: readonly number[];
    /** Whether a player's points count yet. */
    readonly hasOpened: readonly boolean[];
    readonly player: number;
    readonly winner: number | null;
    /** The darts in the board. The next player's first dart is thrown after these are pulled out. */
    readonly darts: readonly BoardSpot[];
    /** How many darts the player has thrown in this visit, and what they had before it. */
    readonly thrown: number;
    readonly leftBefore: number;
    readonly hadOpenedBefore: boolean;
    readonly lastVisit: VisitReport | null;
}

/** Where the player's hand sends the dart. It sticks close to that. */
export type DartsMove = BoardSpot;

/** Nobody throws quite where they mean to: how far off a dart lands, in millimetres. */
const HAND_SCATTER = 4;
const SKILL: Readonly<Record<MatchLevel, number>> = { easy: 30, hard: 11 };
const FARTHEST_SPOT = 600;
const FLIGHT_MS = 1_100;
/** Time to read what a visit scored, before the darts are pulled out. */
const VISIT_MS = 1_300;

function scatter(spot: BoardSpot, millimetres: number, randomInt: RandomInt): BoardSpot {
    // Three even numbers together fall mostly near the middle, like darts do.
    const off = (): number => ((randomInt(201) + randomInt(201) + randomInt(201) - 300) / 100) * millimetres;
    const round = (value: number): number => Math.round(value * 10) / 10 + 0;
    return { right: round(spot.right + off()), up: round(spot.up + off()) };
}

/** Whether a player with this much left has thrown too much. */
function isBustAt(left: number, isDouble: boolean, { finish }: DartsRules): boolean {
    return left < 0 || (finish === "double" && (left === 1 || (left === 0 && !isDouble)));
}

function afterDart(state: DartsState, spot: BoardSpot, rules: DartsRules): DartsState {
    const { player, thrown } = state;
    const score = scoreAt(spot);
    const isDouble = score.times === 2;
    const isOpen = state.hasOpened[player] || rules.opening === "any" || isDouble;
    const left = state.left[player] - (isOpen ? score.points : 0);
    const isBust = isBustAt(left, isDouble, rules);
    const darts = [...(thrown === 0 ? [] : state.darts), spot];
    const change = <T>(list: readonly T[], value: T): T[] => list.map((old, i) => (i === player ? value : old));
    const next: DartsState = {
        ...state,
        darts,
        thrown: thrown + 1,
        left: change(state.left, isBust ? state.leftBefore : left),
        hasOpened: change(state.hasOpened, isBust ? state.hadOpenedBefore : isOpen),
        winner: !isBust && left === 0 ? player : null,
    };
    const isOver = isBust || next.winner !== null || next.thrown === DARTS_IN_A_VISIT;
    if (!isOver) {
        return next;
    }
    const lastVisit = { player, points: isBust ? 0 : state.leftBefore - left, isBust };
    const following = (player + 1) % state.left.length;
    return next.winner !== null
        ? { ...next, lastVisit }
        : {
              ...next,
              lastVisit,
              player: following,
              thrown: 0,
              leftBefore: next.left[following],
              hadOpenedBefore: next.hasOpened[following],
          };
}

/** What to aim at with this much left: a finish if one dart can do it, and otherwise a way to one. */
export function chooseTarget(state: DartsState, { finish }: DartsRules): BoardSpot {
    const left = state.left[state.player];
    if (!state.hasOpened[state.player]) {
        return middleOf(20, 2);
    }
    if (finish === "any" && left <= 20) {
        return middleOf(left, 1);
    }
    if (left === 50) {
        return middleOf(25, 2);
    }
    if (left <= 40 && left % 2 === 0) {
        return middleOf(left / 2, 2);
    }
    if (left <= 60) {
        // A single that leaves an even number, and double 16 or 20 if it can.
        const single = [left - 40, left - 32, left - 16, left - 8, left - 4, left - 2].find(
            (points) => points >= 1 && points <= 20,
        );
        return middleOf(single ?? 1, 1);
    }
    return left - 60 >= 2 ? middleOf(20, 3) : middleOf(20, 1);
}

function readSpot(value: unknown): BoardSpot | null {
    if (!isRecord(value)) {
        return null;
    }
    const { right, up } = value;
    const isSound = [right, up].every((one) => typeof one === "number" && Math.abs(one) <= FARTHEST_SPOT);
    return isSound ? { right: right as number, up: up as number } : null;
}

function isCount(value: unknown, most: number): value is number {
    return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= most;
}

function readDartsMatch(saved: unknown, { start }: DartsRules, playerCount: number): DartsState | null {
    if (!isRecord(saved)) {
        return null;
    }
    const { left, hasOpened, player, winner, darts, thrown, leftBefore, hadOpenedBefore, lastVisit } = saved;
    const isListOf = (value: unknown, isPart: (part: unknown) => boolean): boolean =>
        Array.isArray(value) && value.length === playerCount && value.every(isPart);
    const isSound =
        isListOf(left, (points) => isCount(points, start)) &&
        isListOf(hasOpened, (flag) => typeof flag === "boolean") &&
        isCount(player, playerCount - 1) &&
        (winner === null || isCount(winner, playerCount - 1)) &&
        Array.isArray(darts) &&
        darts.length <= DARTS_IN_A_VISIT &&
        darts.every((dart) => readSpot(dart) !== null) &&
        isCount(thrown, DARTS_IN_A_VISIT) &&
        isCount(leftBefore, start) &&
        typeof hadOpenedBefore === "boolean" &&
        (lastVisit === null || isRecord(lastVisit));
    return isSound ? (saved as unknown as DartsState) : null;
}

export const DARTS_ENGINE: MatchEngine<DartsState, DartsMove, DartsRules> = {
    id: "darts",
    ruleList: DARTS_RULES,
    fewestPlayers: 2,
    mostPlayers: 4,
    moveMs: 30_000,
    computerMs: 900,
    newMatch: ({ start }, playerCount, firstPlayer) => ({
        left: Array.from({ length: playerCount }, () => start),
        hasOpened: Array.from({ length: playerCount }, () => false),
        player: firstPlayer,
        winner: null,
        darts: [],
        thrown: 0,
        leftBefore: start,
        hadOpenedBefore: false,
        lastVisit: null,
    }),
    turnOf: ({ player, winner }) => (winner === null ? player : null),
    winnerOf: ({ winner }) => winner,
    readMove: readSpot,
    play: (state, move, rules, randomInt) => {
        if (state.winner !== null) {
            return null;
        }
        const after = afterDart(state, scatter(move, HAND_SCATTER, randomInt), rules);
        const isVisitOver = after.thrown === 0 || after.winner !== null;
        return { state: after, showMs: FLIGHT_MS + (isVisitOver ? VISIT_MS : 0) };
    },
    chooseMove: (state, rules, level, randomInt) => {
        const isOpen = state.hasOpened[state.player] || rules.opening === "any";
        const target =
            level === "easy" && isOpen && state.left[state.player] > 60
                ? middleOf(20, 1)
                : chooseTarget(isOpen ? { ...state, hasOpened: state.hasOpened.map(() => true) } : state, rules);
        const spot = scatter(target, SKILL[level], randomInt);
        const kept = (value: number): number => Math.max(-RINGS.board, Math.min(RINGS.board, value));
        return { right: kept(spot.right), up: kept(spot.up) };
    },
    readMatch: readDartsMatch,
};
