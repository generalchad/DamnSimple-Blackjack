import { DieFace, rollDie, sumOf } from "../../../core/dice/Dice";
import { RandomInt } from "../../../core/RandomInt";
import { BetStep, RoundStep, takeStakes, totalChips, totalPayoutCents } from "../../../core/SharedBets";
import {
    areWithinLimits,
    CRAPS_BETS,
    CrapsBets,
    CrapsSettlement,
    isBetId,
    isBetOpen,
    isPointNumber,
    Point,
    settleBets,
    SMALLEST_BET,
} from "./CrapsBets";
import type { CrapsRules } from "./CrapsRules";

export type CrapsDice = readonly [DieFace, DieFace];

/** A roll that has been settled, with the point it was rolled against and what every seat had on it. */
export interface CrapsRound {
    readonly dice: CrapsDice;
    readonly point: Point;
    readonly bets: Readonly<Record<string, CrapsBets>>;
}

/** One table between rolls. Players' balances are not part of it, because every game shares one wallet. */
export interface CrapsState {
    readonly point: Point;
    /** Bets that are paid for and not decided yet, by seat. */
    readonly bets: Readonly<Record<string, CrapsBets>>;
    readonly lastRound: CrapsRound | null;
}

export const NEW_CRAPS_TABLE: CrapsState = { point: null, bets: {}, lastRound: null };

/**
 * Puts a seat's bets on the table in place of the ones it had there. A bet that is closed must stay as it is, and Odds
 * must keep to their limit.
 */
export function placeBets(
    state: CrapsState,
    seatId: string,
    bets: CrapsBets,
    balanceCents: number,
    rules: CrapsRules,
): BetStep<CrapsState> {
    const step = takeStakes(state, seatId, bets, balanceCents, { isBetId, smallestBet: SMALLEST_BET });
    if (!step.ok) {
        return step;
    }
    const before = state.bets[seatId] ?? {};
    const isChanged = (bet: keyof CrapsBets): boolean => (before[bet] ?? 0) !== (bets[bet] ?? 0);
    if (CRAPS_BETS.some((bet) => isChanged(bet) && !isBetOpen(bet, state.point))) {
        return { ok: false, error: "BET_CLOSED" };
    }
    return areWithinLimits(bets, state.point, rules) ? step : { ok: false, error: "OVER_LIMIT" };
}

/** The bets of a seat that are closed until the dice decide them. */
export function betsToPlayOut({ bets, point }: CrapsState, seatId: string): CrapsBets {
    const seatBets = bets[seatId] ?? {};
    return Object.fromEntries(
        CRAPS_BETS.filter((bet) => seatBets[bet] && !isBetOpen(bet, point)).map((bet) => [bet, seatBets[bet]]),
    );
}

/** The point after a roll: a number sets it, and the same number or a seven clears it. */
function pointAfter(total: number, point: Point): Point {
    if (point === null) {
        return isPointNumber(total) ? total : null;
    }
    return total === point || total === 7 ? null : point;
}

/** Rolls the dice once and settles every seat's bets, all in one step. */
export function rollRound(state: CrapsState, rules: CrapsRules, randomInt: RandomInt): RoundStep<CrapsState> {
    const round: CrapsRound = {
        dice: [rollDie(randomInt), rollDie(randomInt)],
        point: state.point,
        bets: state.bets,
    };
    const seats = Object.keys(round.bets).map((seatId) => ({ seatId, ...settleSeat(round, seatId, rules) }));
    return {
        state: {
            point: pointAfter(sumOf(round.dice), state.point),
            bets: Object.fromEntries(
                seats.filter(({ bets }) => totalChips(bets) > 0).map(({ seatId, bets }) => [seatId, bets]),
            ),
            lastRound: round,
        },
        payoutsCents: Object.fromEntries(seats.map(({ seatId, results }) => [seatId, totalPayoutCents(results)])),
    };
}

/** What a seat's bets came to, and where the rest now lie. A round's dice and bets say it all. */
export function settleSeat({ dice, point, bets }: CrapsRound, seatId: string, rules: CrapsRules): CrapsSettlement {
    return settleBets(bets[seatId] ?? {}, sumOf(dice), point, rules);
}
