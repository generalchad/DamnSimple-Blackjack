import { isRecord } from "../utils/isRecord";
import { chipsToCents } from "./Money";
import type { RandomInt } from "./RandomInt";
import type { RuleList, RuleSet } from "./RuleOptions";

/** Whole chips on each bet, by the bet's id. One that is missing holds nothing. */
export type ChipBets = Readonly<Partial<Record<string, number>>>;

/** What a seat's bet came to in one round. */
export interface BetResult {
    readonly stakeCents: number;
    /** What comes back: the stake and its winnings, or 0 when the bet loses. */
    readonly payoutCents: number;
}

/**
 * A table where every seat bets on the same cards or dice. Players' balances are not part of it, because every game
 * shares one wallet.
 */
export interface SharedBetState<Bets extends ChipBets = ChipBets> {
    /** Bets that are paid for and not decided yet, by seat. A seat without any is missing. */
    readonly bets: Readonly<Record<string, Bets>>;
    readonly lastRound: object | null;
}

export type BetError =
    | "INVALID_BET"
    | "BELOW_MINIMUM"
    | "INSUFFICIENT_FUNDS"
    /** The bet cannot be made, changed or taken down at this moment. */
    | "BET_CLOSED"
    /** The bet is larger than another bet allows it to be. */
    | "OVER_LIMIT";

export type BetStep<State> =
    | { readonly ok: true; readonly state: State; readonly balanceCents: number }
    | { readonly ok: false; readonly error: BetError };

/** Cents for each seat. One that is missing gets nothing. */
export type SeatCents = Readonly<Record<string, number>>;

export interface RoundStep<State> {
    readonly state: State;
    /** What to add to each seat's balance. */
    readonly payoutsCents: SeatCents;
}

export interface ReadStep<State> {
    readonly state: State;
    /** Stakes to give back, because the saved table that held them could not be right. */
    readonly returnedCents: SeatCents;
}

/**
 * The rules of a game with shared bets, without time, balances or saving, so that the page and the server run the same
 * ones. Whoever calls it passes the table's rules each time, and changes them only while no bet is undecided.
 */
export interface SharedBetEngine<
    Bets extends ChipBets,
    State extends SharedBetState<Bets>,
    Rules extends RuleSet<Rules>,
> {
    readonly id: string;
    readonly ruleList: RuleList<Rules>;
    /** The smallest bet, in chips. */
    readonly smallestBet: number;
    /** Reads a saved table. Old or edited saves must never stop the game, so anything else gives a new table. */
    readState(saved: unknown, rules: Rules, randomInt: RandomInt): ReadStep<State>;
    /** Puts a seat's bets on the table in place of the ones it had there, and moves the difference in stakes. */
    placeBets(state: State, seatId: string, bets: Bets, balanceCents: number, rules: Rules): BetStep<State>;
    /** The bets that a seat cannot take down now. They play on when the player leaves. */
    betsToPlayOut(state: State, seatId: string): Bets;
    /** Draws the cards or dice and settles every seat, all in one step. */
    playRound(state: State, rules: Rules, randomInt: RandomInt): RoundStep<State>;
}

/** Nobody can reach this by play. It keeps every payout small enough to count exactly, even from an edited save. */
const LARGEST_BET = 1_000_000_000;

/** Whether a value can be the chips on one bet, or none. */
export function isBetSize(value: unknown): value is number {
    return Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= LARGEST_BET;
}

export function totalChips(bets: ChipBets): number {
    return Object.values(bets).reduce<number>((sum, chips = 0) => sum + chips, 0);
}

/** Changes the chips on one bet. A bet without any is left out. */
export function withChips<Bets extends ChipBets>(bets: Bets, id: keyof Bets & string, chips: number): Bets {
    const others = Object.entries(bets).filter(([other]) => other !== id);
    return Object.fromEntries(chips === 0 ? others : [...others, [id, chips]]) as Bets;
}

/** What a seat has on the table. */
export function stakeCents({ bets }: SharedBetState, seatId: string): number {
    return chipsToCents(totalChips(bets[seatId] ?? {}));
}

export function hasUndecidedBets({ bets }: SharedBetState): boolean {
    return Object.values(bets).some((seatBets) => totalChips(seatBets) > 0);
}

export function totalPayoutCents(results: Readonly<Partial<Record<string, BetResult>>>): number {
    return Object.values(results).reduce((sum, result) => sum + (result?.payoutCents ?? 0), 0);
}

/**
 * Takes the stakes for a seat's bets, in place of any the seat had on the table. No chips at all takes the seat out.
 * The game says whether these bets can be made now.
 */
export function takeStakes<Bets extends ChipBets, State extends SharedBetState<Bets>>(
    state: State,
    seatId: string,
    bets: Bets,
    balanceCents: number,
    { isBetId, smallestBet }: { readonly isBetId: (id: string) => boolean; readonly smallestBet: number },
): BetStep<State> {
    const entries = Object.entries(bets);
    if (entries.some(([id, chips]) => !isBetId(id) || !isBetSize(chips))) {
        return { ok: false, error: "INVALID_BET" };
    }
    const staked = entries.filter(([, chips = 0]) => chips > 0);
    if (staked.some(([, chips = 0]) => chips < smallestBet)) {
        return { ok: false, error: "BELOW_MINIMUM" };
    }
    const available = balanceCents + stakeCents(state, seatId);
    const staking = chipsToCents(totalChips(bets));
    if (staking > available) {
        return { ok: false, error: "INSUFFICIENT_FUNDS" };
    }
    return {
        ok: true,
        state: { ...state, bets: withSeatBets(state.bets, seatId, Object.fromEntries(staked) as Bets) },
        balanceCents: available - staking,
    };
}

/** Changes one seat's bets. A seat without bets is left out. */
export function areSameBets(one: ChipBets, other: ChipBets): boolean {
    return [...Object.keys(one), ...Object.keys(other)].every((id) => (one[id] ?? 0) === (other[id] ?? 0));
}

export function withSeatBets<Bets extends ChipBets>(
    bets: Readonly<Record<string, Bets>>,
    seatId: string,
    seatBets: Bets,
): Readonly<Record<string, Bets>> {
    const others = Object.entries(bets).filter(([id]) => id !== seatId);
    return Object.fromEntries(totalChips(seatBets) === 0 ? others : [...others, [seatId, seatBets]]);
}

/** Every stake that can still be read from the bets of a saved table, by seat. */
export function readableStakes(savedBets: unknown, isBetId: (id: string) => boolean): SeatCents {
    if (!isRecord(savedBets)) {
        return {};
    }
    return Object.fromEntries(
        Object.entries(savedBets)
            .filter((entry): entry is [string, Record<string, unknown>] => isRecord(entry[1]))
            .map(([seatId, bets]) => {
                const chips = Object.entries(bets).filter(([id, value]) => isBetId(id) && isBetSize(value));
                return [seatId, chipsToCents(totalChips(Object.fromEntries(chips) as ChipBets))];
            }),
    );
}
