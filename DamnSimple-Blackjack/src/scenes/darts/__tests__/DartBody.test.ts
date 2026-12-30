import { blendDartBodies, DartBody, readDartBody, writeDartBody } from "../DartBody";

const BODY: DartBody = {
    isAtLine: true,
    place: { x: -0.321, z: 2.401 },
    heading: -3.1,
    aim: { right: -104, up: 37 },
    draw: 0.7,
};

describe("DartBody", () => {
    it("comes back as it was sent, in whole numbers", () => {
        const sent = writeDartBody(BODY);
        expect(sent.every(Number.isSafeInteger)).toBe(true);
        expect(readDartBody(JSON.parse(JSON.stringify(sent)))).toEqual(BODY);
    });

    it.each([
        ["nothing", []],
        ["too many numbers", [...writeDartBody(BODY), 0]],
        ["a stance that there is not", [2, 0, 2000, 0, 0, 0, 0]],
        ["somebody far away", [0, 20_000, 0, 0, 0, 0, 0]],
        ["an aim beside the wall", [0, 0, 0, 0, 900, 0, 0]],
        ["an arm drawn back too far", [0, 0, 0, 0, 0, 0, 101]],
    ])("refuses %s", (_, numbers) => {
        expect(readDartBody(numbers)).toBeNull();
    });

    it("turns the short way round between two bodies", () => {
        const half = blendDartBodies(BODY, { ...BODY, heading: 3.1, draw: 0.1 }, 0.5);
        expect(Math.cos(half.heading)).toBeLessThan(-0.999);
        expect(half.draw).toBeCloseTo(0.4, 9);
    });
});
