import { OUT_OF_CHIPS_ADVICE } from "../Constants";
import type { DieFace } from "../core/dice/Dice";
import { sumOf } from "../core/dice/Dice";
import { centsToChips, formatChips } from "../core/Money";
import { areSameBets, totalChips } from "../core/SharedBets";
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
import type { OnlineConnectionStatus } from "../game/TableSession";
import type { CrapsRules } from "../games/craps/rules/CrapsRules";
import { describeFieldEnds, describeOdds } from "../games/craps/rules/CrapsText";
import type { TableMessage } from "./StatusStrip";
import { amReady, describeWait, diceHolderIn, nameOfMate, TableCompany, withTimeLeft } from "./TableCompany";

/** How a roll went for the player. */
export interface RollOutcome {
    /** Who threw the dice, such as "You" or "Seat 2". Null when that is not known. */
    readonly thrower: string | null;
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
    /** They left the player's hand, and the server has not said yet what they show. */
    | "released"
    | "throwing"
    /** Betting is closed, and the dice wait for this player. */
    | "shooting"
    /** Betting is closed, and somebody else has the dice. */
    | "waiting";

/** A Craps table as its player sees it at one moment. */
export interface CrapsView {
    readonly phase: CrapsPhase;
    readonly point: Point;
    readonly rules: CrapsRules;
    /** Without the winnings of a roll that is still under way. Null until an online table is here. */
    readonly shownCents: number | null;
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
    /** What an online table answered to something it did not do. */
    readonly notice: string | null;
    readonly canAdd: boolean;
    readonly canClear: boolean;
    readonly canThrow: boolean;
    readonly isOutOfFunds: boolean;
    /** Whether the player is out of chips and the Chip Runner would bring some. */
    readonly canCallRunner: boolean;
    /** Null at a table of the player's own. */
    readonly company: TableCompany | null;
    readonly connection?: OnlineConnectionStatus | undefined;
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

/** Names these bets in a sentence, such as "Pass Line and Come on 6". Odds go with the bet they back. */
export function nameOfBets(bets: CrapsBets): string {
    const names = Object.keys(bets)
        .filter((bet) => !bet.includes("Odds"))
        .map((bet) => nameOfSpot(bet as CrapsSpot));
    const last = names.pop() ?? "bets";
    return names.length === 0 ? last : `${names.join(", ")} and ${last}`;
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

function describeRoll({ thrower, dice, point, isDecided, netCents }: RollOutcome, sign: string): string {
    const total = sumOf(dice);
    const parts = [thrower === null ? `The roll was ${total}.` : `${thrower} rolled ${total}.`];
    if (point === null) {
        if (isPointNumber(total)) {
            parts.push(`The point is ${total}.`);
        }
    } else if (total === 7) {
        parts.push("Seven out.");
    } else if (total === point) {
        parts.push(thrower === "You" ? "You made the point." : "The point is made.");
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
function suggest(view: CrapsView): string {
    const { bets, point, isOutOfFunds, canAdd, canThrow, company } = view;
    if (isOutOfFunds) {
        return adviseOutOfFunds(view);
    }
    if (company !== null && amReady(company) && !canThrow) {
        return `Ready. Waiting for ${describeWait(company) ?? "the dice"}`;
    }
    if (totalChips(bets) === 0) {
        return point === null
            ? "Bet the Pass Line to start"
            : `The point is ${point}. Bet on Come, a number or the Field`;
    }
    if (canAdd && (hasRoomForOdds(bets, point, "pass") || hasRoomForOdds(bets, point, "dontPass"))) {
        const next = canThrow ? "toss the dice" : "press Ready";
        return `Tap ${bets.pass ? "the Pass Line" : "Don't Pass"} to add Odds, or ${next}`;
    }
    return canThrow ? "Toss the dice, or press Roll" : "Press Ready when your bets are down";
}

function adviseOutOfFunds({ company, canCallRunner }: CrapsView): string {
    if (company === null) {
        return OUT_OF_CHIPS_ADVICE;
    }
    return canCallRunner ? "Out of chips. Press Get Chips" : "Out of chips. Find the Cashier on the floor map";
}

/** Who has the dice, once betting is closed. */
function describeTurn({ phase, company }: CrapsView): string {
    if (phase === "shooting") {
        return "Your dice! Shake and toss them";
    }
    const holder = company && diceHolderIn(company);
    if (!holder) {
        return company?.mates.length === 0 ? "Finding you a seat" : "No more bets";
    }
    return `${nameOfMate(holder)} ${company.areDiceHeld ? "is shaking the dice" : "has the dice"}`;
}

/** What the strip on the felt says. */
export function crapsMessage(view: CrapsView, currencySign: string): TableMessage {
    const { phase, outcome, isOutcomeShown, refusal, notice, company } = view;
    if (phase === "throwing" || phase === "released") {
        return { text: "No more bets", tone: "neutral" };
    }
    if (phase === "holding") {
        return { text: withTimeLeft("Shake them, then flick away from you", company), tone: "neutral" };
    }
    if (notice !== null) {
        return { text: notice, tone: "neutral" };
    }
    if (refusal !== null) {
        return { text: describeRefusal(view), tone: "neutral" };
    }
    if (outcome !== null && isOutcomeShown) {
        return { text: describeRoll(outcome, currencySign), tone: outcome.netCents > 0 ? "win" : "neutral" };
    }
    return { text: withTimeLeft(phase === "betting" ? suggest(view) : describeTurn(view), company), tone: "neutral" };
}

/** What a screen reader says after a change, or null when there is nothing to say. */
export function describeCrapsTable(view: CrapsView, previous: CrapsView | null, currencySign: string): string | null {
    const { phase, point, bets, spot, outcome, refusal, notice, company } = view;
    if (view.shownCents === null) {
        return null;
    }
    const money = (chips: number): string => formatChips(chips, currencySign);
    const funds = `Funds ${money(centsToChips(view.shownCents))}.`;
    const onTable = `Total ${money(totalChips(bets))}.`;
    if (previous === null || previous.shownCents === null) {
        const where = point === null ? "First roll." : `The point is ${point}.`;
        const help = view.isOutOfFunds
            ? asSentence(adviseOutOfFunds(view))
            : "Choose a chip with 1 to 4 and a spot with the arrow keys. Space bets, and Enter rolls the dice.";
        return [
            "Craps.",
            ...(company === null ? [] : [describeCompany(company)]),
            ...(outcome === null ? [] : [describeRoll(outcome, currencySign)]),
            // A roll that made the point says so itself.
            ...(outcome?.point === null && point !== null ? [] : [where]),
            ...(totalChips(bets) > 0 ? [`Your bets are ${money(totalChips(bets))}.`] : []),
            funds,
            help,
        ].join(" ");
    }
    if (phase === "throwing" || phase === "released") {
        return null;
    }
    if (notice !== null && notice !== previous.notice) {
        return notice;
    }
    if (refusal !== null && refusal !== previous.refusal) {
        return describeRefusal(view);
    }
    if (outcome !== null && outcome !== previous.outcome) {
        return [describeRoll(outcome, currencySign), funds, asSentence(suggest(view))].join(" ");
    }
    if (phase !== previous.phase && (phase === "shooting" || phase === "waiting")) {
        return phase === "shooting" ? "The dice are yours. Press Enter to roll them." : `${describeTurn(view)}.`;
    }
    if (!areSameBets(bets, previous.bets)) {
        return `${nameOfSpot(spot)}. ${describeStake(view, money)} ${onTable} ${funds}`;
    }
    if (spot !== previous.spot) {
        return `${nameOfSpot(spot)}. ${describePays(view)} ${describeStake(view, money)}`;
    }
    if (isNewlyReady(view, previous)) {
        return `${suggest(view)}.`;
    }
    if (view.chip !== previous.chip) {
        return `${money(view.chip)} chip.`;
    }
    return view.shownCents === previous.shownCents ? null : funds;
}

function isNewlyReady({ company, canThrow }: CrapsView, previous: CrapsView): boolean {
    const wasReady = previous.company !== null && amReady(previous.company);
    return company !== null && amReady(company) && !wasReady && !canThrow;
}

function asSentence(text: string): string {
    return text.endsWith(".") ? text : `${text}.`;
}

function describeCompany({ mates }: TableCompany): string {
    const others = mates.filter(({ isMe }) => !isMe).length;
    return others === 0 ? "Nobody else is here." : `${others} other ${others === 1 ? "player" : "players"} here.`;
}

function describeStake({ bets, spot }: CrapsView, money: (chips: number) => string): string {
    const stake = bets[spot] ?? 0;
    const odds = bets[oddsOn(spot) ?? spot] ?? 0;
    if (stake === 0) {
        return "No bet.";
    }
    return oddsOn(spot) !== null && odds > 0 ? `Bet ${money(stake)}, Odds ${money(odds)}.` : `Bet ${money(stake)}.`;
}
