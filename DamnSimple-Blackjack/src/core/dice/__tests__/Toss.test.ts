import { FARTHEST_TOSS_DIRECTION, followHand, HandPoint, HARDEST_TOSS, readFlick } from "../Toss";

/** A hand that moves at a steady speed, in units a second, seen every `everyMs`. */
function flick(right: number, away: number, everyMs = 8, forMs = 160): HandPoint[] {
    const count = Math.round(forMs / everyMs);
    return Array.from({ length: count + 1 }, (_, i) => {
        const timeMs = i * everyMs;
        return { right: (right * timeMs) / 1000, away: (away * timeMs) / 1000, timeMs };
    });
}

const letGo = (points: readonly HandPoint[], afterMs = 4) =>
    readFlick(points, points[points.length - 1].timeMs + afterMs);

describe("a flick of the hand", () => {
    it("throws straight ahead, and harder the faster it is", () => {
        const strengths = [6, 9, 13, 19, 40, 400].map((speed) => letGo(flick(0, speed)));
        expect(strengths.map((toss) => toss?.direction)).toEqual([0, 0, 0, 0, 0, 0]);
        const values = strengths.map((toss) => toss!.strength);
        expect(values).toEqual([...values].sort((a, b) => a - b));
        expect(values[0]).toBe(1);
        expect(new Set(values).size).toBe(HARDEST_TOSS);
        expect(Math.max(...values)).toBe(HARDEST_TOSS);
    });

    it("throws to the side that the hand went, evenly on both sides", () => {
        const directions = [-20, -10, -5, 0, 5, 10, 20].map((right) => letGo(flick(right, 10))!.direction);
        expect(directions).toEqual([-4, -3, -2, 0, 2, 3, 4]);
        expect(directions.every((direction) => Math.abs(direction) <= FARTHEST_TOSS_DIRECTION)).toBe(true);
        expect(Object.is(letGo(flick(-0.01, 10))!.direction, 0)).toBe(true);
    });

    it.each([
        ["sideways", flick(20, 0)],
        ["back toward the player", flick(0, -20)],
        ["too slow", flick(0, 3)],
        ["not at all", flick(0, 0)],
        ["with a tremble", flick(0, 20, 4, 8)],
        ["with a tap", [{ right: 0, away: 0, timeMs: 0 }]],
    ])("throws nothing when the hand moves %s", (_how, points) => {
        expect(letGo(points)).toBeNull();
    });

    it("throws nothing when the hand stopped before it let go", () => {
        expect(letGo(flick(0, 20), 150)).toBeNull();
    });

    it("reads the same throw on a slow screen, and forgets the shaking before it", () => {
        const quick = letGo(flick(4, 14, 4));
        expect(letGo(flick(4, 14, 33))).toEqual(quick);
        const shaken = [
            ...flick(-30, -20).map((point) => ({ ...point, timeMs: point.timeMs - 400 })),
            ...flick(4, 14, 4),
        ].reduce<readonly HandPoint[]>(followHand, []);
        expect(shaken.length).toBeLessThan(40);
        expect(letGo(shaken)).toEqual(quick);
    });
});
