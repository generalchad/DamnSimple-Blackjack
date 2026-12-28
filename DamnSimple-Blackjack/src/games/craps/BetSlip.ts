import { totalChips, withChips } from "../../core/SharedBets";
import {
    CrapsBet,
    CrapsBets,
    isBetOpen,
    mostChipsOn,
    Point,
    POINT_NUMBERS,
    PointNumber,
    SMALLEST_BET,
} from "./rules/CrapsBets";
import type { CrapsRules } from "./rules/CrapsRules";

/** The bets that have a spot on the felt. Odds lie beside the bet they back, on its spot. */
export type CrapsSpot =
    | "pass"
    | "dontPass"
    | "come"
    | "dontCome"
    | "field"
    | "anyCraps"
    | "anySeven"
    | `${"come" | "dontCome" | "place"}-${PointNumber}`;

const ODDS_ON: Readonly<Partial<Record<CrapsSpot, CrapsBet>>> = {
    pass: "passOdds",
    dontPass: "dontPassOdds",
    ...Object.fromEntries(
        POINT_NUMBERS.flatMap((number) => [
            [`come-${number}`, `comeOdds-${number}`],
            [`dontCome-${number}`, `dontComeOdds-${number}`],
        ]),
    ),
};

/** Why a spot takes no chip, or gives none back. */
export type BetRefusal =
    /** The bet cannot be made at this moment of the round. */
    | "closed"
    /** The dice have to decide the bet before its chips can move. */
    | "committed"
    | "oddsLimit"
    | "funds";

export type SlipStep = { readonly bets: CrapsBets } | { readonly refusal: BetRefusal };

/** The bet that holds the Odds of a spot, or null for a spot that never has any. */
export function oddsOn(spot: CrapsSpot): CrapsBet | null {
    return ODDS_ON[spot] ?? null;
}

/** The bet that a chip on this spot goes to: the spot's own, or its Odds once the bet has a number. */
export function betOn(spot: CrapsSpot, bets: CrapsBets, point: Point): CrapsBet {
    const odds = oddsOn(spot);
    return odds !== null && (bets[spot] ?? 0) > 0 && !isBetOpen(spot, point) ? odds : spot;
}

/**
 * Puts a chip on a spot, or as much of it as the player still has and the limit on Odds allows.
 * @param funds All the player can have on the table, in chips.
 */
export function addChip(
    bets: CrapsBets,
    spot: CrapsSpot,
    chip: number,
    { point, rules, funds }: { readonly point: Point; readonly rules: CrapsRules; readonly funds: number },
): SlipStep {
    const bet = betOn(spot, bets, point);
    if (!isBetOpen(bet, point)) {
        return { refusal: "closed" };
    }
    const now = bets[bet] ?? 0;
    const roomForOdds = (mostChipsOn(bet, bets, point, rules) ?? Infinity) - now;
    if (roomForOdds <= 0) {
        return { refusal: "oddsLimit" };
    }
    const added = Math.min(chip, roomForOdds, funds - totalChips(bets));
    return added > 0 && now + added >= SMALLEST_BET
        ? { bets: withChips(bets, bet, now + added) }
        : { refusal: "funds" };
}

/** Takes a chip back off a spot, its Odds first. A rest that is too small to bet comes back with it. */
export function removeChip(bets: CrapsBets, spot: CrapsSpot, chip: number, point: Point): SlipStep {
    const bet = betOn(spot, bets, point);
    const now = bets[bet] ?? 0;
    if (now === 0) {
        return bet === spot ? { bets } : { refusal: "committed" };
    }
    const rest = now - chip;
    return { bets: withChips(bets, bet, rest >= SMALLEST_BET ? rest : 0) };
}
