import { gatherPace, gatherSpeed } from "../Momentum";

const FRAME = 1 / 60;
const FULL = { x: 0, z: 3.2 };
const REST = { x: 0, z: 0 };

function secondsTo(from: typeof FULL, wanted: typeof FULL): number {
    let [speed, seconds] = [from, 0];
    while (speed !== wanted && seconds < 5) {
        speed = gatherSpeed(speed, wanted, FRAME);
        seconds += FRAME;
    }
    return seconds;
}

it("takes a moment to reach full speed, and a shorter one to stop", () => {
    expect(secondsTo(REST, FULL)).toBeGreaterThan(0.4);
    expect(secondsTo(REST, FULL)).toBeLessThan(0.6);
    expect(secondsTo(FULL, REST)).toBeGreaterThan(0.25);
    expect(secondsTo(FULL, REST)).toBeLessThan(secondsTo(REST, FULL));
});

it("goes on the old way for a moment when somebody turns round", () => {
    const turned = gatherSpeed(FULL, { x: 3.2, z: 0 }, FRAME);
    expect(turned.z).toBeGreaterThan(3);
    expect(turned.x).toBeGreaterThan(0);
});

it("comes to the same speed whatever the length of a frame", () => {
    const steps = (frames: number, seconds: number) =>
        Array.from({ length: frames }).reduce<typeof FULL>((speed) => gatherSpeed(speed, FULL, seconds), REST);
    expect(steps(20, 0.01).z).toBeCloseTo(steps(4, 0.05).z, 9);
});

it("slows down at once on a route, which already slows before its end", () => {
    expect(gatherPace(3, 1, FRAME)).toBe(1);
    expect(gatherPace(0, 3, 0.1)).toBeCloseTo(0.65);
});
