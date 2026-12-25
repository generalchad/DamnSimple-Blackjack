import { BaccaratBet, BaccaratBets, SMALLEST_BET, totalChips } from "./rules/BaccaratBets";

function withBet(bets: BaccaratBets, spot: BaccaratBet, chips: number): BaccaratBets {
    const others = Object.entries(bets).filter(([id]) => id !== spot);
    return Object.fromEntries(chips === 0 ? others : [...others, [spot, chips]]);
}

/**
 * Puts a chip on a spot, or as much of it as the player still has. Null if there is nothing left to bet, or too
 * little for the spot's smallest bet.
 * @param funds All the player can bet, in chips.
 */
export function addChip(bets: BaccaratBets, spot: BaccaratBet, chip: number, funds: number): BaccaratBets | null {
    const added = Math.min(chip, funds - totalChips(bets));
    const next = (bets[spot] ?? 0) + added;
    return added > 0 && next >= SMALLEST_BET ? withBet(bets, spot, next) : null;
}

/** Takes a chip back off a spot. A rest that is too small to bet comes back with it. */
export function removeChip(bets: BaccaratBets, spot: BaccaratBet, chip: number): BaccaratBets {
    const rest = (bets[spot] ?? 0) - chip;
    return withBet(bets, spot, rest >= SMALLEST_BET ? rest : 0);
}

export function canBet(bets: BaccaratBets, funds: number): boolean {
    const total = totalChips(bets);
    return total > 0 && total <= funds;
}
