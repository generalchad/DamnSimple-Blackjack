import { chipsToCents } from "../../../core/Money";
import { RandomInt } from "../../../core/RandomInt";
import {
    BaccaratBets,
    BaccaratRules,
    isBetId,
    isBetSize,
    settleBets,
    SMALLEST_BET,
    totalChips,
    totalPayoutCents,
} from "./BaccaratBets";
import { CardCode, PACK } from "./CardCodes";
import { Coup, dealCoup, MOST_CARDS, Winner, winnerOf } from "./Coup";

const PACKS_IN_SHOE = 8;
/** Cards left behind the cut card. The shoe is replaced before a coup that would start with fewer. */
const CUT_CARDS = 14;

/** A coup that has been dealt and settled, with what every seat had on it. */
export interface BaccaratRound {
    readonly coup: Coup;
    readonly bets: Readonly<Record<string, BaccaratBets>>;
}

/** One table between coups. Players' balances are not part of it, because every game shares one wallet. */
export interface BaccaratState {
    /** The cards still to come, next one first. */
    readonly shoe: readonly CardCode[];
    /** Who won each coup from this shoe, oldest first. */
    readonly winners: readonly Winner[];
    /** Bets that are paid for and wait for the next coup, by seat. */
    readonly bets: Readonly<Record<string, BaccaratBets>>;
    readonly lastRound: BaccaratRound | null;
}

export type BaccaratError = "INVALID_BET" | "BELOW_MINIMUM" | "INSUFFICIENT_FUNDS";

export type BetStep =
    | { readonly ok: true; readonly state: BaccaratState; readonly balanceCents: number }
    | { readonly ok: false; readonly error: BaccaratError };

export interface DealStep {
    readonly state: BaccaratState;
    /** What to add to each seat's balance. */
    readonly payoutsCents: Readonly<Record<string, number>>;
}

export function newShoe(randomInt: RandomInt): CardCode[] {
    const cards = Array.from({ length: PACKS_IN_SHOE }, () => PACK).flat();
    for (let last = cards.length - 1; last > 0; last--) {
        const other = randomInt(last + 1);
        [cards[last], cards[other]] = [cards[other], cards[last]];
    }
    return cards;
}

export function newBaccaratState(randomInt: RandomInt): BaccaratState {
    return { shoe: newShoe(randomInt), winners: [], bets: {}, lastRound: null };
}

/**
 * Puts a seat's bets on the table and takes their stakes, in place of any the seat had there. No chips at all takes
 * the seat out of the next coup.
 */
export function placeBets(state: BaccaratState, seatId: string, bets: BaccaratBets, balanceCents: number): BetStep {
    const entries = Object.entries(bets);
    if (entries.some(([id, chips]) => !isBetId(id) || !isBetSize(chips))) {
        return { ok: false, error: "INVALID_BET" };
    }
    const staked = entries.filter(([, chips]) => chips > 0);
    if (staked.some(([, chips]) => chips < SMALLEST_BET)) {
        return { ok: false, error: "BELOW_MINIMUM" };
    }
    const { [seatId]: before = {}, ...others } = state.bets;
    const available = balanceCents + chipsToCents(totalChips(before));
    const stakeCents = chipsToCents(totalChips(bets));
    if (stakeCents > available) {
        return { ok: false, error: "INSUFFICIENT_FUNDS" };
    }
    return {
        ok: true,
        state: {
            ...state,
            bets: staked.length === 0 ? others : { ...others, [seatId]: Object.fromEntries(staked) },
        },
        balanceCents: available - stakeCents,
    };
}

/** Deals the next coup and settles every seat's bets on it, all in one step. */
export function dealRound(state: BaccaratState, rules: BaccaratRules, randomInt: RandomInt): DealStep {
    const isSpent = state.shoe.length < CUT_CARDS + MOST_CARDS;
    const shoe = isSpent ? newShoe(randomInt) : state.shoe;
    let dealt = 0;
    const coup = dealCoup(() => shoe[dealt++]);
    const round: BaccaratRound = { coup, bets: state.bets };
    return {
        state: {
            shoe: shoe.slice(dealt),
            winners: [...(isSpent ? [] : state.winners), winnerOf(coup)],
            bets: {},
            lastRound: round,
        },
        payoutsCents: Object.fromEntries(
            Object.keys(round.bets).map((seatId) => [seatId, totalPayoutCents(settleSeat(round, seatId, rules))]),
        ),
    };
}

/** What a seat's bets came to. A round's cards and bets say it all, so nothing else is saved. */
export function settleSeat(
    { coup, bets }: BaccaratRound,
    seatId: string,
    rules: BaccaratRules,
): ReturnType<typeof settleBets> {
    return settleBets(bets[seatId] ?? {}, coup, rules);
}
