import { DIE_FACES, isDieFace, rollDice, sumOf } from "../Dice";

describe("dice", () => {
    it("rolls the right number of dice, and every face", () => {
        const drawn = [0, 3, 5];
        expect(rollDice(3, () => drawn.shift() as number)).toEqual([1, 4, 6]);
        expect(rollDice(2, (max) => max - 1)).toEqual([6, 6]);
        expect(DIE_FACES.map((_, index) => rollDice(1, () => index)[0])).toEqual(DIE_FACES);
        expect(() => rollDice(2, () => 6)).toThrow(/from 0 to 5/);
    });

    it("adds up a roll", () => {
        expect(sumOf([])).toBe(0);
        expect(sumOf([6, 1, 4])).toBe(11);
    });

    it("knows a face from anything else in a save", () => {
        expect(DIE_FACES.every(isDieFace)).toBe(true);
        expect([0, 7, 2.5, "3", null, undefined].some(isDieFace)).toBe(false);
    });
});
