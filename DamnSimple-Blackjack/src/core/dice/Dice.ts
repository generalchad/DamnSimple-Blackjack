import { RandomInt } from "../RandomInt";

export type DieFace = 1 | 2 | 3 | 4 | 5 | 6;

export const DIE_FACES: readonly DieFace[] = [1, 2, 3, 4, 5, 6];

export function isDieFace(value: unknown): value is DieFace {
    return (DIE_FACES as readonly unknown[]).includes(value);
}

export function sumOf(dice: readonly DieFace[]): number {
    return dice.reduce<number>((sum, face) => sum + face, 0);
}

export function rollDie(randomInt: RandomInt): DieFace {
    const index = randomInt(DIE_FACES.length);
    const face = DIE_FACES[index];
    if (face === undefined) {
        throw new RangeError(`Expected a random number from 0 to 5, received ${index}.`);
    }
    return face;
}

export function rollDice(count: number, randomInt: RandomInt): DieFace[] {
    return Array.from({ length: count }, () => rollDie(randomInt));
}
