import { RandomInt } from "../../core/RandomInt";
import { CasinoWalletStorage } from "../../core/storage/CasinoWalletStorage";
import { SOLO_SEAT, SoloSharedBetSession } from "../SoloSharedBetSession";
import { CrapsBets, CrapsSettlement, Point } from "./rules/CrapsBets";
import { CRAPS_ENGINE } from "./rules/CrapsEngine";
import type { CrapsRules } from "./rules/CrapsRules";
import { CrapsDice, CrapsState, settleSeat } from "./rules/CrapsTableEngine";

/** A settled roll and what it did to the player's bets. */
export interface SoloRoll extends CrapsSettlement {
    readonly dice: CrapsDice;
    /** The point the dice were rolled against, or null for a come-out roll. */
    readonly point: Point;
}

/** Craps played in the page. */
export class SoloCrapsSession extends SoloSharedBetSession<CrapsBets, CrapsState, CrapsRules> {
    constructor(wallet: CasinoWalletStorage, randomInt: RandomInt) {
        super(CRAPS_ENGINE, wallet, randomInt);
    }

    public get point(): Point {
        return this.state.point;
    }

    public get lastRoll(): SoloRoll | null {
        const { lastRound } = this.state;
        return (
            lastRound && {
                dice: lastRound.dice,
                point: lastRound.point,
                ...settleSeat(lastRound, SOLO_SEAT, this.rules),
            }
        );
    }

    /** Takes the bets, rolls, settles and saves, all before it returns. Null if the bets cannot be taken. */
    public roll(bets: CrapsBets): SoloRoll | null {
        return this.play(bets) ? this.lastRoll : null;
    }
}
