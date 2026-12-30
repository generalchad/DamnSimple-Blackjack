import { SIGN_SHAPES, SignOutline, SignShapeName, insetOutline, spreadAlong } from "../SignShapes";

const NAMES = Object.keys(SIGN_SHAPES) as SignShapeName[];
const [WIDTH, HEIGHT] = [2.7, 1.1];

const areaOf = (outline: SignOutline): number =>
    outline.reduce((sum, [x, y], index) => {
        const [nextX, nextY] = outline[(index + 1) % outline.length];
        return sum + (x * nextY - nextX * y) / 2;
    }, 0);
const reach = (outline: SignOutline, axis: 0 | 1): number[] => {
    const all = outline.map((point) => point[axis]);
    return [Math.min(...all), Math.max(...all)];
};

describe.each(NAMES)("a %s sign", (name) => {
    const outline = SIGN_SHAPES[name](WIDTH, HEIGHT);

    it("is as wide and high as it was asked to be", () => {
        const [[left, right], [low, high]] = [reach(outline, 0), reach(outline, 1)];
        expect(right - left).toBeCloseTo(WIDTH, 1);
        expect(high - low).toBeCloseTo(HEIGHT, 1);
        expect(left + right).toBeCloseTo(0, 5);
    });

    it("runs counterclockwise round most of that room", () => {
        expect(areaOf(outline)).toBeGreaterThan(WIDTH * HEIGHT * 0.6);
    });

    it("has room inside for a row of bulbs, evenly spread", () => {
        const inner = insetOutline(outline, 0.08);
        expect(areaOf(inner)).toBeLessThan(areaOf(outline));
        expect(areaOf(inner)).toBeGreaterThan(areaOf(outline) * 0.6);
        const bulbs = spreadAlong(inner, 0.13, 3);
        expect(bulbs.length % 3).toBe(0);
        for (const [x, y] of bulbs) {
            expect(Math.abs(x)).toBeLessThan(WIDTH / 2);
            expect(Math.abs(y)).toBeLessThan(HEIGHT / 2);
        }
        bulbs.forEach(([x, y], index) => {
            const [nextX, nextY] = bulbs[(index + 1) % bulbs.length];
            expect(Math.hypot(nextX - x, nextY - y)).toBeLessThan(0.15);
        });
    });
});
