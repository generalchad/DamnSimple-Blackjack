import { CueStroke } from "../CueStroke";

const WHOLE = 200;
const FRAME_MS = 16;

/** Pulls back by a share, waits, and pushes through at a speed in whole pulls a second. */
function strike(pull: number, speed: number, waitMs = 200): number | null {
    const stroke = new CueStroke();
    let timeMs = 1000;
    stroke.begin(500, WHOLE, timeMs);
    for (let share = 0; share <= 1; share += 0.1) {
        stroke.follow(500 + pull * WHOLE * share, (timeMs += FRAME_MS));
    }
    timeMs += waitMs;
    for (let at = pull; at > -0.5;) {
        at -= (speed * FRAME_MS) / 1000;
        const power = stroke.follow(500 + at * WHOLE, (timeMs += FRAME_MS));
        if (power !== null) {
            return power;
        }
    }
    return null;
}

describe("CueStroke", () => {
    it("follows the hand back", () => {
        const stroke = new CueStroke();
        stroke.begin(100, WHOLE, 0);
        expect(stroke.follow(150, 16)).toBeNull();
        expect(stroke.pull).toBeCloseTo(0.25, 9);
        stroke.follow(900, 32);
        expect(stroke.pull).toBe(1);
    });

    it("hits harder the faster the push is", () => {
        const powers = [0.4, 1, 2.5, 5, 9].map((speed) => strike(0.8, speed)!);
        expect([...powers].sort((a, b) => a - b)).toEqual(powers);
        expect(powers[0]).toBeLessThan(20);
        expect(powers[4]).toBeGreaterThan(95);
    });

    it("does not count a wait at the back as part of the push", () => {
        expect(Math.abs(strike(0.6, 5, 2_000)! - strike(0.6, 5, 0)!)).toBeLessThan(6);
    });

    it("knows a push that is all in one step for a quick one, also after a wait", () => {
        const stroke = new CueStroke();
        stroke.begin(0, WHOLE, 0);
        stroke.follow(WHOLE * 0.8, 200);
        expect(stroke.follow(-WHOLE * 0.1, 1_500)).toBeGreaterThan(90);
    });

    it("cannot hit hard after a short way back", () => {
        expect(strike(0.1, 12)).toBeLessThan(50);
        expect(strike(0.6, 12)).toBe(100);
    });

    it("only touches the ball when it comes forward slowly, or was not pulled back", () => {
        expect(strike(0.3, 0.08)).toBeNull();
        const stroke = new CueStroke();
        stroke.begin(100, WHOLE, 0);
        expect(stroke.follow(60, 16)).toBeNull();
        // The next pull starts from where the hand is now.
        stroke.follow(110, 32);
        expect(stroke.pull).toBeCloseTo(0.25, 9);
    });
});
