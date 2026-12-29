import { buildFigure, FigureHands } from "../Skeleton";
import { distance } from "../Space";
import { sketchStanding, Stride, StrideState } from "../Walk";

const SECONDS = 1 / 60;
const HANDS: FigureHands = { left: { kind: "open" }, right: { kind: "open" } };
const STANDING: StrideState = { phase: 0, share: 0, run: 0, way: { x: 0, z: 1 } };

/** Everything about a walk straight ahead at one speed, once it is under way. */
function walkAt(speed: number) {
    const stride = new Stride();
    return Array.from({ length: 240 }, (_, frame) => {
        const place = { x: 0, z: frame * speed * SECONDS };
        const state = stride.step({ x: 0, z: speed * SECONDS }, SECONDS);
        return { place, sketch: sketchStanding(place, 0, state) };
    }).slice(120);
}

describe("a walk", () => {
    it.each([1.3, 2.2, 3.2])("does not slide over the floor at %d metres a second", (speed) => {
        const frames = walkAt(speed);
        const slips = frames.slice(1).flatMap(({ sketch }, index) => {
            const [now, before] = [sketch.leftFoot, frames[index].sketch.leftFoot];
            const isUnderHips = Math.abs(now.z - frames[index + 1].place.z) < 0.06;
            const isDown = now.y < 0.0851 && before.y < 0.0851;
            return isDown && isUnderHips ? [Math.abs(now.z - before.z) / SECONDS] : [];
        });
        expect(slips.length).toBeGreaterThan(3);
        expect(Math.max(...slips)).toBeLessThan(speed * 0.12);
    });

    it("moves the legs in turn, and each arm against its leg", () => {
        for (const { place, sketch } of walkAt(1.3)) {
            const [left, right] = [sketch.leftFoot.z - place.z, sketch.rightFoot.z - place.z];
            expect(left + right).toBeCloseTo(0, 6);
            if (Math.abs(left) > 0.05) {
                expect(Math.sign(sketch.leftHand.z - sketch.rightHand.z)).toBe(-Math.sign(left));
            }
        }
    });

    it("comes to rest with both feet side by side", () => {
        const stride = new Stride();
        for (let frame = 0; frame < 60; frame++) {
            stride.step({ x: 0.02, z: 0 }, SECONDS);
        }
        for (let frame = 0; frame < 120; frame++) {
            stride.step({ x: 0, z: 0 }, SECONDS);
        }
        const { leftFoot, rightFoot } = sketchStanding({ x: 0, z: 0 }, 0, stride.state);
        expect(Math.abs(leftFoot.z - rightFoot.z)).toBeLessThan(0.01);
    });

    it("keeps the feet together for somebody who asked for less motion", () => {
        const stride = new Stride(() => true);
        for (let frame = 0; frame < 30; frame++) {
            stride.step({ x: 0, z: 0.05 }, SECONDS);
        }
        expect(stride.state.share).toBe(0);
    });
});

describe("buildFigure", () => {
    it("stands on the floor, as tall as a person, with its feet where its eyes can see them", () => {
        const { parts, eyes } = buildFigure(sketchStanding({ x: 2, z: 3 }, 0, STANDING), 0, HANDS);
        const heights = parts.flatMap(({ from, to }) => [from.y, to.y]);
        expect(Math.min(...heights)).toBeGreaterThan(-0.01);
        expect(Math.max(...heights)).toBeLessThan(1.85);
        const seen = parts.filter(({ isNearEyes }) => !isNearEyes);
        expect(seen.filter(({ from, to }) => from.y < 0.1 && to.z > from.z + 0.2)).toHaveLength(2);
        expect(distance(eyes, { x: 2, y: 1.63, z: 3.12 })).toBeLessThan(0.08);
    });

    it("leaves out the fingers of somebody far away, and nothing else", () => {
        const sketch = sketchStanding({ x: 0, z: 0 }, 1, STANDING);
        const [near, far] = [true, false].map((hasFingers) => buildFigure(sketch, 1, HANDS, hasFingers).parts);
        expect(far.length).toBeLessThan(near.length / 1.4);
        far.forEach((part) => expect(near).toContainEqual(part));
    });
});
