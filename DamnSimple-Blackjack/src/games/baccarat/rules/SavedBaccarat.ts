import { RandomInt } from "../../../core/RandomInt";
import { BaccaratBets, isBetId, isBetSize } from "./BaccaratBets";
import { BaccaratRound, BaccaratState, newBaccaratState } from "./BaccaratTableEngine";
import { CardCode, PACK } from "./CardCodes";
import { Coup, dealCoup, dealOrder, Winner } from "./Coup";

const WINNERS: ReadonlySet<unknown> = new Set<Winner>(["player", "banker", "tie"]);
const CARDS: ReadonlySet<unknown> = new Set(PACK);

/**
 * Reads a saved table. Old or edited saves must never stop the game, so a table that cannot be right starts afresh.
 * Bets that wait for a coup are not kept: whoever took their stakes must settle or return them first.
 */
export function readBaccaratState(saved: unknown, randomInt: RandomInt): BaccaratState {
    if (!isRecord(saved) || !isCards(saved.shoe) || !Array.isArray(saved.winners)) {
        return newBaccaratState(randomInt);
    }
    const winners: unknown[] = saved.winners;
    return {
        shoe: saved.shoe,
        winners: winners.every((winner) => WINNERS.has(winner)) ? (winners as Winner[]) : [],
        bets: {},
        lastRound: readRound(saved.lastRound),
    };
}

function readRound(saved: unknown): BaccaratRound | null {
    if (!isRecord(saved) || !isRecord(saved.coup) || !isRecord(saved.bets)) {
        return null;
    }
    const { player, banker } = saved.coup;
    const seats = Object.entries(saved.bets);
    if (
        !isCards(player) ||
        !isCards(banker) ||
        !isCoup({ player, banker }) ||
        !seats.every(([, bets]) => isBets(bets))
    ) {
        return null;
    }
    return { coup: { player, banker }, bets: Object.fromEntries(seats) as Record<string, BaccaratBets> };
}

/** Whether the drawing rules, given the same cards, deal the same hands. */
function isCoup(coup: Coup): boolean {
    const cards = dealOrder(coup).map(({ card }) => card);
    let dealt = 0;
    if (coup.player.length < 2 || coup.banker.length < 2) {
        return false;
    }
    // The deal can ask for one card more than an edited save holds. Any card will do, as the hands then differ.
    const again = dealCoup(() => cards[dealt++] ?? PACK[0]);
    return JSON.stringify(again) === JSON.stringify({ player: coup.player, banker: coup.banker });
}

function isBets(saved: unknown): saved is BaccaratBets {
    return isRecord(saved) && Object.entries(saved).every(([id, chips]) => isBetId(id) && isBetSize(chips));
}

function isCards(saved: unknown): saved is CardCode[] {
    return Array.isArray(saved) && saved.every((card) => CARDS.has(card));
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
