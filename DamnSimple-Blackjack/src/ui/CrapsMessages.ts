import { OUT_OF_CHIPS_ADVICE } from "../Constants";
import type { DieFace } from "../core/dice/Dice";
import { sumOf } from "../core/dice/Dice";
import { centsToChips, formatChips } from "../core/Money";
import { totalChips } from "../core/SharedBets";
import { BetRefusal, betOn, CrapsSpot, oddsOn } from "../games/craps/BetSlip";
import {
    ANY_CRAPS_ODDS,
    ANY_SEVEN_ODDS,
    CrapsBet,
    CrapsBets,
    fairOdds,
    isPointNumber,
    placeOdds,
    Point,
    PointNumber,
} from "../games/craps/rules/CrapsBets";
import type { CrapsRules } from "../games/craps/rules/CrapsRules";
import { describeFieldEnds, describeOdds } from "../games/craps/rules/CrapsText";
import type { TableMessage } from "./StatusStrip";

/** How a roll went for the player. */
export interface RollOutcome {
    readonly dice: readonly [DieFace, DieFace];
    /** The point the dice were rolled against. */
    readonly point: Point;
    /** Whether the roll decided any of the player's bets. */
    readonly isDecided: boolean;
    /** What the player is better or worse off by, over the bets it decided. */
    readonly netCents: number;
}

export type CrapsPhase =
    | "betting"
    /** The dice are in the player's hand. */
    | "holding"
    | "throwing";

/** A Craps table as its player sees it at one moment. */
export interface CrapsView {
    readonly phase: CrapsPhase;
    readonly point: Point;
    readonly rules: CrapsRules;
    /** Without the winnings of a roll that is still under way. */
    readonly shownCents: number;
    readonly bets: CrapsBets;
    /** The value of the chip that a tap puts down. */
    readonly chip: number;
    readonly spot: CrapsSpot;
    /** The last roll since the bets changed. */
    readonly outcome: RollOutcome | null;
    /** Whether the felt still says how that roll went, instead of what to do next. */
    readonly isOutcomeShown: boolean;
    /** Why the last press did nothing. */
    readonly refusal: BetRefusal | "noBets" | null;
    readonly canAdd: boolean;
    readonly canClear: boolean;
    readonly isOutOfFunds: boolean;
}

const SPOT_NAMES = {
    pass: "Pass Line",
    dontPass: "Don't Pass",
    come: "Come",
    dontCome: "Don't Come",
    field: "Field",
    anyCraps: "Any Craps",
    anySeven: "Any Seven",
    place: "Place",
} as const;

/** Splits a spot such as "come-6" into its bet and its number. */
function partsOf(spot: CrapsSpot): { bet: keyof typeof SPOT_NAMES; number: PointNumber | null } {
    const [bet, number] = spot.split("-");
    return {
        bet: bet as keyof typeof SPOT_NAMES,
        number: number === undefined ? null : (Number(number) as PointNumber),
    };
}

export function nameOfSpot(spot: CrapsSpot): string {
    const { bet, number } = partsOf(spot);
    return number === null ? SPOT_NAMES[bet] : bet === "place" ? `Place ${number}` : `${SPOT_NAMES[bet]} on ${number}`;
}

/** What a chip on the spot would win, as things stand. */
function describePays({ spot, bets, point, rules }: CrapsView): string {
    const { bet, number } = partsOf(spot);
    switch (bet) {
        case "place":
            return `Pays ${describeOdds(placeOdds(number!, rules), " to ")}.`;
        case "field":
            return `Pays 1 to 1, but ${describeFieldEnds(rules).replace(/:/g, " to ")}.`;
        case "anyCraps":
            return `Pays ${describeOdds(ANY_CRAPS_ODDS, " to ")}.`;
        case "anySeven":
            return `Pays ${describeOdds(ANY_SEVEN_ODDS, " to ")}.`;
    }
    if (betOn(spot, bets, point) === spot) {
        return "Pays 1 to 1.";
    }
    const { pays, per } = fairOdds(number ?? point);
    const isAgainst = bet === "dontPass" || bet === "dontCome";
    return `Odds pay ${isAgainst ? `${per} to ${pays}` : `${pays} to ${per}`}.`;
}

function describeRefusal({ refusal, spot, point }: CrapsView): string {
    const { bet, number } = partsOf(spot);
    switch (refusal) {
        case "closed":
            if (number !== null) {
                return `Bet on ${SPOT_NAMES[bet]}. A roll of ${number} moves the bet here.`;
            }
            return point === null
                ? `${SPOT_NAMES[bet]} opens once there is a point.`
                : `${SPOT_NAMES[bet]} opens again when this point is decided.`;
        case "committed":
            return "That bet stays until the dice decide it.";
        case "oddsLimit":
            return "Your Odds there are as high as they go.";
        case "noBets":
            return "Make a bet first.";
        default:
            return "You do not have enough chips left for that bet.";
    }
}

function describeRoll({ dice, point, isDecided, netCents }: RollOutcome, sign: string): string {
    const total = sumOf(dice);
    const parts = [`You rolled ${total}.`];
    if (point === null) {
        if (isPointNumber(total)) {
            parts.push(`The point is ${total}.`);
        }
    } else if (total === 7) {
        parts.push("Seven out.");
    } else if (total === point) {
        parts.push("You made the point.");
    }
    if (isDecided) {
        const amount = formatChips(centsToChips(Math.abs(netCents)), sign);
        parts.push(netCents === 0 ? "You break even." : netCents > 0 ? `You win ${amount}!` : `You lose ${amount}.`);
    }
    return parts.join(" ");
}

function hasRoomForOdds(bets: CrapsBets, point: Point, bet: "pass" | "dontPass"): boolean {
    return point !== null && (bets[bet] ?? 0) > 0 && (bets[oddsOn(bet) as CrapsBet] ?? 0) === 0;
}

/** What to do next. */
function suggest({ bets, point, isOutOfFunds, canAdd }: CrapsView): string {
    const hasBets = totalChips(bets) > 0;
    if (isOutOfFunds) {
        return OUT_OF_CHIPS_ADVICE;
    }
    if (!hasBets) {
        return point === null
            ? "Bet the Pass Line to start"
            : `The point is ${point}. Bet on Come, a number or the Field`;
    }
    if (canAdd && (hasRoomForOdds(bets, point, "pass") || hasRoomForOdds(bets, point, "dontPass"))) {
        return `Tap ${bets.pass ? "the Pass Line" : "Don't Pass"} to add Odds, or toss the dice`;
    }
    return "Toss the dice, or press Roll";
}

/** What the strip on the felt says. */
export function crapsMessage(view: CrapsView, currencySign: string): TableMessage {
    const { phase, outcome, isOutcomeShown, refusal } = view;
    if (phase === "throwing") {
        return { text: "No more bets", tone: "neutral" };
    }
    if (phase === "holding") {
        return { text: "Shake them, then flick away from you", tone: "neutral" };
    }
    if (refusal !== null) {
        return { text: describeRefusal(view), tone: "neutral" };
    }
    if (outcome !== null && isOutcomeShown) {
        return { text: describeRoll(outcome, currencySign), tone: outcome.netCents > 0 ? "win" : "neutral" };
    }
    return { text: suggest(view), tone: "neutral" };
}

/** What a screen reader says after a change, or null when there is nothing to say. */
export function describeCrapsTable(view: CrapsView, previous: CrapsView | null, currencySign: string): string | null {
    const { phase, point, bets, spot, outcome, refusal } = view;
    const money = (chips: number): string => formatChips(chips, currencySign);
    const funds = `Funds ${money(centsToChips(view.shownCents))}.`;
    const onTable = `Total ${money(totalChips(bets))}.`;
    if (previous === null) {
        const where = point === null ? "First roll." : `The point is ${point}.`;
        const help = view.isOutOfFunds
            ? OUT_OF_CHIPS_ADVICE
            : "Choose a chip with 1 to 4 and a spot with the arrow keys. Space bets, and Enter rolls the dice.";
        return [
            "Craps.",
            ...(outcome === null ? [] : [describeRoll(outcome, currencySign)]),
            // A roll that made the point says so itself.
            ...(outcome?.point === null && point !== null ? [] : [where]),
            ...(totalChips(bets) > 0 ? [`Your bets are ${money(totalChips(bets))}.`] : []),
            funds,
            help,
        ].join(" ");
    }
    if (phase === "throwing") {
        return null;
    }
    if (refusal !== null && refusal !== previous.refusal) {
        return describeRefusal(view);
    }
    if (outcome !== null && outcome !== previous.outcome) {
        return [describeRoll(outcome, currencySign), funds, `${suggest(view)}.`.replace("..", ".")].join(" ");
    }
    if (spot !== previous.spot && bets === previous.bets) {
        return `${nameOfSpot(spot)}. ${describePays(view)} ${describeStake(view, money)}`;
    }
    if (bets !== previous.bets) {
        return `${nameOfSpot(spot)}. ${describeStake(view, money)} ${onTable} ${funds}`;
    }
    if (view.chip !== previous.chip) {
        return `${money(view.chip)} chip.`;
    }
    return view.shownCents === previous.shownCents ? null : funds;
}

function describeStake({ bets, spot }: CrapsView, money: (chips: number) => string): string {
    const stake = bets[spot] ?? 0;
    const odds = bets[oddsOn(spot) ?? spot] ?? 0;
    if (stake === 0) {
        return "No bet.";
    }
    return oddsOn(spot) !== null && odds > 0 ? `Bet ${money(stake)}, Odds ${money(odds)}.` : `Bet ${money(stake)}.`;
}
