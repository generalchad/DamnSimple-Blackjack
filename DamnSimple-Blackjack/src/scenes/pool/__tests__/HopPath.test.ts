import { AMERICAN_TABLE } from "../../../games/pool/rules/PoolTable";
import type { BallPlaces, CueStroke } from "../../../games/pool/rules/PoolShot";
import { traceHop } from "../HopPath";

const STROKE: CueStroke = { aim: { x: 1, z: 0 }, power: 70, follow: 0, side: 0, raise: 5 };
const LINE: BallPlaces = [
    { x: -0.6, z: 0 },
    { x: -0.25, z: 0 },
    { x: 0.4, z: 0 },
];

describe("traceHop", () => {
    it("goes over the ball in the way, and ends at the one that the shot hits", () => {
        const { points, hit } = traceHop(AMERICAN_TABLE, LINE, STROKE);
        const above = points.filter(({ x }) => Math.abs(x - LINE[1]!.x) < 0.03);
        expect(above.length).toBeGreaterThan(0);
        above.forEach(({ height }) => expect(height).toBeGreaterThan(AMERICAN_TABLE.ballRadius));
        expect(hit?.ball).toBe(2);
        expect(hit?.push.x).toBeCloseTo(1, 3);
    });

    it("ends at the first ball when the shot is too soft to clear it", () => {
        expect(traceHop(AMERICAN_TABLE, LINE, { ...STROKE, power: 30 }).hit?.ball).toBe(1);
    });

    it("rolls on along the cloth after the last hop, and stops at the cushion", () => {
        const { points, hit } = traceHop(AMERICAN_TABLE, [{ x: 0.4, z: 0 }], { ...STROKE, power: 40 });
        expect(hit).toBeNull();
        expect(points.at(-1)!.height).toBe(0);
        expect(points.at(-1)!.x).toBeGreaterThan(1.1);
    });
});
