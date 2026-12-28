import { chipsToCents, Odds, winningsAtOdds } from "../../../core/Money";
import { RuleList, standardRules } from "../../../core/RuleOptions";
import type { BetResult } from "../../../core/SharedBets";
import { readCard } from "./CardCodes";
import { Coup, totalOf, winnerOf } from "./Coup";

export { totalChips, totalPayoutCents } from "../../../core/SharedBets";
export type { BetResult };

/** What the house takes from Banker, which wins more often than Player. */
export interface BaccaratRules {
    /**
     * "commission" keeps 5% of every Banker win. "half-on-six" keeps nothing, but a Banker win with a total of 6 pays
     * only half.
     */
    readonly bankerPays: "commission" | "half-on-six";
}

export const BACCARAT_RULES: RuleList<BaccaratRules> = {
    options: {
        bankerPays: {
            name: "Banker pays",
            description: "Banker wins a little more often than Player, so it pays a little less.",
            standard: "commission",
            choices: [
                { value: "commission", name: "1 to 1, less 5%" },
                { value: "half-on-six", name: "1 to 1, but half on a winning 6" },
            ],
        },
    },
    versions: [],
};

export const DEFAULT_BACCARAT_RULES: BaccaratRules = standardRules(BACCARAT_RULES);

export const BACCARAT_BETS = ["playerPair", "tie", "bankerPair", "player", "banker"] as const;
export type BaccaratBet = (typeof BACCARAT_BETS)[number];

/** Whole chips on each bet. One that is missing holds nothing. */
export type BaccaratBets = Readonly<Partial<Record<BaccaratBet, number>>>;

/** The smallest bet, in chips. Every bet takes the same. */
export const SMALLEST_BET = 5;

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
