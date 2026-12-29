import type { FlatVector } from "../../../casino/motion/FlatSurface";
import type { MatchEngine } from "../../../core/Match";
import { isRecord } from "../../../utils/isRecord";
import { distanceFromMiddle, isStart, LINES, valueAt } from "./CrokinoleBoard";
import { chooseFlick } from "./CrokinoleComputer";
import { CROKINOLE_RULES, CrokinoleRules } from "./CrokinoleRules";
import { Disc, DiscFlick, isFreeStart, playFlick } from "./CrokinoleShot";

export type FlickFault =
    /** The other player had discs on the board, and none was hit. */
    | "no-hit"
    /** The board had none of the other player's discs, and the shot stayed out of the middle ring. */
    | "hiding";

export interface FlickReport {
    readonly player: number;
    readonly fault: FlickFault | null;
    /** Discs of each player that dropped into the hole. */
    readonly sunk: readonly number[];
}

export interface CrokinoleState {
    readonly discs: readonly Disc[];
    readonly player: number;
    /** Who shot first in this round. */
    readonly starter: number;
    /** Counted from 1. */
    readonly round: number;
    /** The discs that each player has yet to shoot in this round. */
    readonly discsLeft: readonly number[];
    /** How many of each player's discs were in the hole in this round. */
    readonly twenties: readonly number[];
    readonly points: readonly number[];
    readonly isOver: boolean;
    readonly lastFlick: FlickReport | null;
    /** What each player's discs came to in the round before, or null in the first. */
    readonly lastRound: readonly number[] | null;
}

export type CrokinoleMove = DiscFlick;

const ROUNDS = 4;
const HUNDRED = 100;
const SETTLE_MS = 800;
/** Time to look at the board before it is cleared for the next round. */
const ROUND_MS = 2_500;

/** What a player's discs come to in this round so far. */
export function roundScore({ discs, twenties }: CrokinoleState, player: number): number {
    const onBoard = discs.filter(({ owner }) => owner === player).map(valueAt);
    return onBoard.reduce<number>((sum, value) => sum + value, 0) + 20 * twenties[player];
}

function newRound(rules: CrokinoleRules, starter: number, before: CrokinoleState | null): CrokinoleState {
    return {
        discs: [],
        player: starter,
        starter,
        round: (before?.round ?? 0) + 1,
        discsLeft: [rules.discs, rules.discs],
        twenties: [0, 0],
        points: before?.points ?? [0, 0],
        isOver: false,
        lastFlick: before?.lastFlick ?? null,
        lastRound: null,
    };
}

function endRound(state: CrokinoleState, rules: CrokinoleRules): CrokinoleState {
    const scores = [0, 1].map((player) => roundScore(state, player));
    const lead = scores[0] - scores[1];
    const gains =
        rules.scoring === "hundred"
            ? [Math.max(0, lead), Math.max(0, -lead)]
            : [1 + Math.sign(lead), 1 - Math.sign(lead)];
    const points = state.points.map((sum, player) => sum + gains[player]);
    const isOver = rules.scoring === "hundred" ? points.some((sum) => sum >= HUNDRED) : state.round >= ROUNDS;
    const scored = { ...state, points, lastRound: scores };
    return isOver ? { ...scored, isOver } : { ...newRound(rules, 1 - state.starter, scored), lastRound: scores };
}

function afterFlick(
    state: CrokinoleState,
    move: CrokinoleMove,
    rules: CrokinoleRules,
): { state: CrokinoleState; seconds: number } {
    const { player, discs } = state;
    const result = playFlick(discs, move, player);
    const hasTarget = discs.some(({ owner }) => owner !== player);
    const fault: FlickFault | null = hasTarget
        ? result.hasHitOther
            ? null
            : "no-hit"
        : !rules.noHiding || result.hasReachedRing
          ? null
          : "hiding";
    const isValid = fault === null;
    const sunk = [0, 1].map((one) => (isValid ? result.sunk.filter((owner) => owner === one).length : 0));
    const next: CrokinoleState = {
        ...state,
        // After a fault, every disc that moved is taken away.
        discs: isValid ? result.discs : result.untouched,
        player: 1 - player,
        discsLeft: state.discsLeft.map((left, one) => (one === player ? left - 1 : left)),
        twenties: state.twenties.map((count, one) => count + sunk[one]),
        lastFlick: { player, fault, sunk },
        lastRound: null,
    };
    return { state: next, seconds: result.seconds };
}

function readPlace(value: unknown, farthest: number): FlatVector | null {
    if (!isRecord(value)) {
        return null;
    }
    const { x, z } = value;
    const isSound = [x, z].every((one) => typeof one === "number" && Math.abs(one) <= farthest);
    return isSound ? { x: x as number, z: z as number } : null;
}

function isCount(value: unknown, most: number): value is number {
    return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= most;
}

function readFlick(value: unknown): CrokinoleMove | null {
    if (!isRecord(value)) {
        return null;
    }
    const [place, aim] = [readPlace(value.place, 1), readPlace(value.aim, 10)];
    const { power } = value;
    return place !== null && aim !== null && distanceFromMiddle(aim) > 1e-3 && isCount(power, 100) && power > 0
        ? { place, aim, power }
        : null;
}

function readCrokinole(saved: unknown, rules: CrokinoleRules, playerCount: number): CrokinoleState | null {
    if (!isRecord(saved) || playerCount !== 2) {
        return null;
    }
    const isPair = (value: unknown, most: number): boolean =>
        Array.isArray(value) && value.length === 2 && value.every((part) => isCount(part, most));
    const { discs, player, starter, round, discsLeft, twenties, points, isOver, lastFlick, lastRound } = saved;
    const isDisc = (disc: unknown): boolean => {
        const place = readPlace(disc, 1);
        return place !== null && distanceFromMiddle(place) < LINES.outer && isCount((disc as Disc).owner, 1);
    };
    const isSound =
        Array.isArray(discs) &&
        discs.length <= 2 * rules.discs &&
        discs.every(isDisc) &&
        isCount(player, 1) &&
        isCount(starter, 1) &&
        isCount(round, 1_000) &&
        isPair(discsLeft, rules.discs) &&
        isPair(twenties, 2 * rules.discs) &&
        isPair(points, 1_000) &&
        typeof isOver === "boolean" &&
        (isOver || (discsLeft as number[])[player] > 0) &&
        (lastFlick === null || isRecord(lastFlick)) &&
        (lastRound === null || isPair(lastRound, 1_000));
    return isSound ? (saved as unknown as CrokinoleState) : null;
}

export const CROKINOLE_ENGINE: MatchEngine<CrokinoleState, CrokinoleMove, CrokinoleRules> = {
    id: "crokinole",
    ruleList: CROKINOLE_RULES,
    fewestPlayers: 2,
    mostPlayers: 2,
    moveMs: 45_000,
    computerMs: 900,
    newMatch: (rules, _playerCount, firstPlayer) => newRound(rules, firstPlayer, null),
    turnOf: ({ player, isOver }) => (isOver ? null : player),
    winnerOf: ({ points: [one, other] }) => (one === other ? null : one > other ? 0 : 1),
    readMove: readFlick,
    play: (state, move, rules) => {
        if (state.isOver || !isStart(move.place, state.player) || !isFreeStart(state.discs, move.place)) {
            return null;
        }
        const { state: after, seconds } = afterFlick(state, move, rules);
        const isRoundOver = after.discsLeft.every((left) => left === 0);
        return {
            state: isRoundOver ? endRound(after, rules) : after,
            showMs: seconds * 1000 + SETTLE_MS + (isRoundOver ? ROUND_MS : 0),
        };
    },
    chooseMove: chooseFlick,
    readMatch: readCrokinole,
};
