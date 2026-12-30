import { WALK_SPEED } from "../FloorWalker";
import { VisitorPlace, VisitorWalk } from "../VisitorWalk";

const SECONDS = 1 / 60;
const at = (z: number, heading = 0): VisitorPlace => ({ point: { x: 0, z }, heading });

describe("VisitorWalk", () => {
    it("moves evenly although news comes only now and then", () => {
        const walk = new VisitorWalk(at(0));
        const steps: number[] = [];
        let last = 0;
        for (let frame = 0; frame < 240; frame++) {
            // Their page says where they are every 15 frames.
            const known = Math.floor(frame / 15) * 15 * SECONDS * WALK_SPEED;
            const { z } = walk.step(at(known), SECONDS).point;
            steps.push((z - last) / SECONDS);
            last = z;
        }
        const usual = steps.slice(100);
        expect(Math.min(...usual)).toBeGreaterThan(WALK_SPEED * 0.7);
        expect(Math.max(...usual)).toBeLessThan(WALK_SPEED * 1.3);
    });

    it("arrives and stays, and turns the short way round", () => {
        const walk = new VisitorWalk(at(0, 3));
        let place = at(0);
        for (let frame = 0; frame < 240; frame++) {
            place = walk.step(at(2, -3), SECONDS);
            expect(place.heading).toBeGreaterThan(2.99);
        }
        expect(place.point.z).toBeCloseTo(2, 1);
        expect(place.heading).toBeCloseTo(2 * Math.PI - 3, 2);
    });

    it("is there at once after a jump over the floor map, and for somebody who asked for less motion", () => {
        expect(new VisitorWalk(at(0)).step(at(30), SECONDS)).toEqual(at(30));
        expect(new VisitorWalk(at(0), () => true).step(at(1), SECONDS)).toEqual(at(1));
    });
});
