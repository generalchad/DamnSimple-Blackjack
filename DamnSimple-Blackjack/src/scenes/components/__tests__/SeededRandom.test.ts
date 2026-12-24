import { createSeededRandom } from "../SeededRandom";

describe("createSeededRandom", () => {
    it("replays a texture's sequence independently for each generator", () => {
        const first = createSeededRandom(1964);
        const second = createSeededRandom(1964);
        const draws = [first(), first(), first()];

        expect(draws[1]).not.toBe(draws[0]);
        expect([second(), second(), second()]).toEqual(draws);
    });

    it("produces different sequences for different seeds", () => {
        const felt = createSeededRandom(1955);
        const walnut = createSeededRandom(1959);

        expect([felt(), felt()]).not.toEqual([walnut(), walnut()]);
    });

    it.each([0, 1964, 0xffffffff])("keeps draws in [0, 1) for seed %i", (seed) => {
        const random = createSeededRandom(seed);
        for (let i = 0; i < 64; i++) {
            const draw = random();
            expect(draw).toBeGreaterThanOrEqual(0);
            expect(draw).toBeLessThan(1);
        }
    });
});
