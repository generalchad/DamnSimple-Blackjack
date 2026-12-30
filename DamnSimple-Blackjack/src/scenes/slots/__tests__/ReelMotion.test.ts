import { CLASSIC_SLOT, VIDEO_SLOT } from "../../../games/slots/rules/SlotMachines";
import { catchTimes, spinDuration, symbolOnTrip, symbolsLeft } from "../ReelMotion";

const STRENGTHS = [0, 0.3, 0.77, 1];

describe.each([CLASSIC_SLOT, VIDEO_SLOT])("the reels of $name", ({ reels }) => {
    const count = reels.length;
    const everySpin = STRENGTHS.flatMap((strength) => reels.map((strip, reel) => ({ strength, reel, strip })));

    it.each(everySpin)("start reel $reel from what it shows and land it on the stop, pulled at $strength", (spin) => {
        const { strength, reel, strip } = spin;
        const trip = { strip, from: 30, to: 5 };
        const start = symbolsLeft(reel, count, 0, strength);
        expect(Number.isInteger(start)).toBe(true);
        expect(symbolsLeft(reel, count, spinDuration(strength), strength)).toBe(0);
        const rows = (top: number) => [0, 1, 2].map((row) => symbolOnTrip(trip, reel, count, top + row, strength));
        expect(rows(start)).toEqual([strip[30], strip[31], strip[0]]);
        expect(rows(0)).toEqual([strip[5], strip[6], strip[7]]);
        // The symbol above the window shows as the reel swings back.
        expect(symbolOnTrip({ ...trip, to: 0 }, reel, count, -1, strength)).toBe(strip[strip.length - 1]);
    });

    it.each(everySpin)("turn reel $reel one way until it is caught, without a jump, at $strength", (spin) => {
        const { strength, reel } = spin;
        const caught = catchTimes(count, strength)[reel];
        let last = symbolsLeft(reel, count, 0, strength);
        for (let ms = 5; ms < spinDuration(strength) * 1000; ms += 5) {
            const left = symbolsLeft(reel, count, ms / 1000, strength);
            if (ms / 1000 < caught) {
                expect(left).toBeLessThan(last);
            } else {
                // It never swings so far that another symbol seems to have won.
                expect(Math.abs(left)).toBeLessThan(0.45);
            }
            expect(Math.abs(last - left)).toBeLessThan(0.2);
            last = left;
        }
    });

    it("are caught from left to right", () => {
        for (const strength of STRENGTHS) {
            const caught = catchTimes(count, strength);
            expect(caught).toEqual([...new Set(caught)].sort((a, b) => a - b));
        }
    });

    it("turn faster and longer the harder the pull", () => {
        const spins = STRENGTHS.map((strength) => ({
            seconds: spinDuration(strength),
            symbols: symbolsLeft(count - 1, count, 0, strength),
        }));
        spins.slice(1).forEach(({ seconds, symbols }, index) => {
            expect(seconds).toBeGreaterThan(spins[index].seconds);
            expect(symbols).toBeGreaterThan(spins[index].symbols);
        });
    });
});
