import { DEFAULT_FUNDS } from "../../Constants";
import type { BetZoneDescriptor } from "../../core/CasinoStationSession";
import { centsToChips, chipsToCents, maxWholeChipBet } from "../../core/Money";
import { RandomInt } from "../../core/RandomInt";
import { CasinoWalletStorage } from "../../core/storage/CasinoWalletStorage";
import {
    BACCARAT_BETS,
    BaccaratBet,
    BaccaratBets,
    BetResult,
    DEFAULT_BACCARAT_RULES,
    SMALLEST_BET,
} from "./rules/BaccaratBets";
import { BaccaratState, dealRound, placeBets, settleSeat } from "./rules/BaccaratTableEngine";
import { Coup, Winner } from "./rules/Coup";
import { readBaccaratState } from "./rules/SavedBaccarat";

const STARTING_CENTS = chipsToCents(DEFAULT_FUNDS);
const GAME_ID = "baccarat";
const SEAT = "solo";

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

/** Baccarat played in the page: a table with one seat, and the wallet that every solo game shares. */
export class SoloBaccaratSession {
    private state: BaccaratState;
    private cents: number;

    constructor(
        private readonly wallet: CasinoWalletStorage,
        private readonly randomInt: RandomInt,
    ) {
        this.state = readBaccaratState(wallet.loadRound(GAME_ID), randomInt);
        this.cents = wallet.loadCents(STARTING_CENTS);
    }

    /** Everything the player has, with the last coup's winnings already in it. */
    public get balanceCents(): number {
        return this.cents;
    }

    /** The most the player can bet, in whole chips. */
    public get bettingFunds(): number {
        return maxWholeChipBet(this.cents);
    }

    public get isOutOfFunds(): boolean {
        return centsToChips(this.cents) < SMALLEST_BET;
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
                bets: lastRound.bets[SEAT] ?? {},
                results: settleSeat(lastRound, SEAT, DEFAULT_BACCARAT_RULES),
            }
        );
    }

    /** Takes the bets, deals, settles and saves, all before it returns. Null if the bets cannot be taken. */
    public deal(bets: BaccaratBets): SoloRound | null {
        const placed = placeBets(this.state, SEAT, bets, this.cents);
        if (!placed.ok) {
            return null;
        }
        const { state, payoutsCents } = dealRound(placed.state, DEFAULT_BACCARAT_RULES, this.randomInt);
        this.state = state;
        this.cents = Math.min(placed.balanceCents + (payoutsCents[SEAT] ?? 0), Number.MAX_SAFE_INTEGER);
        // One write both takes the stakes and pays the wins. The saved table after it only says what to show.
        this.wallet.saveCents(this.cents);
        this.wallet.saveRound(GAME_ID, this.state);
        return this.lastRound;
    }

    public resetFunds(): void {
        this.cents = STARTING_CENTS;
        this.wallet.saveCents(this.cents);
    }
}
