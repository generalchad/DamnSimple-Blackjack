import { swayAt } from "../../HandSway";
import { aimMark, followHand, HandMark, readThrow } from "../DartHand";

/** A hand that aims for a while, and then moves for a tenth of a second. */
function throwBy(right: number, up: number): { trail: readonly HandMark[]; at: number } {
    const aimed: HandMark[] = [0, 100, 200, 300].map((timeMs) => ({ x: 0.5, y: 0.6, timeMs }));
    const flick = [20, 40, 60, 80, 100].map((ms) => ({
        x: 0.5 + (right * ms) / 100,
        y: 0.6 - (up * ms) / 100,
        timeMs: 300 + ms,
    }));
    return { trail: [...aimed, ...flick].reduce<readonly HandMark[]>(followHand, []), at: 400 };
}

describe("throwing a dart by hand", () => {
    it("goes where the hand aimed after a straight flick at a good speed", () => {
        const { trail, at } = throwBy(0, 0.15);
        expect(readThrow(trail, at)).toEqual({ right: 0, up: 0 });
        expect(aimMark(trail)).toMatchObject({ x: 0.5, y: 0.6 });
    });

    it("misses to the side that the hand slants to", () => {
        const right = throwBy(0.05, 0.15);
        const left = throwBy(-0.05, 0.15);
        expect(readThrow(right.trail, right.at)!.right).toBeGreaterThan(5);
        expect(readThrow(left.trail, left.at)!.right).toBeLessThan(-5);
    });

    it("lands low after a weak flick, and high after a hard one", () => {
        const weak = throwBy(0, 0.065);
        const hard = throwBy(0, 0.45);
        expect(readThrow(weak.trail, weak.at)!.up).toBeLessThan(0);
        expect(readThrow(hard.trail, hard.at)!.up).toBeGreaterThan(0);
    });

    it("throws nothing when the hand stops, or moves down", () => {
        const { trail, at } = throwBy(0, 0.15);
        expect(readThrow(trail, at + 500)).toBeNull();
        const down = throwBy(0, -0.15);
        expect(readThrow(down.trail, down.at)).toBeNull();
    });

    it("sways within its reach", () => {
        for (let seconds = 0; seconds < 30; seconds += 0.1) {
            const { right, up } = swayAt(seconds, 20);
            expect(Math.max(Math.abs(right), Math.abs(up))).toBeLessThanOrEqual(20);
        }
    });
});
