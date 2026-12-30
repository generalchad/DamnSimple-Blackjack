import { distanceBetween } from "../FloorGeometry";
import { CASINO_FLOOR } from "../CasinoFloor";
import { canStandAt } from "../FloorMovement";
import { FloorWalker, MAX_PITCH, WALK_SPEED, WalkInput } from "../FloorWalker";

const FRAME = 1 / 60;
const REST: WalkInput = { forward: 0, sideways: 0, turn: 0, isRunning: false };
const FORWARD: WalkInput = { ...REST, forward: 1 };
const { spawn, stations } = CASINO_FLOOR;
const seat = stations.find(({ id }) => id === "blackjack-1")!;

function run(walker: FloorWalker, seconds: number, input: WalkInput = REST): void {
    for (let frame = 0; frame < seconds / FRAME; frame++) {
        walker.step(FRAME, input);
        expect(canStandAt(CASINO_FLOOR, walker.position)).toBe(true);
    }
}

describe("walking by key", () => {
    it("starts at the entrance, gets up to speed and comes to rest", () => {
        const walker = new FloorWalker(CASINO_FLOOR);
        expect(walker.position).toEqual(spawn.position);
        run(walker, 1, FORWARD);
        const walked = walker.position.z - spawn.position.z;
        expect(walked).toBeGreaterThan(WALK_SPEED * 0.7);
        expect(walked).toBeLessThan(WALK_SPEED);
        run(walker, 1);
        const { position } = walker;
        run(walker, 0.5);
        expect(walker.position).toEqual(position);
    });

    it("covers the same ground at any frame rate", () => {
        const [smooth, choppy] = [new FloorWalker(CASINO_FLOOR), new FloorWalker(CASINO_FLOOR)];
        for (let i = 0; i < 120; i++) smooth.step(1 / 120, FORWARD);
        for (let i = 0; i < 20; i++) choppy.step(1 / 20, FORWARD);
        expect(distanceBetween(smooth.position, choppy.position)).toBeLessThan(0.1);
    });

    it("goes sideways to the right, and no faster with two keys", () => {
        const walker = new FloorWalker(CASINO_FLOOR);
        run(walker, 0.3, { ...REST, sideways: 1 });
        expect(walker.position.x).toBeGreaterThan(0.3);
        expect(walker.position.z).toBeCloseTo(spawn.position.z);
        const [straight, diagonal] = [new FloorWalker(CASINO_FLOOR), new FloorWalker(CASINO_FLOOR)];
        run(straight, 0.4, FORWARD);
        run(diagonal, 0.4, { ...FORWARD, sideways: 1 });
        expect(distanceBetween(diagonal.position, spawn.position)).toBeCloseTo(
            distanceBetween(straight.position, spawn.position),
        );
    });

    it("turns clockwise, and walks the way it faces", () => {
        const walker = new FloorWalker(CASINO_FLOOR);
        run(walker, 0.8, { ...REST, turn: 1 });
        expect(walker.heading).toBeGreaterThan(1);
        run(walker, 0.3, FORWARD);
        expect(walker.position.x).toBeGreaterThan(0.3);
    });
});

describe("walking to a chosen place", () => {
    it("goes round corners to a table and ends facing it", () => {
        const walker = new FloorWalker(CASINO_FLOOR);
        walker.look(2, 0);
        walker.walkTo({ point: seat.approach, heading: seat.heading });
        expect(walker.target).not.toBeNull();
        run(walker, 14);
        expect(walker.target).toBeNull();
        expect(distanceBetween(walker.position, seat.approach)).toBeLessThan(0.01);
        expect(Math.cos(walker.heading - seat.heading)).toBeCloseTo(1);
    });

    it("ends looking up or down as asked, unless the player looks elsewhere", () => {
        const walker = new FloorWalker(CASINO_FLOOR);
        const near = { x: spawn.position.x, z: spawn.position.z + 0.5 };
        walker.walkTo({ point: near, heading: spawn.heading, pitch: 0.4 });
        run(walker, 0.2);
        expect(walker.pitch).toBeGreaterThan(0);
        expect(walker.pitch).toBeLessThan(0.4);
        run(walker, 2);
        expect(walker.pitch).toBeCloseTo(0.4, 2);
        walker.walkTo({ point: spawn.position, pitch: 0 });
        walker.look(0, 0.1);
        run(walker, 2);
        expect(walker.pitch).toBeCloseTo(0.5, 2);
    });

    it("lets the player look round on the way without stopping", () => {
        const walker = new FloorWalker(CASINO_FLOOR);
        walker.walkTo({ point: seat.approach, heading: seat.heading });
        run(walker, 1);
        walker.look(1, 0.2);
        const { heading } = walker;
        run(walker, 13);
        expect(walker.heading).toBe(heading);
        expect(distanceBetween(walker.position, seat.approach)).toBeLessThan(0.01);
    });

    it("gives way to a key", () => {
        const walker = new FloorWalker(CASINO_FLOOR);
        walker.walkTo({ point: seat.approach });
        run(walker, 0.2);
        walker.step(FRAME, { ...REST, sideways: -1 });
        expect(walker.target).toBeNull();
    });

    it("does not spin round for a step to somewhere near", () => {
        const walker = new FloorWalker(CASINO_FLOOR);
        walker.walkTo({ point: { x: spawn.position.x, z: spawn.position.z - 0.5 } });
        run(walker, 1);
        expect(walker.position.z).toBeCloseTo(spawn.position.z - 0.5);
        expect(walker.heading).toBe(spawn.heading);
    });

    it("steps back without turning away, if asked", () => {
        const walker = new FloorWalker(CASINO_FLOOR);
        const back = { x: spawn.position.x, z: spawn.position.z + 2 };
        walker.standAt(back, spawn.heading + 0.5);
        walker.walkTo({ point: spawn.position, heading: spawn.heading, isFacingFirst: true });
        while (walker.target !== null) {
            run(walker, FRAME);
            expect(Math.abs(walker.heading - spawn.heading)).toBeLessThanOrEqual(0.5);
        }
        expect(walker.heading).toBeCloseTo(spawn.heading);
        expect(distanceBetween(walker.position, spawn.position)).toBeLessThan(0.01);
    });

    it("arrives at once for a player who asked for less motion", () => {
        const walker = new FloorWalker(CASINO_FLOOR, () => true);
        walker.walkTo({ point: seat.approach, heading: 1 });
        expect(distanceBetween(walker.position, seat.approach)).toBeLessThan(1e-6);
        expect(walker.heading).toBe(1);
        expect(walker.target).toBeNull();
    });
});

it("cannot look past straight up or down", () => {
    const walker = new FloorWalker(CASINO_FLOOR);
    walker.look(0, 9);
    expect(walker.pitch).toBe(MAX_PITCH);
    walker.look(0, -9);
    expect(walker.pitch).toBe(-MAX_PITCH);
});

describe("standing up from a table", () => {
    it("puts the player beside it, at rest and looking level", () => {
        const walker = new FloorWalker(CASINO_FLOOR);
        run(walker, 0.5, FORWARD);
        walker.look(1, 0.5);
        walker.walkTo({ point: stations[0].approach });
        walker.standAt(seat.approach, seat.heading);
        run(walker, 0.5);
        expect(walker.position).toEqual(seat.approach);
        expect(walker.heading).toBe(seat.heading);
        expect(walker.pitch).toBe(0);
        expect(walker.target).toBeNull();
    });
});
