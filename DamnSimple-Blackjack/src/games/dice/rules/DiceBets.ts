import { chipsToCents, Odds, winningsAtOdds } from "../../../core/Money";
import { RandomInt } from "../../../core/RandomInt";

export type DieFace = 1 | 2 | 3 | 4 | 5 | 6;

export const DIE_FACES: readonly DieFace[] = [1, 2, 3, 4, 5, 6];

/** One place on a dice table to bet, and what each roll pays there. */
export interface DiceZone {
    readonly id: string;
    /** The odds a roll pays, or null when the bet loses. */
    readonly oddsFor: (dice: readonly DieFace[]) => Odds | null;
}

export interface DiceGame {
    readonly id: string;
    readonly name: string;
    readonly diceCount: number;
    readonly zones: readonly DiceZone[];
}

export interface ZoneResult {
    readonly zoneId: string;
    readonly stakeCents: number;
    /** What comes back: the stake and its winnings, or 0 when the bet loses. */
    readonly payoutCents: number;
}

export function toOne(pays: number): Odds {
    return { pays, per: 1 };
}

export function sumOf(dice: readonly DieFace[]): number {
    return dice.reduce<number>((sum, face) => sum + face, 0);
}

export function rollDice(game: DiceGame, randomInt: RandomInt): DieFace[] {
    return Array.from({ length: game.diceCount }, () => {
        const index = randomInt(DIE_FACES.length);
        const face = DIE_FACES[index];
        if (face === undefined) {
            throw new RangeError(`Expected a random number from 0 to 5, received ${index}.`);
        }
        return face;
    });
}

/** Settles whole-chip bets, given as chips by zone id, against one roll. */
export function settleDiceBets(
    game: DiceGame,
    betChipsByZone: ReadonlyMap<string, number>,
    dice: readonly DieFace[],
): ZoneResult[] {
    if (dice.length !== game.diceCount || dice.some((face) => !DIE_FACES.includes(face))) {
        throw new RangeError(`${game.name} cannot settle a roll of ${dice.join(", ")}.`);
    }
    return Array.from(betChipsByZone, ([zoneId, betChips]) => {
        const zone = game.zones.find(({ id }) => id === zoneId);
        if (zone === undefined) {
            throw new RangeError(`${game.name} has no bet called ${zoneId}.`);
        }
        const stakeCents = chipsToCents(betChips);
        const odds = zone.oddsFor(dice);
        return {
            zoneId,
            stakeCents,
            payoutCents: odds === null ? 0 : stakeCents + winningsAtOdds(stakeCents, odds),
        };
    });
}
