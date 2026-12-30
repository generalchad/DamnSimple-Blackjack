import { TOUCH_SLOT } from "../../../games/slots/rules/SlotMachines";
import { evaluateStops } from "../../../games/slots/rules/SlotSpin";
import { planSpin, touchSymbolAt, touchSymbolsLeft } from "../TouchMotion";
import { countedCents, showOfWin } from "../WinShow";

const { reels } = TOUCH_SLOT;
/** Stops that show a moon on the reels asked for, and none on the others. */
const moonsOn = (...wanted: number[]): number[] =>
    reels.map((reel, index) => {
        const stop = (reel.indexOf("moon") + reel.length - 1) % reel.length;
        return wanted.includes(index) ? stop : (stop + 10) % reel.length;
    });
const planFor = (stops: readonly number[]) => planSpin(TOUCH_SLOT, evaluateStops(TOUCH_SLOT, 1, stops));

describe("the reels of the touch screen", () => {
    it("land from left to right", () => {
        const { lands, seconds, isTense } = planFor(moonsOn());
        expect(lands).toEqual([...lands].sort((a, b) => a - b));
        expect(seconds).toBeGreaterThan(lands[4]);
        expect(isTense).toEqual([false, false, false, false, false]);
    });

    it("keep a player waiting who may be about to win free spins", () => {
        expect(planFor(moonsOn(0, 2)).isTense).toEqual([false, false, false, true, true]);
        expect(planFor(moonsOn(0, 1, 2)).isTense).toEqual([false, false, true, true, true]);
        expect(planFor(moonsOn(0, 4)).isTense).toEqual([false, false, false, false, false]);
        expect(planFor(moonsOn(0, 1)).seconds).toBeGreaterThan(planFor(moonsOn(0)).seconds + 3);
    });

    it("set off from the stops that show and land on the drawn ones", () => {
        const { lands } = planFor(moonsOn(0, 1));
        reels.forEach((strip, reel) => {
            const start = touchSymbolsLeft(lands[reel], 0);
            expect(Number.isInteger(start)).toBe(true);
            const rows = (top: number) => [0, 1, 2].map((row) => touchSymbolAt(strip, 34, 7, lands[reel], top + row));
            expect(rows(start)).toEqual([strip[34], strip[35], strip[0]]);
            expect(rows(touchSymbolsLeft(lands[reel], lands[reel] + 0.3))).toEqual([strip[7], strip[8], strip[9]]);
        });
    });

    it("move without a jump", () => {
        for (const lands of [0.75, 1.55, 6]) {
            let last = touchSymbolsLeft(lands, 0);
            for (let ms = 5; ms < (lands + 0.4) * 1000; ms += 5) {
                const left = touchSymbolsLeft(lands, ms / 1000);
                expect(Math.abs(left - last)).toBeLessThan(0.2);
                last = left;
            }
            expect(last).toBe(0);
        }
    });
});

describe("the show for a win", () => {
    it.each([
        [0, null],
        [50, null],
        [999, null],
        [1_000, "Big Win"],
        [2_500, "Huge Win"],
        [6_000, "Cosmic Win"],
    ])("calls %i cents on a stake of one chip %p", (cents, title) => {
        expect(showOfWin(cents, 100)?.title ?? null).toBe(title);
    });

    it("counts up to the exact amount and never past it", () => {
        const show = showOfWin(12_345, 100)!;
        let last = 0;
        for (let seconds = 0; seconds < show.seconds; seconds += 0.05) {
            const cents = countedCents(12_345, show, seconds);
            expect(cents).toBeGreaterThanOrEqual(last);
            expect(cents).toBeLessThanOrEqual(12_345);
            last = cents;
        }
        expect(last).toBe(12_345);
        expect(showOfWin(0, 100)).toBeNull();
    });
});
