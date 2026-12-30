import { BodyTrail } from "../../figures/BodyTrail";
import { blendBodies, CueBody, readBody, turnTo, writeBody } from "../CueBody";

const BODY: CueBody = {
    posture: "down",
    place: { x: -1.234, z: 0.987 },
    heading: -2.5,
    pull: 0.42,
    tip: { right: -2, up: 1, raise: 4 },
    ball: { x: 0.5, z: -0.25 },
};

describe("CueBody", () => {
    it("comes back as it was sent", () => {
        for (const body of [BODY, { ...BODY, posture: "carry", ball: null, heading: 1 } as const]) {
            const read = readBody(JSON.parse(JSON.stringify(writeBody(body))))!;
            expect(read).toEqual({
                ...body,
                place: { x: expect.closeTo(body.place.x, 3), z: expect.closeTo(body.place.z, 3) },
                heading: expect.closeTo(body.heading, 3),
                pull: expect.closeTo(body.pull, 2),
            });
        }
    });

    it("sends whole numbers only", () => {
        expect(writeBody({ ...BODY, heading: 700.123 }).every(Number.isSafeInteger)).toBe(true);
    });

    it.each([
        ["nothing", []],
        ["too few numbers", [0, 0, 0]],
        ["an unknown posture", [9, 0, 0, 0, 0, 0, 0]],
        ["a place outside", [0, 99_000, 0, 0, 0, 0, 0]],
        ["a cue that is pulled too far", [2, 0, 0, 0, 900, 0, 0]],
        ["a tip off the ball", [2, 0, 0, 0, 0, 8, 0]],
        ["a ball outside", [2, 0, 0, 0, 0, 0, 0, 99_000, 0]],
    ])("refuses %s", (_, numbers) => {
        expect(readBody(numbers)).toBeNull();
    });

    it("turns the short way round", () => {
        expect(turnTo(3, -3)).toBeCloseTo(2 * Math.PI - 6, 9);
        expect(turnTo(0.2, 0.5)).toBeCloseTo(0.3, 9);
    });
});

describe("BodyTrail", () => {
    const at = (x: number): CueBody => ({ ...BODY, place: { x, z: 0 } });

    it("moves smoothly from one pose to the next", () => {
        const trail = new BodyTrail(blendBodies);
        expect(trail.at(0)).toBeNull();
        trail.add(at(0), 1000);
        trail.add(at(1), 1250);
        expect(trail.at(1000)!.place.x).toBe(0);
        const xs = [1330, 1400, 1500, 1560].map((timeMs) => trail.at(timeMs)!.place.x);
        expect([...xs].sort((a, b) => a - b)).toEqual(xs);
        expect(xs[0]).toBeGreaterThan(0);
        expect(trail.at(9000)!.place.x).toBe(1);
    });

    it("does not creep through a long time in which nothing was sent", () => {
        const trail = new BodyTrail(blendBodies);
        trail.add(at(0), 1000);
        trail.add(at(1), 9000);
        expect(trail.at(8900)!.place.x).toBe(0);
        expect(trail.at(9320)!.place.x).toBe(1);
    });
});
