import { DIE_FACES, DieFace, sumOf } from "../../../core/dice/Dice";
import { DiceGame, DiceZone, toOne } from "./DiceBets";

/** What each total of three dice pays to one, on the Macau pay table. */
const TOTAL_PAYS: ReadonlyArray<readonly [total: number, pays: number]> = [
    [4, 50],
    [5, 18],
    [6, 14],
    [7, 12],
    [8, 8],
    [9, 6],
    [10, 6],
    [11, 6],
    [12, 6],
    [13, 8],
    [14, 12],
    [15, 14],
    [16, 18],
    [17, 50],
];
const DOUBLE_PAYS = 8;
const TRIPLE_PAYS = 150;
const ANY_TRIPLE_PAYS = 24;

function countOf(dice: readonly DieFace[], face: DieFace): number {
    return dice.filter((die) => die === face).length;
}

function isTriple(dice: readonly DieFace[]): boolean {
    return dice.every((die) => die === dice[0]);
}

function zone(id: string, pays: number, wins: (dice: readonly DieFace[]) => boolean): DiceZone {
    return { id, oddsFor: (dice) => (wins(dice) ? toOne(pays) : null) };
}

/** Sic Bo with three dice at Macau's pays. Small and Big lose to every triple; totals do not. */
export const SIC_BO: DiceGame = {
    id: "sic-bo",
    name: "Sic Bo",
    diceCount: 3,
    zones: [
        zone("small", 1, (dice) => !isTriple(dice) && sumOf(dice) <= 10),
        zone("big", 1, (dice) => !isTriple(dice) && sumOf(dice) >= 11),
        ...TOTAL_PAYS.map(([total, pays]) => zone(`total-${total}`, pays, (dice) => sumOf(dice) === total)),
        // One, two or three matching dice pay 1, 2 or 3 to one.
        ...DIE_FACES.map((face): DiceZone => ({
            id: `single-${face}`,
            oddsFor: (dice) => {
                const count = countOf(dice, face);
                return count === 0 ? null : toOne(count);
            },
        })),
        ...DIE_FACES.map((face) => zone(`double-${face}`, DOUBLE_PAYS, (dice) => countOf(dice, face) >= 2)),
        ...DIE_FACES.map((face) => zone(`triple-${face}`, TRIPLE_PAYS, (dice) => countOf(dice, face) === 3)),
        zone("any-triple", ANY_TRIPLE_PAYS, isTriple),
    ],
};
