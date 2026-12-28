import type { Odds } from "../../../core/Money";
import { ANY_CRAPS_ODDS, ANY_SEVEN_ODDS, fairOdds, mostTimes, placeOdds, SMALLEST_BET } from "./CrapsBets";
import type { CrapsRules } from "./CrapsRules";

/** Odds as players write them, such as 6:5. A half is written as one, as on a casino's own signs. */
export function describeOdds({ pays, per }: Odds, between = ":"): string {
    return per === 10 && pays % 2 === 1 ? `${(pays - 1) / 2}½${between}5` : `${pays}${between}${per}`;
}

/** What the two numbers at the ends of the Field pay, in words. */
export function describeFieldEnds({ fieldTriple }: CrapsRules): string {
    switch (fieldTriple) {
        case "twelve":
            return "2:1 on 2 and 3:1 on 12";
        case "two":
            return "3:1 on 2 and 2:1 on 12";
        case "none":
            return "2:1 on 2 and 12";
    }
}

function describeOddsLimit(rules: CrapsRules): string {
    const [tens, nines, eights] = [mostTimes(4, rules), mostTimes(5, rules), mostTimes(6, rules)];
    return tens === eights
        ? `up to ${tens} times your bet`
        : `up to ${tens} times your bet on 4 and 10, ${nines} times on 5 and 9, and ${eights} times on 6 and 8`;
}

/** How Craps is played under these rules, a rule to a line. */
export function describeCraps(rules: CrapsRules): string[] {
    const barred = rules.barred === "twelve" ? 12 : 2;
    const winsForDont = barred === 12 ? "2 or 3" : "3 or 12";
    const place = (number: 4 | 5 | 6): string => describeOdds(placeOdds(number, rules));
    const fair = (number: 4 | 5 | 6): string => describeOdds(fairOdds(number));
    return [
        "Bet on the Pass Line to start. Then hold the dice, shake them and flick them away from you, or press Roll.",
        "On the first roll, Pass wins on 7 or 11 and loses on 2, 3 or 12. Any other number becomes the point.",
        "Now Pass wins 1:1 if the point comes again before a 7. After that, a new first roll begins.",
        `Don't Pass is a bet against the dice. It wins on a first roll of ${winsForDont}, comes back on ${barred}, and later wins if a 7 comes before the point.`,
        "Come and Don't Come work the same way, but you make them while there is a point. Your next roll is their first.",
        `Once one of these bets has a number, tap it to add Odds, ${describeOddsLimit(rules)}. They pay ${fair(4)} on 4 and 10, ${fair(5)} on 5 and 9, and ${fair(6)} on 6 and 8.`,
        "Odds against the dice pay the other way round. They may be larger, so that they can win as much.",
        `Place bets win when their number comes before a 7. They pay ${place(4)} on 4 and 10, ${place(5)} on 5 and 9, and ${place(6)} on 6 and 8, and rest on a first roll.`,
        `The Field is for one roll. It wins on 2, 3, 4, 9, 10, 11 and 12, and pays 1:1, but ${describeFieldEnds(rules)}.`,
        `Any Seven pays ${describeOdds(ANY_SEVEN_ODDS)}, and Any Craps, on 2, 3 or 12, pays ${describeOdds(ANY_CRAPS_ODDS)}. Both are for one roll.`,
        `Every bet is ${SMALLEST_BET} chips or more.`,
    ];
}
