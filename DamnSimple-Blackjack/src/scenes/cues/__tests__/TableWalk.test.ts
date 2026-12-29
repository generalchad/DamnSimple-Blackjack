import { awayFrom, FARTHEST_FEET, NEAREST_FEET, routeRound, standNear, walkBy, walkRound } from "../TableWalk";

const TABLE = { halfLength: 1.43, halfWidth: 0.795 };
const gapOf = (place: { x: number; z: number }) => awayFrom(TABLE, place).gap;

describe("TableWalk", () => {
    it("measures how far a place is from the sides and the corners", () => {
        expect(awayFrom(TABLE, { x: 0, z: 1.795 })).toEqual({ x: 0, z: 1, gap: expect.closeTo(1, 9) });
        expect(gapOf({ x: 1.73, z: 1.195 })).toBeCloseTo(0.5, 9);
        expect(gapOf({ x: 0, z: 0 })).toBeCloseTo(-0.795, 9);
    });

    it("keeps feet off the table and near enough to it", () => {
        for (const place of [
            { x: 0.2, z: 0.1 },
            { x: -1.5, z: -0.9 },
            { x: 9, z: 4 },
        ]) {
            const gap = gapOf(standNear(TABLE, place));
            expect(gap).toBeGreaterThanOrEqual(NEAREST_FEET - 1e-9);
            expect(gap).toBeLessThanOrEqual(FARTHEST_FEET + 1e-9);
        }
    });

    it("slides along the table instead of walking onto it", () => {
        const end = walkBy(TABLE, { x: 0, z: 1.1 }, { x: 0.6, z: -0.6 });
        expect(end.x).toBeCloseTo(0.6, 6);
        expect(gapOf(end)).toBeCloseTo(NEAREST_FEET, 6);
    });

    it("circles the whole table at the same distance and comes back", () => {
        const start = { x: 0, z: 1.4 };
        const gap = gapOf(start);
        // The way round: the sides, and one circle for the four corners.
        const round = 4 * (TABLE.halfLength + TABLE.halfWidth) + 2 * Math.PI * gap;
        const end = walkRound(TABLE, start, round);
        expect(Math.hypot(end.x - start.x, end.z - start.z)).toBeLessThan(0.05);
        expect(gapOf(walkRound(TABLE, start, 2.7))).toBeCloseTo(gap, 6);
    });

    it("circles to the right of somebody who faces the table", () => {
        // At +Z they look along -Z, so their right is towards -X.
        expect(walkRound(TABLE, { x: 0, z: 1.1 }, 0.3).x).toBeLessThan(-0.29);
        expect(walkRound(TABLE, { x: 0, z: 1.1 }, -0.3).x).toBeGreaterThan(0.29);
    });

    it("walks straight when nothing is in the way", () => {
        expect(routeRound(TABLE, { x: -1, z: 1.2 }, { x: 1, z: 1.3 })).toEqual([{ x: 1, z: 1.3 }]);
    });

    it("walks round the nearer end to the other side", () => {
        const route = routeRound(TABLE, { x: 0.9, z: 1.2 }, { x: 0.9, z: -1.2 });
        expect(route.length).toBe(3);
        expect(route[0].x).toBeGreaterThan(TABLE.halfLength);
        expect(route.at(-1)).toEqual({ x: 0.9, z: -1.2 });
    });

    it("never crosses the table on any way round it", () => {
        const places = Array.from({ length: 24 }, (_, index) => walkRound(TABLE, { x: 0, z: 1.02 }, index * 0.45));
        for (const from of places) {
            for (const to of places) {
                const route = [from, ...routeRound(TABLE, from, to)];
                for (let leg = 1; leg < route.length; leg++) {
                    for (let share = 0; share <= 1; share += 0.05) {
                        const x = route[leg - 1].x + (route[leg].x - route[leg - 1].x) * share;
                        const z = route[leg - 1].z + (route[leg].z - route[leg - 1].z) * share;
                        expect(gapOf({ x, z })).toBeGreaterThan(NEAREST_FEET * 0.6);
                    }
                }
            }
        }
    });
});
