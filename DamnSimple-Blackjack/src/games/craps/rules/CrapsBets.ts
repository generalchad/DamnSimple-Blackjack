import { chipsToCents, Odds, winningsRoundedDown } from "../../../core/Money";
import type { BetResult } from "../../../core/SharedBets";
import type { CrapsRules } from "./CrapsRules";

/** The totals that can become the point. */
export const POINT_NUMBERS = [4, 5, 6, 8, 9, 10] as const;
export type PointNumber = (typeof POINT_NUMBERS)[number];
/** The number that the Pass bets need, or null on a come-out roll. */
export type Point = PointNumber | null;

/** "come" and "dontCome" wait for their first roll. It moves them to a number, such as "come-6". */
export type CrapsBet =
    | "pass"
    | "passOdds"
    | "dontPass"
    | "dontPassOdds"
    | "come"
    | "dontCome"
    | "field"
    | "anyCraps"
    | "anySeven"
    | `${"come" | "comeOdds" | "dontCome" | "dontComeOdds" | "place"}-${PointNumber}`;

/** Whole chips on each bet. One that is missing holds nothing. */
export type CrapsBets = Readonly<Partial<Record<CrapsBet, number>>>;

/** The smallest bet, in chips. Every bet takes the same. */
export const SMALLEST_BET = 5;

const EVENS: Odds = { pays: 1, per: 1 };
const TWO_TO_ONE: Odds = { pays: 2, per: 1 };
const THREE_TO_ONE: Odds = { pays: 3, per: 1 };
export const ANY_CRAPS_ODDS: Odds = { pays: 7, per: 1 };
export const ANY_SEVEN_ODDS: Odds = { pays: 4, per: 1 };

interface NumberPays {
    /** The fair odds of the number coming before a seven. Turned round, they are fair for the seven. */
    readonly fair: Odds;
    readonly place: Odds;
    /** The most Odds under 3x, 4x or 5x, which let every number win six times the bet they back. */
    readonly timesIn345: number;
}

const FOUR_OR_TEN: NumberPays = { fair: { pays: 2, per: 1 }, place: { pays: 9, per: 5 }, timesIn345: 3 };
const FIVE_OR_NINE: NumberPays = { fair: { pays: 3, per: 2 }, place: { pays: 7, per: 5 }, timesIn345: 4 };
const SIX_OR_EIGHT: NumberPays = { fair: { pays: 6, per: 5 }, place: { pays: 7, per: 6 }, timesIn345: 5 };
const NUMBER_PAYS: Readonly<Record<PointNumber, NumberPays>> = {
    4: FOUR_OR_TEN,
    5: FIVE_OR_NINE,
    6: SIX_OR_EIGHT,
    8: SIX_OR_EIGHT,
    9: FIVE_OR_NINE,
    10: FOUR_OR_TEN,
};

const BRITISH_PLACE_TENS: Odds = { pays: 19, per: 10 };

/** What one roll does to a bet. */
type Outcome =
    | { readonly kind: "waits" }
    | { readonly kind: "loses" }
    | { readonly kind: "returns" }
    /** A bet that stays is paid only its winnings, and plays on. */
    | { readonly kind: "wins"; readonly pays: Odds; readonly stays: boolean }
    | { readonly kind: "moves"; readonly to: CrapsBet };

const WAITS: Outcome = { kind: "waits" };
const LOSES: Outcome = { kind: "loses" };
const RETURNS: Outcome = { kind: "returns" };

function wins(pays: Odds): Outcome {
    return { kind: "wins", pays, stays: false };
}

/** When a player can make, change or take down a bet. */
type Opening =
    | "comeOut"
    /** Only while there is a point. The bet is always gone by the next come-out roll. */
    | "point"
    | "always"
    /** Never: another bet moved here and has to be played out. */
    | "never";

/** The bet that Odds back, and how many of its chips they may be. */
interface Backing {
    readonly bet: CrapsBet;
    readonly mostChips: (backedChips: number, point: Point, rules: CrapsRules) => number;
}

interface BetRow {
    readonly id: CrapsBet;
    readonly open: Opening;
    readonly backs?: Backing;
    readonly decide: (total: number, point: Point, rules: CrapsRules) => Outcome;
}

export function isPointNumber(total: unknown): total is PointNumber {
    return (POINT_NUMBERS as readonly unknown[]).includes(total);
}

/** The first roll of a bet that is with the shooter, or null when it makes a number. */
function firstRoll(total: number): Outcome | null {
    return isPointNumber(total) ? null : total === 7 || total === 11 ? wins(EVENS) : LOSES;
}

/** The first roll of a bet that is against the shooter, or null when it makes a number. */
function firstRollAgainst(total: number, { barred }: CrapsRules): Outcome | null {
    if (total === (barred === "twelve" ? 12 : 2)) {
        return RETURNS;
    }
    return isPointNumber(total) ? null : total === 7 || total === 11 ? LOSES : wins(EVENS);
}

/** Wins when the number comes before a seven. */
function onNumber(total: number, number: Point, pays: Odds): Outcome {
    return total === number ? wins(pays) : total === 7 ? LOSES : WAITS;
}

/** Wins when a seven comes before the number. */
function onSeven(total: number, number: Point, pays: Odds): Outcome {
    return total === 7 ? wins(pays) : total === number ? LOSES : WAITS;
}

/** What Odds on a number pay. */
export function fairOdds(number: Point): Odds {
    return number === null ? EVENS : NUMBER_PAYS[number].fair;
}

function fairOddsAgainst(number: Point): Odds {
    const { pays, per } = fairOdds(number);
    return { pays: per, per: pays };
}

/** The most Odds on a number, as a multiple of the bet they back. */
export function mostTimes(number: PointNumber, { oddsLimit }: CrapsRules): number {
    return oddsLimit === "3-4-5x" ? NUMBER_PAYS[number].timesIn345 : Number.parseInt(oddsLimit, 10);
}

function mostOdds(backedChips: number, number: Point, rules: CrapsRules): number {
    return number === null ? 0 : backedChips * mostTimes(number, rules);
}

/** Odds against a number may win as much as Odds on it may stake, so they stake more. */
function mostOddsAgainst(backedChips: number, number: Point, rules: CrapsRules): number {
    const { pays, per } = fairOdds(number);
    return Math.floor((mostOdds(backedChips, number, rules) * pays) / per);
}

export function placeOdds(number: PointNumber, { placeTensPay }: CrapsRules): Odds {
    const isTens = number === 4 || number === 10;
    return isTens && placeTensPay === "19-to-10" ? BRITISH_PLACE_TENS : NUMBER_PAYS[number].place;
}

function decideField(total: number, { fieldTriple }: CrapsRules): Outcome {
    switch (total) {
        case 2:
            return wins(fieldTriple === "two" ? THREE_TO_ONE : TWO_TO_ONE);
        case 12:
            return wins(fieldTriple === "twelve" ? THREE_TO_ONE : TWO_TO_ONE);
        case 3:
        case 4:
        case 9:
        case 10:
        case 11:
            return wins(EVENS);
        default:
            return LOSES;
    }
}

function numberRows(number: PointNumber): BetRow[] {
    return [
        { id: `come-${number}`, open: "never", decide: (total) => onNumber(total, number, EVENS) },
        {
            id: `comeOdds-${number}`,
            open: "always",
            backs: {
                bet: `come-${number}`,
                mostChips: (backedChips, _point, rules) => mostOdds(backedChips, number, rules),
            },
            decide: (total, point) => {
                const outcome = onNumber(total, number, fairOdds(number));
                // These Odds are off on a come-out roll, so a roll that decides their Come bet gives them back.
                return point === null && outcome !== WAITS ? RETURNS : outcome;
            },
        },
        { id: `dontCome-${number}`, open: "never", decide: (total) => onSeven(total, number, EVENS) },
        {
            id: `dontComeOdds-${number}`,
            open: "always",
            backs: {
                bet: `dontCome-${number}`,
                mostChips: (backedChips, _point, rules) => mostOddsAgainst(backedChips, number, rules),
            },
            decide: (total) => onSeven(total, number, fairOddsAgainst(number)),
        },
        {
            id: `place-${number}`,
            open: "always",
            decide: (total, point, rules) => {
                const outcome = onNumber(total, number, placeOdds(number, rules));
                if (point === null) {
                    return WAITS;
                }
                return outcome.kind === "wins" ? { ...outcome, stays: true } : outcome;
            },
        },
    ];
}

/** Every bet: when it can be made, what decides it and what it pays. */
const BET_ROWS: readonly BetRow[] = [
    {
        id: "pass",
        open: "comeOut",
        decide: (total, point) => (point === null && firstRoll(total)) || onNumber(total, point, EVENS),
    },
    {
        id: "passOdds",
        open: "point",
        backs: { bet: "pass", mostChips: mostOdds },
        decide: (total, point) => onNumber(total, point, fairOdds(point)),
    },
    {
        id: "dontPass",
        open: "comeOut",
        decide: (total, point, rules) =>
            (point === null && firstRollAgainst(total, rules)) || onSeven(total, point, EVENS),
    },
    {
        id: "dontPassOdds",
        open: "point",
        backs: { bet: "dontPass", mostChips: mostOddsAgainst },
        decide: (total, point) => onSeven(total, point, fairOddsAgainst(point)),
    },
    {
        id: "come",
        open: "point",
        decide: (total) => firstRoll(total) ?? { kind: "moves", to: `come-${total as PointNumber}` },
    },
    {
        id: "dontCome",
        open: "point",
        decide: (total, _point, rules) =>
            firstRollAgainst(total, rules) ?? { kind: "moves", to: `dontCome-${total as PointNumber}` },
    },
    ...POINT_NUMBERS.flatMap(numberRows),
    { id: "field", open: "always", decide: (total, _point, rules) => decideField(total, rules) },
    {
        id: "anyCraps",
        open: "always",
        decide: (total) => ([2, 3, 12].includes(total) ? wins(ANY_CRAPS_ODDS) : LOSES),
    },
    { id: "anySeven", open: "always", decide: (total) => (total === 7 ? wins(ANY_SEVEN_ODDS) : LOSES) },
];

const ROWS_BY_ID: ReadonlyMap<string, BetRow> = new Map(BET_ROWS.map((row) => [row.id, row]));

export const CRAPS_BETS: readonly CrapsBet[] = BET_ROWS.map(({ id }) => id);

export function isBetId(id: string): id is CrapsBet {
    return ROWS_BY_ID.has(id);
}

/** Whether a player can make, change or take down a bet now. */
export function isBetOpen(bet: CrapsBet, point: Point): boolean {
    switch (ROWS_BY_ID.get(bet)!.open) {
        case "comeOut":
            return point === null;
        case "point":
            return point !== null;
        case "always":
            return true;
        case "never":
            return false;
    }
}

/** The most chips a bet can hold beside a seat's other bets, or null when nothing limits it. */
export function mostChipsOn(bet: CrapsBet, bets: CrapsBets, point: Point, rules: CrapsRules): number | null {
    const { backs } = ROWS_BY_ID.get(bet)!;
    return backs ? backs.mostChips(bets[backs.bet] ?? 0, point, rules) : null;
}

/** Whether every bet that is limited by another one keeps to its limit. */
export function areWithinLimits(bets: CrapsBets, point: Point, rules: CrapsRules): boolean {
    return CRAPS_BETS.every((bet) => (bets[bet] ?? 0) <= (mostChipsOn(bet, bets, point, rules) ?? Infinity));
}

/** Whether these bets can lie on a table with this point. */
export function canStand(bets: CrapsBets, point: Point, rules: CrapsRules): boolean {
    const isOutOfPlace = (bet: CrapsBet): boolean => point === null && ROWS_BY_ID.get(bet)!.open === "point";
    return !CRAPS_BETS.some((bet) => bets[bet] && isOutOfPlace(bet)) && areWithinLimits(bets, point, rules);
}

export interface CrapsBetResult extends BetResult {
    /** The part of the stake that stays on the table for the next roll. */
    readonly keptCents: number;
}

export interface CrapsSettlement {
    /** Every bet that the roll decided. */
    readonly results: Readonly<Partial<Record<CrapsBet, CrapsBetResult>>>;
    /** The bets that are still on the table, where they now lie. */
    readonly bets: CrapsBets;
}

/** Settles one seat's bets on a roll. */
export function settleBets(bets: CrapsBets, total: number, point: Point, rules: CrapsRules): CrapsSettlement {
    const results: Partial<Record<CrapsBet, CrapsBetResult>> = {};
    const left: Partial<Record<CrapsBet, number>> = {};
    for (const { id, decide } of BET_ROWS) {
        const chips = bets[id] ?? 0;
        if (chips === 0) {
            continue;
        }
        const stakeCents = chipsToCents(chips);
        const outcome = decide(total, point, rules);
        switch (outcome.kind) {
            case "waits":
                left[id] = chips;
                break;
            case "moves":
                left[outcome.to] = chips;
                break;
            case "loses":
                results[id] = { stakeCents, payoutCents: 0, keptCents: 0 };
                break;
            case "returns":
                results[id] = { stakeCents, payoutCents: stakeCents, keptCents: 0 };
                break;
            case "wins": {
                const winnings = winningsRoundedDown(stakeCents, outcome.pays);
                results[id] = outcome.stays
                    ? { stakeCents, payoutCents: winnings, keptCents: stakeCents }
                    : { stakeCents, payoutCents: stakeCents + winnings, keptCents: 0 };
                if (outcome.stays) {
                    left[id] = chips;
                }
                break;
            }
        }
    }
    return { results, bets: left };
}
