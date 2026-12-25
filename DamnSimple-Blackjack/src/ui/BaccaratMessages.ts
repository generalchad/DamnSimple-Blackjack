import { OUT_OF_CHIPS_ADVICE } from "../Constants";
import { centsToChips, formatChips } from "../core/Money";
import { BaccaratBet, BaccaratBets, PAIR_ODDS, TIE_ODDS, totalChips } from "../games/baccarat/rules/BaccaratBets";
import type { Winner } from "../games/baccarat/rules/Coup";
import type { TableMessage } from "./StatusStrip";

/** How a coup went for the player. */
export interface CoupOutcome {
    readonly winner: Winner;
    readonly playerTotal: number;
    readonly bankerTotal: number;
    /** What the player is better or worse off by, over all their bets. */
    readonly netCents: number;
}

export type BaccaratPhase = "betting" | "dealing" | "result";

/** A Baccarat table as its player sees it at one moment. */
export interface BaccaratView {
    readonly phase: BaccaratPhase;
    /** Without the winnings of a coup that is still being dealt. */
    readonly shownCents: number;
    /** The bets on the felt, or the ones that will come back for the next coup. */
    readonly bets: BaccaratBets;
    /** The value of the chip that a tap puts down. */
    readonly chip: number;
    readonly spot: BaccaratBet;
    /** Set once the cards can all be read. */
    readonly outcome: CoupOutcome | null;
    /** Whether the spot can take any more. */
    readonly canAdd: boolean;
    readonly canDeal: boolean;
    readonly isOutOfFunds: boolean;
}

/** Each bet's name, and what it pays. */
const BET_NAMES: Readonly<Record<BaccaratBet, { name: string; pays: string }>> = {
    player: { name: "Player", pays: "Pays 1 to 1." },
    banker: { name: "Banker", pays: "Pays 1 to 1, less 5%." },
    tie: { name: "Tie", pays: `Pays ${TIE_ODDS.pays} to 1.` },
    playerPair: { name: "Player Pair", pays: `Pays ${PAIR_ODDS.pays} to 1.` },
    bankerPair: { name: "Banker Pair", pays: `Pays ${PAIR_ODDS.pays} to 1.` },
};

function describeOutcome({ winner, playerTotal, bankerTotal, netCents }: CoupOutcome, sign: string): string {
    const score =
        winner === "tie"
            ? `Tie, ${playerTotal} all.`
            : winner === "player"
              ? `Player wins, ${playerTotal} to ${bankerTotal}.`
              : `Banker wins, ${bankerTotal} to ${playerTotal}.`;
    const amount = formatChips(centsToChips(Math.abs(netCents)), sign);
    if (netCents === 0) {
        return `${score} You break even.`;
    }
    return netCents > 0 ? `${score} You win ${amount}!` : `${score} You lose ${amount}.`;
}

/** What the sign in the middle of the felt says. */
export function baccaratMessage(view: BaccaratView, currencySign: string): TableMessage {
    const { phase, outcome, bets, isOutOfFunds } = view;
    if (phase === "dealing") {
        return { text: "No more bets", tone: "neutral" };
    }
    if (phase === "result" && outcome !== null) {
        return { text: describeOutcome(outcome, currencySign), tone: outcome.netCents > 0 ? "win" : "neutral" };
    }
    if (isOutOfFunds) {
        return { text: OUT_OF_CHIPS_ADVICE, tone: "neutral" };
    }
    return { text: totalChips(bets) === 0 ? "Place your bets" : "Press Deal when you are ready", tone: "neutral" };
}

/** What a screen reader says after a change, or null when there is nothing to say. */
export function describeBaccarat(
    view: BaccaratView,
    previous: BaccaratView | null,
    currencySign: string,
): string | null {
    const money = (chips: number): string => formatChips(chips, currencySign);
    const funds = `Funds ${money(centsToChips(view.shownCents))}.`;
    const { name, pays } = BET_NAMES[view.spot];
    const onSpot = view.bets[view.spot] ?? 0;
    const result = view.outcome && describeOutcome(view.outcome, currencySign);
    const help = view.isOutOfFunds
        ? OUT_OF_CHIPS_ADVICE
        : "Choose a chip with 1 to 4 and a spot with the arrow keys. Space bets, and Enter deals.";
    if (previous === null) {
        return ["Baccarat.", result, funds, help].filter((part) => part !== null).join(" ");
    }
    if (view.phase === "dealing") {
        return null;
    }
    if (view.phase !== previous.phase) {
        if (result !== null) {
            return view.isOutOfFunds ? `${result} ${funds} ${OUT_OF_CHIPS_ADVICE}` : `${result} ${funds}`;
        }
        if (view.isOutOfFunds) {
            return OUT_OF_CHIPS_ADVICE;
        }
        return `${baccaratMessage(view, currencySign).text}. ${funds}`;
    }
    if (view.spot !== previous.spot) {
        return `${name}. ${pays} ${onSpot === 0 ? "No bet." : `Bet ${money(onSpot)}.`}`;
    }
    if (view.bets !== previous.bets) {
        return `${name} ${money(onSpot)}. Total ${money(totalChips(view.bets))}.`;
    }
    if (view.chip !== previous.chip) {
        return `${money(view.chip)} chip.`;
    }
    return view.shownCents === previous.shownCents ? null : funds;
}
