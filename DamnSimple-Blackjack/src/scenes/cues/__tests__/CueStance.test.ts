import { headingVector } from "../../../casino/floor/FloorGeometry";
import { behindBall, CueTable, footingOf, stanceFor } from "../CueStance";
import { awayFrom, NEAREST_FEET } from "../TableWalk";

const TABLE: CueTable = {
    edge: { halfLength: 1.43, halfWidth: 0.795 },
    bed: { halfLength: 1.27, halfWidth: 0.635 },
    railHeight: 0.045,
};
const ballAt = (x: number, z: number) => ({ position: { x, z }, radius: 0.0286 });

describe("stanceFor", () => {
    it("stands a comfortable way behind a ball that is near the rail", () => {
        const { feet, place, support } = stanceFor(TABLE, ballAt(0, 0.4), { x: 0, z: -1 }, []);
        expect(feet.z).toBeCloseTo(1.55, 6);
        expect(place.x).toBeCloseTo(0, 9);
        expect(support).toBe("floor");
    });

    it("takes the rest for a ball in the middle of the long way", () => {
        const { feet, support } = stanceFor(TABLE, ballAt(0.6, 0), { x: 1, z: 0 }, []);
        expect(support).toBe("rest");
        expect(feet.x).toBeCloseTo(-TABLE.edge.halfLength - NEAREST_FEET, 5);
    });

    it("leans in from the side for a shot along the rail", () => {
        const { feet, place, support } = stanceFor(TABLE, ballAt(0.8, 0.58), { x: 1, z: 0 }, []);
        expect(support).toBe("floor");
        expect(feet.z).toBeGreaterThan(TABLE.edge.halfWidth);
        expect(place.x).toBeLessThan(-TABLE.edge.halfLength);
    });

    it("puts a leg on the rail for a ball that is a little too far away, and takes the rest only beyond that", () => {
        const supports = [-0.4, 0, 0.4].map((x) => stanceFor(TABLE, ballAt(x, 0), { x: 1, z: 0 }, []).support);
        expect(supports).toEqual(["floor", "rail", "rest"]);
    });

    it("stands to the left of the cue, or to its right where the table is in the way", () => {
        const way = { x: 1, z: 0 };
        const asideAt = (z: number): number => {
            const ball = ballAt(0.8, z);
            return footingOf(stanceFor(TABLE, ball, way, []).feet, ball.position, way).aside;
        };
        expect(asideAt(0.58)).toBeLessThan(-0.2);
        expect(asideAt(-0.58)).toBeGreaterThan(0.2);
    });

    it("never stands on the table, and the cue points from the place at the ball", () => {
        for (const [x, z] of [
            [0, 0],
            [1.2, 0.6],
            [-1.24, -0.2],
            [0.5, -0.6],
        ]) {
            for (let turn = 0; turn < 2 * Math.PI; turn += 0.17) {
                const way = headingVector(turn);
                const { feet, place } = stanceFor(TABLE, ballAt(x, z), way, []);
                expect(awayFrom(TABLE.edge, feet).gap).toBeGreaterThan(NEAREST_FEET - 1e-6);
                const off = { x: x - place.x, z: z - place.z };
                expect(Math.abs(off.x * way.z - off.z * way.x)).toBeLessThan(1e-3);
            }
        }
    });

    it("raises the cue as far as the player wants, but never lays it flatter than it has to be", () => {
        const way = { x: 0, z: -1 };
        expect(stanceFor(TABLE, ballAt(0, 0), way, [], 0.7).slope).toBe(0.7);
        const atRail = stanceFor(TABLE, ballAt(0, 0.6), way, []);
        expect(stanceFor(TABLE, ballAt(0, 0.6), way, [], 0.1)).toEqual(atRail);
    });

    it("raises the cue over the rail and over a ball behind the one it hits", () => {
        const way = { x: 0, z: -1 };
        const open = stanceFor(TABLE, ballAt(0, 0), way, []).slope;
        const atRail = stanceFor(TABLE, ballAt(0, 0.6), way, []).slope;
        const behind = ballAt(0, 0.1);
        const overBall = stanceFor(TABLE, ballAt(0, 0), way, [behind, null]).slope;
        expect(open).toBeLessThan(0.08);
        expect(atRail).toBeGreaterThan(0.25);
        expect(overBall).toBeGreaterThan(open * 3);
        expect(stanceFor(TABLE, ballAt(0, 0), way, [ballAt(0, -0.1), ballAt(0.2, 0.1)]).slope).toBe(open);
    });

    it("finds places on the line behind the ball", () => {
        expect(behindBall({ x: 1, z: 1 }, { x: 1, z: 0 }, 0.5)).toEqual({ x: 0.5, z: 1 });
    });
});
