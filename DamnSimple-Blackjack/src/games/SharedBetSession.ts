import type { Toss } from "../core/dice/Toss";
import { maxWholeChipBet } from "../core/Money";
import type { RuleSet } from "../core/RuleOptions";
import { ChipBets, SharedBetEngine, SharedBetState, stakeCents, totalChips } from "../core/SharedBets";
import type { OnlineConnectionStatus } from "../game/TableSession";
import type { SharedBetPhase, SharedBetSeatView, Thrower } from "../multiplayer/SharedBetProtocol";

/** What a table on the server has besides the game: other players, a clock and a connection. */
export interface OnlineTableView {
    readonly connection: OnlineConnectionStatus;
    readonly phase: SharedBetPhase;
    /** Every seat that somebody has, the player's own among them. */
    readonly seats: readonly SharedBetSeatView[];
    readonly thrower: Thrower | null;
    /** How long the table waits before it goes on by itself, or null when it does not. */
    readonly msLeft: number | null;
    /** Whether the Chip Runner would bring the player chips now. */
    readonly canCallRunner: boolean;
}

/** Hears what happens at a table, whether the player did it or not. */
export interface SharedBetListener {
    /** Bets, seats, the clock or the connection changed. */
    onChange(): void;
    /**
     * A round was played. The session already has the table as it is after it, open for new bets.
     * @param toss How the dice were thrown, or null when no player threw them.
     * @param thrower Who had the dice at an online table, or null when nobody did.
     */
    onRound(toss: Toss | null, thrower: SharedBetSeatView | null): void;
    /** The table is here for the first time, or again after a break in which rounds may have been missed. */
    onRestore(): void;
    /**
     * The table did not take what the player last asked for. Bets are back to what the table has, and dice that were
     * thrown have to go back too.
     * @param message Why, in words for the player, or null when that is plain to see.
     */
    onRefuse(message: string | null): void;
}

const DEAF: SharedBetListener = {
    onChange: () => undefined,
    onRound: () => undefined,
    onRestore: () => undefined,
    onRefuse: () => undefined,
};

/**
 * One player's place at a table where everyone bets on the same cards or dice. The table is in the page or on the
 * server, and whoever draws it does not need to know which.
 */
export abstract class SharedBetSession<
    Bets extends ChipBets,
    State extends SharedBetState<Bets>,
    Rules extends RuleSet<Rules>,
> {
    protected listener: SharedBetListener = DEAF;

    constructor(protected readonly engine: SharedBetEngine<Bets, State, Rules>) {}

    /** The rules of the table. Bets on it are settled under the ones they were made under. */
    public abstract get rules(): Rules;
    /** The table, with the player's bets as they want them. */
    public abstract get state(): State;
    /** What the player's bets are filed under. */
    public abstract get seatId(): string;
    /** Everything the player has apart from the stakes on the table, with the last round's winnings already in it. */
    public abstract get balanceCents(): number;
    /** Null for a table in the page. */
    public abstract get online(): OnlineTableView | null;
    public abstract get canBet(): boolean;
    /** Whether the player can take the dice and throw them now. */
    public abstract get canThrow(): boolean;
    /** Whether the player may choose the rules of this table, once no bet is undecided. */
    public abstract get canChangeRules(): boolean;

    /** Puts these bets on the table in place of the ones there. False if they cannot be taken. */
    public abstract placeBets(bets: Bets): boolean;
    /** The player has made their bets and wants the round to go on. */
    public abstract pressReady(): void;
    /**
     * Throws the dice. The listener then hears of a round, or that the table refused. False if it is plain at once
     * that the player cannot throw.
     */
    public abstract throwDice(toss: Toss): boolean;
    /** Changes the rules, and clears the last round, which had other ones. False while a bet is undecided. */
    public abstract changeRules(rules: Rules): boolean;

    /** Puts the funds of solo games back to the starting amount. */
    public resetSoloFunds(): void {}
    /** Shows everyone else that the player has the dice in their hand. */
    public pickUpDice(): void {}
    public putDiceBack(): void {}
    /** Asks the Chip Runner for chips. Solo players reset their funds instead. */
    public callRunner(): void {}
    /** Gives up the seat. Bets that cannot be taken down play on. A table in the page keeps them all. */
    public leave(): void {}
    public dispose(): void {}

    public listen(listener: SharedBetListener): void {
        this.listener = listener;
    }

    /** The bets that no round has decided yet. */
    public get undecidedBets(): Bets {
        return this.state.bets[this.seatId] ?? ({} as Bets);
    }

    public get hasBets(): boolean {
        return totalChips(this.undecidedBets) > 0;
    }

    /** The bets that cannot be taken down now. */
    public get betsToPlayOut(): Bets {
        return this.engine.betsToPlayOut(this.state, this.seatId);
    }

    /** The most the player can have on the table, in whole chips, with what is there now. */
    public get bettingFunds(): number {
        return maxWholeChipBet(this.balanceCents + stakeCents(this.state, this.seatId));
    }

    /** Whether the player can neither make a bet nor win one that is on the table. */
    public get isOutOfFunds(): boolean {
        return this.bettingFunds < this.engine.smallestBet;
    }
}
