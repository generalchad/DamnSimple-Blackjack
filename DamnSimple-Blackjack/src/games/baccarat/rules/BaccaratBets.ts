import { chipsToCents, Odds, winningsAtOdds } from "../../../core/Money";
import { readCard } from "./CardCodes";
import { Coup, totalOf, winnerOf } from "./Coup";

/** What the house takes from Banker, which wins more often than Player. */
export interface BaccaratRules {
    /**
     * "commission" keeps 5% of every Banker win. "half-on-six" keeps nothing, but a Banker win with a total of 6 pays
     * only half.
     */
    readonly bankerPays: "commission" | "half-on-six";
}

export const DEFAULT_BACCARAT_RULES: BaccaratRules = { bankerPays: "commission" };

export const BACCARAT_BETS = ["playerPair", "tie", "bankerPair", "player", "banker"] as const;
export type BaccaratBet = (typeof BACCARAT_BETS)[number];

/** Whole chips on each bet. One that is missing holds nothing. */
export type BaccaratBets = Readonly<Partial<Record<BaccaratBet, number>>>;

/** The smallest bet, in chips. Every bet takes the same. */
export const SMALLEST_BET = 5;
/** Nobody can reach this by play. It keeps every payout small enough to count exactly, even from an edited save. */
const LARGEST_BET = 1_000_000_000;

const EVENS: Odds = { pays: 1, per: 1 };
const LESS_COMMISSION: Odds = { pays: 19, per: 20 };
const HALF: Odds = { pays: 1, per: 2 };
export const TIE_ODDS: Odds = { pays: 8, per: 1 };
export const PAIR_ODDS: Odds = { pays: 11, per: 1 };

const PUSH: Odds = { pays: 0, per: 1 };

/** The odds a coup pays on a bet, or null when it loses. A bet that comes back pays nothing on top. */
export function oddsFor(bet: BaccaratBet, coup: Coup, rules: BaccaratRules): Odds | null {
    const winner = winnerOf(coup);
    switch (bet) {
        case "tie":
            return winner === "tie" ? TIE_ODDS : null;
        case "playerPair":
            return isPair(coup.player) ? PAIR_ODDS : null;
        case "bankerPair":
            return isPair(coup.banker) ? PAIR_ODDS : null;
        case "player":
            return winner === "tie" ? PUSH : winner === "player" ? EVENS : null;
        case "banker":
            return winner === "tie" ? PUSH : winner === "banker" ? bankerOdds(coup, rules) : null;
    }
}

function bankerOdds({ banker }: Coup, { bankerPays }: BaccaratRules): Odds {
    if (bankerPays === "commission") {
        return LESS_COMMISSION;
    }
    return totalOf(banker) === 6 ? HALF : EVENS;
}

/** Whether a hand's first two cards have the same rank. Two different picture cards are not a pair. */
function isPair([first, second]: Coup["player"]): boolean {
    return readCard(first).rank === readCard(second).rank;
}

export function isBetId(id: string): id is BaccaratBet {
    return (BACCARAT_BETS as readonly string[]).includes(id);
}

/** Whether a value can be the chips on one bet, or none. */
export function isBetSize(value: unknown): value is number {
    return Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= LARGEST_BET;
}

export function totalChips(bets: BaccaratBets): number {
    return Object.values(bets).reduce((sum, chips) => sum + chips, 0);
}

export interface BetResult {
    readonly stakeCents: number;
    /** What comes back: the stake and its winnings, or 0 when the bet loses. */
    readonly payoutCents: number;
}

/** Settles each bet that holds chips. */
export function settleBets(
    bets: BaccaratBets,
    coup: Coup,
    rules: BaccaratRules,
): Partial<Record<BaccaratBet, BetResult>> {
    return Object.fromEntries(
        BACCARAT_BETS.filter((bet) => (bets[bet] ?? 0) > 0).map((bet) => {
            const stakeCents = chipsToCents(bets[bet] ?? 0);
            const odds = oddsFor(bet, coup, rules);
            const payoutCents = odds === null ? 0 : stakeCents + winningsAtOdds(stakeCents, odds);
            return [bet, { stakeCents, payoutCents }];
        }),
    );
}

export function totalPayoutCents(results: Partial<Record<BaccaratBet, BetResult>>): number {
    return Object.values(results).reduce((sum, { payoutCents }) => sum + payoutCents, 0);
}
