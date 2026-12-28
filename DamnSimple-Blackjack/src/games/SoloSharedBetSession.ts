import { DEFAULT_FUNDS } from "../Constants";
import { chipsToCents, maxWholeChipBet } from "../core/Money";
import { RandomInt } from "../core/RandomInt";
import { areSameRules, readRules, RuleSet, standardRules } from "../core/RuleOptions";
import { ChipBets, hasUndecidedBets, SharedBetEngine, SharedBetState, stakeCents } from "../core/SharedBets";
import { CasinoWalletStorage } from "../core/storage/CasinoWalletStorage";

const STARTING_CENTS = chipsToCents(DEFAULT_FUNDS);
export const SOLO_SEAT = "solo";

/** A game with shared bets played in the page: a table with one seat, and the wallet that every solo game shares. */
export class SoloSharedBetSession<
    Bets extends ChipBets,
    State extends SharedBetState<Bets>,
    Rules extends RuleSet<Rules>,
> {
    protected state: State;
    private tableRules: Rules;
    private cents: number;

    constructor(
        private readonly engine: SharedBetEngine<Bets, State, Rules>,
        private readonly wallet: CasinoWalletStorage,
        private readonly randomInt: RandomInt,
    ) {
        const saved = wallet.loadRound(engine.id);
        this.tableRules = readRules(engine.ruleList, wallet.loadRules(engine.id));
        this.cents = wallet.loadCents(STARTING_CENTS);
        const { state, returnedCents } = engine.readState(saved, this.tableRules, randomInt);
        this.state = state;
        const returned = returnedCents[SOLO_SEAT] ?? 0;
        if (returned > 0) {
            this.moveTo(state, this.cents + returned);
        }
    }

    /** The rules of the table. Bets on it are settled under the ones they were made under. */
    public get rules(): Rules {
        return this.tableRules;
    }

    /** Everything the player has apart from the stakes on the table, with the last round's winnings already in it. */
    public get balanceCents(): number {
        return this.cents;
    }

    /** The bets that no round has decided yet. */
    public get undecidedBets(): Bets {
        return this.state.bets[SOLO_SEAT] ?? ({} as Bets);
    }

    /** The most the player can have on the table, in whole chips, with what is there now. */
    public get bettingFunds(): number {
        return maxWholeChipBet(this.cents + stakeCents(this.state, SOLO_SEAT));
    }

    /** Whether the player can neither make a bet nor win one that is on the table. */
    public get isOutOfFunds(): boolean {
        return this.bettingFunds < this.engine.smallestBet;
    }

    /** Changes the rules, and clears the last round, which had other ones. False while a bet is undecided. */
    public changeRules(rules: Rules): boolean {
        if (hasUndecidedBets(this.state)) {
            return false;
        }
        if (!areSameRules(this.engine.ruleList, rules, this.tableRules)) {
            this.tableRules = rules;
            this.state = { ...this.state, lastRound: null };
            this.saveTable();
        }
        return true;
    }

    public resetFunds(): void {
        this.cents = STARTING_CENTS;
        this.wallet.saveCents(this.cents);
    }

    /** The bets that cannot be taken down now. */
    public get betsToPlayOut(): Bets {
        return this.engine.betsToPlayOut(this.state, SOLO_SEAT);
    }

    /** Puts these bets on the table in place of the ones there, and saves them. False if they cannot be taken. */
    public placeBets(bets: Bets): boolean {
        const placed = this.engine.placeBets(this.state, SOLO_SEAT, bets, this.cents, this.tableRules);
        if (placed.ok) {
            this.moveTo(placed.state, placed.balanceCents);
        }
        return placed.ok;
    }

    /**
     * Puts these bets on the table in place of the ones there, plays the round, settles and saves, all before it
     * returns. False if the bets cannot be taken.
     */
    protected play(bets: Bets): boolean {
        const placed = this.engine.placeBets(this.state, SOLO_SEAT, bets, this.cents, this.tableRules);
        if (!placed.ok) {
            return false;
        }
        const { state, payoutsCents } = this.engine.playRound(placed.state, this.tableRules, this.randomInt);
        this.moveTo(state, placed.balanceCents + (payoutsCents[SOLO_SEAT] ?? 0));
        return true;
    }

    /**
     * Saves the table and the wallet, which are two writes. The page can close between them, so the one that is good
     * for the player goes first. They are then never left with less than before the round and less than after it.
     */
    private moveTo(state: State, cents: number): void {
        const isPaidOut = cents >= this.cents;
        this.state = state;
        this.cents = Math.min(cents, Number.MAX_SAFE_INTEGER);
        if (isPaidOut) {
            this.wallet.saveCents(this.cents);
            this.saveTable();
        } else {
            this.saveTable();
            this.wallet.saveCents(this.cents);
        }
    }

    /** Standard rules are left out, so that a table without any keeps the save it has always had. */
    private saveTable(): void {
        const { engine, state, tableRules } = this;
        const isStandard = areSameRules(engine.ruleList, tableRules, standardRules(engine.ruleList));
        this.wallet.saveRound(engine.id, isStandard ? state : { ...state, rules: tableRules });
    }
}
