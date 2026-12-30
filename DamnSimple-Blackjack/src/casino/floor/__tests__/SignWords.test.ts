import { SIGN_STEP_MS, litWords, signWords } from "../SignWords";

describe("the words on a sign", () => {
    it.each([
        ["Card Pit", ["Card", "Pit"]],
        ["Dice & Wheel Lounge", ["Dice", "& Wheel", "Lounge"]],
        ["The Old Oche", ["The", "Old", "Oche"]],
        ["Garden", ["Garden"]],
        ["Pit 4", ["Pit", "4"]],
        ["A  B", ["A B"]],
        ["", []],
    ])("of %p are %p", (name, words) => {
        expect(signWords(name)).toEqual(words);
    });

    it("are all lit first, then one at a time", () => {
        const steps = Array.from({ length: 13 }, (_, step) => litWords(step, 3).filter(Boolean).length);
        expect(steps).toEqual([3, 3, 3, 3, 3, 3, 3, 1, 1, 1, 1, 1, 1]);
        expect([7, 8, 9].map((step) => litWords(step, 3).indexOf(true))).toEqual([0, 1, 2]);
        expect(litWords(13, 3)).toEqual([true, true, true]);
    });

    it("blink when there is only one", () => {
        expect([6, 7, 8, 9, 10, 11].map((step) => litWords(step, 1)[0])).toEqual([
            true,
            false,
            true,
            false,
            true,
            true,
        ]);
    });

    it.each([1, 2, 3, 4])("never flash three times in a second when there are %p", (count) => {
        const steps = Math.ceil(1000 / SIGN_STEP_MS) + 1;
        for (let word = 0; word < count; word++) {
            for (let from = 0; from < 40; from++) {
                let flashes = 0;
                for (let step = from + 1; step < from + steps; step++) {
                    flashes += litWords(step, count)[word] && !litWords(step - 1, count)[word] ? 1 : 0;
                }
                expect(flashes).toBeLessThan(3);
            }
        }
    });
});
