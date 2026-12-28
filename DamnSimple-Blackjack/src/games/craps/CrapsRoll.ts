import type { SharedBetSession } from "../SharedBetSession";
import type { CrapsBets, CrapsSettlement, Point } from "./rules/CrapsBets";
import type { CrapsRules } from "./rules/CrapsRules";
import { CrapsDice, CrapsState, settleSeat } from "./rules/CrapsTableEngine";

/** A player's place at a Craps table, in the page or on the server. */
export type CrapsSession = SharedBetSession<CrapsBets, CrapsState, CrapsRules>;

/** A settled roll and what it did to one player's bets. */
export interface CrapsRoll extends CrapsSettlement {
    readonly dice: CrapsDice;
    /** The point the dice were rolled against, or null for a come-out roll. */
    readonly point: Point;
    /** What the player had on it. */
    readonly staked: CrapsBets;
}

export function lastRollOf({ state: { lastRound }, seatId, rules }: CrapsSession): CrapsRoll | null {
    return (
        lastRound && {
            dice: lastRound.dice,
            point: lastRound.point,
            staked: lastRound.bets[seatId] ?? {},
            ...settleSeat(lastRound, seatId, rules),
        }
    );
}
