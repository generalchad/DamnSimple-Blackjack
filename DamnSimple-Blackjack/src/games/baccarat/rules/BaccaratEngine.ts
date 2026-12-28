import { readableStakes, SharedBetEngine } from "../../../core/SharedBets";
import { isRecord } from "../../../utils/isRecord";
import { BACCARAT_RULES, BaccaratBets, BaccaratRules, isBetId, SMALLEST_BET } from "./BaccaratBets";
import { BaccaratState, dealRound, placeBets } from "./BaccaratTableEngine";
import { readBaccaratState } from "./SavedBaccarat";

/** Baccarat as a game with shared bets. */
export const BACCARAT_ENGINE: SharedBetEngine<BaccaratBets, BaccaratState, BaccaratRules> = {
    id: "baccarat",
    ruleList: BACCARAT_RULES,
    smallestBet: SMALLEST_BET,
    readState: (saved, _rules, randomInt) => ({
        state: readBaccaratState(saved, randomInt),
        returnedCents: readableStakes(isRecord(saved) ? saved.bets : null, isBetId),
    }),
    placeBets,
    // A coup is dealt in one step, so until then every bet can come back.
    betsToPlayOut: () => ({}),
    playRound: dealRound,
};
