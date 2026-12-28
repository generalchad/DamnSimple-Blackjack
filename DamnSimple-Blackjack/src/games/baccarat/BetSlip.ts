import { withChips } from "../../core/SharedBets";
import { BaccaratBet, BaccaratBets, SMALLEST_BET, totalChips } from "./rules/BaccaratBets";

/**
 * Puts a chip on a spot, or as much of it as the player still has. Null if there is nothing left to bet, or too
 * little for the spot's smallest bet.
 * @param funds All the player can bet, in chips.
 */
export function addChip(bets: BaccaratBets, spot: BaccaratBet, chip: number, funds: number): BaccaratBets | null {
    const added = Math.min(chip, funds - totalChips(bets));
    const next = (bets[spot] ?? 0) + added;
    return added > 0 && next >= SMALLEST_BET ? withChips(bets, spot, next) : null;
}

/** Takes a chip back off a spot. A rest that is too small to bet comes back with it. */
export function removeChip(bets: BaccaratBets, spot: BaccaratBet, chip: number): BaccaratBets {
    const rest = (bets[spot] ?? 0) - chip;
    return withChips(bets, spot, rest >= SMALLEST_BET ? rest : 0);
}

export function canBet(bets: BaccaratBets, funds: number): boolean {
    const total = totalChips(bets);
    return total > 0 && total <= funds;
}
