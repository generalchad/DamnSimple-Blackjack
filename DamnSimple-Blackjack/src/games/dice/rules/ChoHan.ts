import { sumOf } from "../../../core/dice/Dice";
import { Odds } from "../../../core/Money";
import { DiceGame } from "./DiceBets";

export const DEFAULT_COMMISSION_PERCENT = 5;

/**
 * Cho-Han with two dice under a cup: Cho is an even total and Han an odd one. The house keeps a
 * whole percentage of winnings, so 5% makes a win pay 19:20.
 */
export function createChoHan(commissionPercent = DEFAULT_COMMISSION_PERCENT): DiceGame {
    if (!Number.isInteger(commissionPercent) || commissionPercent < 0 || commissionPercent > 100) {
        throw new RangeError(`Expected a whole commission from 0 to 100 percent, received ${commissionPercent}.`);
    }
    const winOdds: Odds = { pays: 100 - commissionPercent, per: 100 };
    return {
        id: "cho-han",
        name: "Cho-Han",
        diceCount: 2,
        zones: [
            { id: "cho", oddsFor: (dice) => (sumOf(dice) % 2 === 0 ? winOdds : null) },
            { id: "han", oddsFor: (dice) => (sumOf(dice) % 2 === 1 ? winOdds : null) },
        ],
    };
}

export const CHO_HAN = createChoHan();
