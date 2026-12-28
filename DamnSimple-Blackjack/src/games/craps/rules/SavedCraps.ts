import { isDieFace } from "../../../core/dice/Dice";
import { isBetSize, readableStakes, ReadStep } from "../../../core/SharedBets";
import { isRecord } from "../../../utils/isRecord";
import { canStand, CrapsBets, isBetId, isPointNumber, Point, SMALLEST_BET } from "./CrapsBets";
import type { CrapsRules } from "./CrapsRules";
import { CrapsRound, CrapsState, NEW_CRAPS_TABLE } from "./CrapsTableEngine";

/** Reads a saved table. One that cannot be right starts afresh, and gives back every stake that can still be read. */
export function readCrapsState(saved: unknown, rules: CrapsRules): ReadStep<CrapsState> {
    if (!isRecord(saved)) {
        return { state: NEW_CRAPS_TABLE, returnedCents: {} };
    }
    const { point, bets, lastRound } = saved;
    if (!isPoint(point) || !areTableBets(bets, point, rules)) {
        return { state: NEW_CRAPS_TABLE, returnedCents: readableStakes(bets, isBetId) };
    }
    return { state: { point, bets, lastRound: readRound(lastRound, rules) }, returnedCents: {} };
}

function readRound(saved: unknown, rules: CrapsRules): CrapsRound | null {
    if (!isRecord(saved) || !Array.isArray(saved.dice) || saved.dice.length !== 2) {
        return null;
    }
    const [first, second] = saved.dice as unknown[];
    const { point, bets } = saved;
    if (!isDieFace(first) || !isDieFace(second) || !isPoint(point) || !areTableBets(bets, point, rules)) {
        return null;
    }
    return { dice: [first, second], point, bets };
}

function isPoint(saved: unknown): saved is Point {
    return saved === null || isPointNumber(saved);
}

function areTableBets(saved: unknown, point: Point, rules: CrapsRules): saved is Record<string, CrapsBets> {
    return isRecord(saved) && Object.values(saved).every((bets) => isBets(bets) && canStand(bets, point, rules));
}

function isBets(saved: unknown): saved is CrapsBets {
    return (
        isRecord(saved) &&
        Object.entries(saved).every(([id, chips]) => isBetId(id) && isBetSize(chips) && chips >= SMALLEST_BET)
    );
}
