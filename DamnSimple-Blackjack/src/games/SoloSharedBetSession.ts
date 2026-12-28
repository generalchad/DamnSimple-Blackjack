import { DEFAULT_FUNDS } from "../Constants";
import type { Toss } from "../core/dice/Toss";
import { chipsToCents } from "../core/Money";
import { RandomInt } from "../core/RandomInt";
import { areSameRules, readRules, RuleSet, standardRules } from "../core/RuleOptions";
import { ChipBets, hasUndecidedBets, SharedBetEngine, SharedBetState } from "../core/SharedBets";
import { CasinoWalletStorage } from "../core/storage/CasinoWalletStorage";
import { SharedBetSession } from "./SharedBetSession";

const STARTING_CENTS = chipsToCents(DEFAULT_FUNDS);
export const SOLO_SEAT = "solo";

/** A game with shared bets played in the page: a table with one seat, and the wallet that every solo game shares. */
export class SoloSharedBetSession<
    Bets extends ChipBets,
    State extends SharedBetState<Bets>,
    Rules extends RuleSet<Rules>,
> extends SharedBetSession<Bets, State, Rules> {
    public readonly seatId = SOLO_SEAT;
    public readonly online = null;
    public readonly canBet = true;
    public readonly canChangeRules = true;
    private table: State;
    private tableRules: Rules;
    private cents: number;

    constructor(
        engine: SharedBetEngine<Bets, State, Rules>,
        private readonly wallet: CasinoWalletStorage,
        private readonly randomInt: RandomInt,
    ) {
        super(engine);
        const saved = wallet.loadRound(engine.id);
        this.tableRules = readRules(engine.ruleList, wallet.loadRules(engine.id));
        this.cents = wallet.loadCents(STARTING_CENTS);
        const { state, returnedCents } = engine.readState(saved, this.tableRules, randomInt);
        this.table = state;
        const returned = returnedCents[SOLO_SEAT] ?? 0;
        if (returned > 0) {
            this.moveTo(state, this.cents + returned);
        }
    }

    public get rules(): Rules {
        return this.tableRules;
    }

    public get state(): State {
        return this.table;
    }

    public get balanceCents(): number {
        return this.cents;
    }

    public get canThrow(): boolean {
        return this.hasBets;
    }

    public changeRules(rules: Rules): boolean {
        if (hasUndecidedBets(this.table)) {
            return false;
        }
        if (!areSameRules(this.engine.ruleList, rules, this.tableRules)) {
            this.tableRules = rules;
            this.table = { ...this.table, lastRound: null };
            this.saveTable();
        }
        return true;
    }

    public override resetSoloFunds(): void {
        this.cents = STARTING_CENTS;
        this.wallet.saveCents(this.cents);
    }

    /** Puts these bets on the table in place of the ones there, and saves them. False if they cannot be taken. */
    public placeBets(bets: Bets): boolean {
        const placed = this.engine.placeBets(this.table, SOLO_SEAT, bets, this.cents, this.tableRules);
        if (placed.ok) {
            this.moveTo(placed.state, placed.balanceCents);
        }
        return placed.ok;
    }

    public pressReady(): void {
        if (this.play(this.undecidedBets)) {
            this.listener.onRound(null, null);
        }
    }

    /** The round is played and saved before the dice fly, and the toss has no say in it. */
    public throwDice(toss: Toss): boolean {
        const isPlayed = this.canThrow && this.play(this.undecidedBets);
        if (isPlayed) {
            this.listener.onRound(toss, null);
        }
        return isPlayed;
    }

    /**
     * Puts these bets on the table in place of the ones there, plays the round, settles and saves, all before it
     * returns. False if the bets cannot be taken.
     */
    protected play(bets: Bets): boolean {
        const placed = this.engine.placeBets(this.table, SOLO_SEAT, bets, this.cents, this.tableRules);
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
        this.table = state;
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
        const { engine, table, tableRules } = this;
        const isStandard = areSameRules(engine.ruleList, tableRules, standardRules(engine.ruleList));
        this.wallet.saveRound(engine.id, isStandard ? table : { ...table, rules: tableRules });
    }
}
