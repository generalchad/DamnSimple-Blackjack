import { HandlePull } from "../HandlePull";

const FRAME = 1 / 60;

describe("the handle of a slot machine", () => {
    let trips: number[];
    let handle: HandlePull;

    beforeEach(() => {
        trips = [];
        handle = new HandlePull((strength) => trips.push(strength));
    });

    const run = (seconds: number, wanted?: (share: number) => number): void => {
        const frames = Math.round(seconds / FRAME);
        for (let frame = 1; frame <= frames; frame++) {
            if (wanted !== undefined) {
                handle.pull(wanted(frame / frames));
            }
            handle.step(FRAME);
        }
    };

    it("lets the wheels go once for each pull, harder for a quick one", () => {
        run(1.2, (share) => share);
        run(0.5, () => 1);
        handle.letGo();
        run(2);
        run(0.12, (share) => share);
        run(0.3, () => 1);
        expect(trips).toHaveLength(2);
        expect(trips[1]).toBeGreaterThan(trips[0] + 0.2);
        for (const strength of trips) {
            expect(strength).toBeGreaterThanOrEqual(0);
            expect(strength).toBeLessThanOrEqual(1);
        }
    });

    it("does nothing for half a pull, and springs back up", () => {
        run(0.4, (share) => share * 0.6);
        handle.letGo();
        run(2);
        expect(trips).toEqual([]);
        expect(handle.way).toBe(0);
    });

    it("can be pulled by a button, and that never adds to a hand's own pull", () => {
        handle.pullByItself();
        expect(handle.isHeld).toBe(true);
        run(1);
        expect(trips).toHaveLength(1);
        expect(handle.isHeld).toBe(false);
        handle.pull(0.2);
        handle.pullByItself();
        run(1, () => 0.2);
        expect(trips).toHaveLength(1);
    });

    it("never goes past either end by much", () => {
        run(0.1, () => 1);
        handle.letGo();
        for (let frame = 0; frame < 120; frame++) {
            handle.step(FRAME);
            expect(handle.way).toBeGreaterThan(-0.4);
            expect(handle.way).toBeLessThanOrEqual(1);
        }
    });
});
