import type { SharedBetEngine } from "../../../core/SharedBets";
import { CrapsBets, SMALLEST_BET } from "./CrapsBets";
import { CRAPS_RULES, CrapsRules } from "./CrapsRules";
import { betsToPlayOut, CrapsState, placeBets, rollRound } from "./CrapsTableEngine";
import { readCrapsState } from "./SavedCraps";

/** Craps as a game with shared bets. */
export const CRAPS_ENGINE: SharedBetEngine<CrapsBets, CrapsState, CrapsRules> = {
    id: "craps",
    ruleList: CRAPS_RULES,
    smallestBet: SMALLEST_BET,
    readState: readCrapsState,
    placeBets,
    betsToPlayOut,
    playRound: rollRound,
};
