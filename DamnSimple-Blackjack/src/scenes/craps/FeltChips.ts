import { centsToChips } from "../../core/Money";
import { oddsOn } from "../../games/craps/BetSlip";
import type { CrapsRoll } from "../../games/craps/CrapsRoll";
import type { CrapsBetResult, CrapsBets } from "../../games/craps/rules/CrapsBets";
import type { ZoneChips } from "../components/FeltZoneLayout";
import { CRAPS_ZONES } from "./CrapsLayout";

type Results = CrapsRoll["results"];

/**
 * The chips on every spot that has any.
 * @param results What the last roll paid, for as long as the felt shows it. Lost chips are gone from the felt.
 * @param others The bets of everyone else at the table.
 */
export function chipsOnFelt(
    bets: CrapsBets,
    results: Results,
    others: readonly CrapsBets[],
): Readonly<Record<string, ZoneChips>> {
    const chips = CRAPS_ZONES.map(({ id }): [string, Required<ZoneChips>] => {
        const odds = oddsOn(id);
        const [own, behind] = [results[id], odds === null ? undefined : results[odds]];
        const total = (seatBets: CrapsBets): number =>
            (seatBets[id] ?? 0) + (odds === null ? 0 : (seatBets[odds] ?? 0));
        return [
            id,
            {
                stake: (bets[id] ?? 0) + returnedChips(own),
                backing: odds === null ? 0 : (bets[odds] ?? 0) + returnedChips(behind),
                winnings: wonChips(own) + wonChips(behind),
                others: others.reduce((sum, seatBets) => sum + total(seatBets), 0),
            },
        ];
    });
    return Object.fromEntries(chips.filter(([, spot]) => Object.values(spot).some((amount) => amount > 0)));
}

/** The stake that a bet which is over gives back. */
function returnedChips(result: CrapsBetResult | undefined): number {
    return result === undefined || result.payoutCents === 0 ? 0 : centsToChips(result.stakeCents - result.keptCents);
}

function wonChips(result: CrapsBetResult | undefined): number {
    return result === undefined || result.payoutCents === 0
        ? 0
        : centsToChips(result.payoutCents + result.keptCents - result.stakeCents);
}
