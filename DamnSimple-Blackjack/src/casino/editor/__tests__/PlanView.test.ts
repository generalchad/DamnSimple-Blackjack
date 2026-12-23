import { panned, toMap, viewOfAll, zoomed } from "../PlanView";

const SIZE = { width: 800, height: 600 };
const FLOOR = { minX: -20, maxX: 20, minZ: -12, maxZ: 16 };
const ALL = viewOfAll(FLOOR, SIZE);

describe("the plan's view", () => {
    it("fits the whole floor, with north up", () => {
        const topLeft = toMap(ALL, SIZE, { left: 0, top: 0 });
        const bottomRight = toMap(ALL, SIZE, { left: 800, top: 600 });
        expect(topLeft.x).toBeLessThan(FLOOR.minX);
        expect(topLeft.z).toBeGreaterThan(FLOOR.maxZ);
        expect(bottomRight.x).toBeGreaterThan(FLOOR.maxX);
        expect(bottomRight.z).toBeLessThan(FLOOR.minZ);
    });

    it("moves with a drag", () => {
        const grabbed = toMap(ALL, SIZE, { left: 300, top: 200 });
        const after = toMap(panned(ALL, 50, -30), SIZE, { left: 350, top: 170 });
        expect(after.x).toBeCloseTo(grabbed.x, 9);
        expect(after.z).toBeCloseTo(grabbed.z, 9);
    });

    it("zooms round the pointer, and only so far", () => {
        const pointer = { left: 620, top: 90 };
        const before = toMap(ALL, SIZE, pointer);
        let view = ALL;
        for (const factor of [2, 2, 2, 2, 2, 0.1]) {
            view = zoomed(view, SIZE, factor, pointer);
            const after = toMap(view, SIZE, pointer);
            expect(after.x).toBeCloseTo(before.x, 9);
            expect(after.z).toBeCloseTo(before.z, 9);
        }
        expect(zoomed(ALL, SIZE, 1e9, pointer).scale).toBeLessThan(1_000);
        expect(zoomed(ALL, SIZE, 1e-9, pointer).scale).toBeGreaterThan(1);
    });

    it("still shows something for a floor with nothing on it", () => {
        const view = viewOfAll({ minX: 0, maxX: 0, minZ: 0, maxZ: 0 }, SIZE);
        expect(Number.isFinite(view.scale)).toBe(true);
    });
});
