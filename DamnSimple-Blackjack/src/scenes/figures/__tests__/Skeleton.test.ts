import { buildFigure, FigureHands } from "../Skeleton";
import { distance } from "../Space";
import { sketchStanding } from "../Walk";

const HANDS: FigureHands = { left: { kind: "open" }, right: { kind: "open" } };

describe("buildFigure", () => {
    it("stands on the floor, as tall as a person, with its feet where its eyes can see them", () => {
        const { parts, eyes } = buildFigure(sketchStanding({ x: 2, z: 3 }, 0), 0, HANDS);
        const heights = parts.flatMap(({ from, to }) => [from.y, to.y]);
        expect(Math.min(...heights)).toBeGreaterThan(-0.01);
        expect(Math.max(...heights)).toBeLessThan(1.85);
        const seen = parts.filter(({ isNearEyes }) => !isNearEyes);
        expect(seen.filter(({ from, to }) => from.y < 0.1 && to.z > from.z + 0.2)).toHaveLength(2);
        expect(distance(eyes, { x: 2, y: 1.63, z: 3.12 })).toBeLessThan(0.08);
    });

    it("leaves out the fingers of somebody far away, and nothing else", () => {
        const sketch = sketchStanding({ x: 0, z: 0 }, 1);
        const [near, far] = [true, false].map((hasFingers) => buildFigure(sketch, 1, HANDS, hasFingers).parts);
        expect(far.length).toBeLessThan(near.length / 1.4);
        far.forEach((part) => expect(near).toContainEqual(part));
    });
});
