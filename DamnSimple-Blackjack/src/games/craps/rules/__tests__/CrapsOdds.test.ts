import { DIE_FACES, DieFace } from "../../../../core/dice/Dice";
import { mostChipsOn, CrapsBet, CrapsBets, Point, POINT_NUMBERS, PointNumber } from "../CrapsBets";
import { CRAPS_RULES, CrapsRules, DEFAULT_CRAPS_RULES } from "../CrapsRules";
import { CrapsState, rollRound, settleSeat } from "../CrapsTableEngine";

/** An exact fraction, always in lowest terms. */
class Fraction {
    constructor(
        private readonly top: bigint,
        private readonly bottom: bigint = 1n,
    ) {
        const divisor = gcd(top < 0n ? -top : top, bottom);
        this.top = top / divisor;
        this.bottom = bottom / divisor;
    }
    plus(other: Fraction): Fraction {
        return new Fraction(this.top * other.bottom + other.top * this.bottom, this.bottom * other.bottom);
    }
    over(count: bigint): Fraction {
        return new Fraction(this.top, this.bottom * count);
    }
    toString(): string {
        return this.bottom === 1n ? `${this.top}` : `${this.top}/${this.bottom}`;
    }
}

function gcd(a: bigint, b: bigint): bigint {
    return b === 0n ? a : gcd(b, a % b);
}

const EVERY_ROLL = DIE_FACES.flatMap((first) => DIE_FACES.map((second): [DieFace, DieFace] => [first, second]));
/** Every payout on this many chips comes to a whole cent, so rounding down plays no part. */
const CHIPS = 30;
const STAKE = BigInt(CHIPS * 100);

/** What a bet gives back on average, in cents, over every way the dice can fall until it is decided. */
function averageBack(point: Point, bets: CrapsBets, bet: CrapsBet, rules: CrapsRules): Fraction {
    const state: CrapsState = { point, bets: { a: bets }, lastRound: null };
    let decided = new Fraction(0n);
    let undecided = 0;
    for (const dice of EVERY_ROLL) {
        const faces = [...dice];
        const next = rollRound(state, rules, () => faces.shift()! - 1).state;
        const { results, bets: left } = settleSeat(next.lastRound!, "a", rules);
        const result = results[bet];
        if (result) {
            decided = decided.plus(new Fraction(BigInt(result.payoutCents + result.keptCents)));
        } else if (left[bet] === undefined) {
            const [movedTo] = Object.keys(left) as CrapsBet[];
            decided = decided.plus(averageBack(next.point, left, movedTo, rules));
        } else if (point === null && next.point !== null && (bet === "pass" || bet === "dontPass")) {
            decided = decided.plus(averageBack(next.point, left, bet, rules));
        } else {
            undecided++;
        }
    }
    return decided.over(BigInt(EVERY_ROLL.length - undecided));
}

/** The exact share of a bet that the house keeps. */
function houseEdge(point: Point, bets: CrapsBets, bet: CrapsBet, rules: CrapsRules): string {
    const back = averageBack(point, bets, bet, rules).over(-STAKE);
    return new Fraction(1n).plus(back).toString();
}

function everyChoiceOfRules(): CrapsRules[] {
    return Object.entries(CRAPS_RULES.options).reduce<Partial<CrapsRules>[]>(
        (sets, [id, { choices }]) => sets.flatMap((set) => choices.map(({ value }) => ({ ...set, [id]: value }))),
        [{}],
    ) as CrapsRules[];
}

const otherThan = (number: PointNumber): PointNumber => (number === 6 ? 8 : 6);

/** The house edge of every bet that a player can make. */
function everyEdge(rules: CrapsRules): Record<string, string> {
    const alone = (bet: CrapsBet, point: Point): [string, string] => [
        bet,
        houseEdge(point, { [bet]: CHIPS }, bet, rules),
    ];
    const odds = (bet: CrapsBet, backed: CrapsBet, point: Point): [string, string] => [
        point === null ? `${bet} on a come-out roll` : `${bet} on ${point}`,
        houseEdge(point, { [backed]: CHIPS, [bet]: CHIPS }, bet, rules),
    ];
    return Object.fromEntries([
        alone("pass", null),
        alone("dontPass", null),
        alone("come", 6),
        alone("dontCome", 6),
        alone("field", null),
        alone("anyCraps", null),
        alone("anySeven", null),
        ...POINT_NUMBERS.flatMap((number) => [
            alone(`place-${number}`, otherThan(number)),
            odds("passOdds", "pass", number),
            odds("dontPassOdds", "dontPass", number),
            odds(`comeOdds-${number}`, `come-${number}`, otherThan(number)),
            odds(`comeOdds-${number}`, `come-${number}`, null),
            odds(`dontComeOdds-${number}`, `dontCome-${number}`, otherThan(number)),
            odds(`dontComeOdds-${number}`, `dontCome-${number}`, null),
        ]),
    ]);
}

function expectedEdges({ fieldTriple, placeTensPay }: CrapsRules): Record<string, string> {
    const tens = placeTensPay === "9-to-5" ? "1/15" : "1/30";
    return {
        pass: "7/495",
        dontPass: "3/220",
        come: "7/495",
        dontCome: "3/220",
        field: fieldTriple === "none" ? "1/18" : "1/36",
        anyCraps: "1/9",
        anySeven: "1/6",
        "place-4": tens,
        "place-5": "1/25",
        "place-6": "1/66",
        "place-8": "1/66",
        "place-9": "1/25",
        "place-10": tens,
        ...Object.fromEntries(
            POINT_NUMBERS.flatMap((number) => [
                [`passOdds on ${number}`, "0"],
                [`dontPassOdds on ${number}`, "0"],
                [`comeOdds-${number} on ${otherThan(number)}`, "0"],
                [`comeOdds-${number} on a come-out roll`, "0"],
                [`dontComeOdds-${number} on ${otherThan(number)}`, "0"],
                [`dontComeOdds-${number} on a come-out roll`, "0"],
            ]),
        ),
    };
}

describe("the house edge of Craps", () => {
    it("is the known one for every bet under the standard rules", () => {
        expect(everyEdge(DEFAULT_CRAPS_RULES)).toEqual(expectedEdges(DEFAULT_CRAPS_RULES));
    });

    it("is never the player's, whatever rules they choose", () => {
        const choices = everyChoiceOfRules();
        expect(choices).toHaveLength(3 * 2 * 7 * 2);
        for (const rules of choices) {
            const edges = everyEdge(rules);
            expect(edges).toEqual(expectedEdges(rules));
            expect(Object.values(edges).filter((edge) => edge.startsWith("-"))).toEqual([]);
        }
    });

    it("limits what Odds can win to the same amount on either side", () => {
        const times = { "1x": [1, 1, 1], "3-4-5x": [3, 4, 5], "100x": [100, 100, 100] } as const;
        for (const [oddsLimit, mostWon] of Object.entries(times)) {
            const rules = { ...DEFAULT_CRAPS_RULES, oddsLimit: oddsLimit as CrapsRules["oddsLimit"] };
            ([4, 5, 6] as const).forEach((point, index) => {
                const on = mostChipsOn("passOdds", { pass: 10 }, point, rules)!;
                const against = mostChipsOn("dontPassOdds", { dontPass: 10 }, point, rules)!;
                expect(on).toBe(10 * mostWon[index]);
                expect(against).toBe(on * [2, 1.5, 1.2][index]);
            });
        }
        // Whole chips only, so the limit of 7.5 becomes 7.
        const single = { ...DEFAULT_CRAPS_RULES, oddsLimit: "1x" } as const;
        expect(mostChipsOn("dontComeOdds-9", { "dontCome-9": 5 }, null, single)).toBe(7);
    });
});
