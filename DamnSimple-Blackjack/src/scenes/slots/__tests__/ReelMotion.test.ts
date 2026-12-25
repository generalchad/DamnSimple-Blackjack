import { CLASSIC_SLOT, VIDEO_SLOT } from "../../../games/slots/rules/SlotMachines";
import { SPIN_DURATION, symbolOnTrip, symbolsLeft } from "../ReelMotion";

describe.each([CLASSIC_SLOT, VIDEO_SLOT])("the reels of $name", ({ reels }) => {
    const count = reels.length;
    const everyReel = reels.map((strip, reel) => [reel, strip] as const);

    it.each(everyReel)("start reel %i from what it shows and land it on the stop", (reel, strip) => {
        const trip = { strip, from: 30, to: 5 };
        const start = symbolsLeft(reel, count, 0);
        expect(Number.isInteger(start)).toBe(true);
        expect(symbolsLeft(reel, count, SPIN_DURATION)).toBe(0);
        const rows = (top: number) => [0, 1, 2].map((row) => symbolOnTrip(trip, reel, count, top + row));
        expect(rows(start)).toEqual([strip[30], strip[31], strip[0]]);
        expect(rows(0)).toEqual([strip[5], strip[6], strip[7]]);
        // The symbol above the window shows as the reel springs back.
        expect(symbolOnTrip({ ...trip, to: 0 }, reel, count, -1)).toBe(strip[strip.length - 1]);
    });

    it.each(everyReel)("only ever turn reel %i one way until it lands, without a jump", (reel) => {
        let last = symbolsLeft(reel, count, 0);
        for (let ms = 5; symbolsLeft(reel, count, ms / 1000) > 0.2; ms += 5) {
            const left = symbolsLeft(reel, count, ms / 1000);
            expect(left).toBeLessThan(last);
            expect(last - left).toBeLessThan(0.2);
            last = left;
        }
    });

    it("land from left to right", () => {
        const landings = reels.map((_strip, reel) => {
            let ms = 0;
            while (symbolsLeft(reel, count, ms / 1000) > 0) ms += 5;
            return ms;
        });
        expect(landings).toEqual([...new Set(landings)].sort((a, b) => a - b));
    });
});
