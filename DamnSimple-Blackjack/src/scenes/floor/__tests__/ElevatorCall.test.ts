import { carCorners, pressPoint } from "../../../casino/floor/CarPanel";
import { CASINO_LEVELS, elevatorDoor } from "../../../casino/floor/CasinoBuilding";
import { headingVector } from "../../../casino/floor/FloorGeometry";
import { FloorWalker } from "../../../casino/floor/FloorWalker";
import { ElevatorCall } from "../ElevatorCall";

const FRAME = 1 / 60;
const REST = { forward: 0, sideways: 0, turn: 0, isRunning: false };
const { layout } = CASINO_LEVELS[0];
const [, panel] = carCorners(elevatorDoor(layout));

function callFloor(floor: number, onFrame: (call: ElevatorCall, walker: FloorWalker) => void = () => undefined) {
    const walker = new FloorWalker(layout);
    const call = new ElevatorCall(walker, panel, CASINO_LEVELS.length, floor, 1.6);
    let frames = 0;
    do {
        walker.step(FRAME, REST);
        onFrame(call, walker);
        frames += 1;
        expect(frames).toBeLessThan(400);
    } while (!call.step(FRAME, false));
    return { frames, walker };
}

it("walks up to the panel, and only then presses", () => {
    let deepest = 0;
    let walkedBefore = 0;
    callFloor(1, (call, walker) => {
        if (walker.target !== null) {
            walkedBefore += 1;
            expect(call.pointsAt).toBeNull();
        }
        deepest = Math.max(deepest, call.depth);
    });
    expect(walkedBefore).toBeGreaterThan(20);
    expect(deepest).toBeCloseTo(1, 1);
});

it("moves the button only while the finger is on it", () => {
    const face = pressPoint(panel, CASINO_LEVELS.length, 3);
    callFloor(3, ({ depth, pointsAt }) => {
        if (pointsAt !== null) {
            const { tip } = pointsAt;
            const before = (tip.x - face.x) * panel.facing.x + (tip.z - face.z) * panel.facing.z;
            expect(depth > 0).toBe(before < 0);
            expect(tip.y).toBe(face.y);
        }
    });
});

it("still presses after the player looked elsewhere on the way", () => {
    let hasLooked = false;
    const { walker } = callFloor(0, (_, somebody) => {
        if (!hasLooked) {
            hasLooked = true;
            somebody.look(-1.2, 0);
        }
    });
    const ahead = headingVector(walker.heading);
    expect(ahead.x * panel.facing.x + ahead.z * panel.facing.z).toBeLessThan(-0.99);
});

it("does it at once for somebody who asked for less motion", () => {
    const walker = new FloorWalker(layout, () => true);
    expect(new ElevatorCall(walker, panel, CASINO_LEVELS.length, 1, 1.6).step(FRAME, true)).toBe(true);
});
