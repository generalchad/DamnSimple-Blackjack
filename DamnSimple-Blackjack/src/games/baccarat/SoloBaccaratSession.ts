import type { BetZoneDescriptor } from "../../core/CasinoStationSession";
import { RandomInt } from "../../core/RandomInt";
import { CasinoWalletStorage } from "../../core/storage/CasinoWalletStorage";
import { SOLO_SEAT, SoloSharedBetSession } from "../SoloSharedBetSession";
import { BACCARAT_BETS, BaccaratBet, BaccaratBets, BaccaratRules, BetResult, SMALLEST_BET } from "./rules/BaccaratBets";
import { BACCARAT_ENGINE } from "./rules/BaccaratEngine";
import { BaccaratState, settleSeat } from "./rules/BaccaratTableEngine";
import { Coup, Winner } from "./rules/Coup";

export const BACCARAT_BET_ZONES: readonly BetZoneDescriptor[] = BACCARAT_BETS.map((id) => ({
    id,
    minBet: SMALLEST_BET,
    openingBet: 0,
}));

/** A dealt coup and what the player's bets on it came to. */
export interface SoloRound {
    readonly coup: Coup;
    readonly bets: BaccaratBets;
    readonly results: Readonly<Partial<Record<BaccaratBet, BetResult>>>;
}

/** Baccarat played in the page. */
export class SoloBaccaratSession extends SoloSharedBetSession<BaccaratBets, BaccaratState, BaccaratRules> {
    constructor(wallet: CasinoWalletStorage, randomInt: RandomInt) {
        super(BACCARAT_ENGINE, wallet, randomInt);
    }

    /** Who won each coup from this shoe, oldest first. */
    public get winners(): readonly Winner[] {
        return this.state.winners;
    }

    public get cardsLeft(): number {
        return this.state.shoe.length;
    }

    public get lastRound(): SoloRound | null {
        const { lastRound } = this.state;
        return (
            lastRound && {
                coup: lastRound.coup,
                bets: lastRound.bets[SOLO_SEAT] ?? {},
                results: settleSeat(lastRound, SOLO_SEAT, this.rules),
            }
        );
    }

    /** Takes the bets, deals, settles and saves, all before it returns. Null if the bets cannot be taken. */
    public deal(bets: BaccaratBets): SoloRound | null {
        return this.play(bets) ? this.lastRound : null;
    }
}
