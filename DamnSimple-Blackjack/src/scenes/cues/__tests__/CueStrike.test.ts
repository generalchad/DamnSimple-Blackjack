import { CueStrike } from "../CueStrike";

const FRAME = 1 / 60;

/** Runs a strike until something is true, and returns how long that took and how far the cue was pulled back. */
function run(strike: CueStrike, isDown: boolean, until: () => boolean): { seconds: number; farthest: number } {
    let [seconds, farthest] = [0, 0];
    while (!until()) {
        strike.step(FRAME, isDown);
        seconds += FRAME;
        farthest = Math.max(farthest, strike.pull);
        if (seconds > 10) {
            throw new Error("The strike never got there.");
        }
    }
    return { seconds, farthest };
}

describe("CueStrike", () => {
    it("pulls back, hits, goes through the ball and then lets the player stand up", () => {
        const strike = new CueStrike(50, 0, false);
        const { seconds, farthest } = run(strike, true, () => strike.hasHit);
        expect(farthest).toBeGreaterThan(0.5);
        expect(seconds).toBeLessThan(1.2);
        expect(strike.isOver).toBe(false);
        run(strike, true, () => strike.isOver);
        expect(strike.pull).toBeLessThan(-0.1);
    });

    it("pulls back farther for a harder shot", () => {
        const [soft, hard] = [10, 100].map((power) => {
            const strike = new CueStrike(power, 0, false);
            return run(strike, true, () => strike.hasHit).farthest;
        });
        expect(hard).toBeGreaterThan(soft * 2);
        expect(hard).toBeLessThanOrEqual(1);
    });

    it("waits for a player who is still on their way, but not for ever", () => {
        const strike = new CueStrike(50, 0, false);
        for (let time = 0; time < 1.5; time += FRAME) {
            strike.step(FRAME, false);
        }
        expect(strike.pull).toBe(0);
        run(strike, false, () => strike.hasHit);
    });

    it("goes on from where a hand has pulled the cue already", () => {
        const strike = new CueStrike(20, 0.9, false);
        strike.step(FRAME, true);
        expect(strike.pull).toBeCloseTo(0.9, 1);
    });

    it("hits at once after a push by hand, and counts the time from then", () => {
        const strike = new CueStrike(50, 0, true);
        expect(strike.hasHit).toBe(true);
        strike.step(0.25, false);
        expect(strike.sinceHit).toBeCloseTo(0.25, 9);
    });
});
