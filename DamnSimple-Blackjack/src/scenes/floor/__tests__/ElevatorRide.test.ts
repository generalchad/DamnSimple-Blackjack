import { ElevatorRide, leafInDoorway } from "../ElevatorRide";

interface Frame {
    readonly open: number;
    readonly floor: number;
}

function ride(from: number, to: number, isInstant: boolean, canChange = true) {
    const frames: Frame[] = [];
    const changeFloor = jest.fn(() => {
        expect(frames.at(-1)).toEqual({ open: 0, floor: from });
        return canChange;
    });
    const car = new ElevatorRide({ from, to, changeFloor });
    let steps = 0;
    while (!car.step(0.05, isInstant, (open, floor) => frames.push({ open, floor }))) {
        steps += 1;
        expect(steps).toBeLessThan(200);
    }
    return { frames, changeFloor };
}

it("draws no part of a door beyond the edge of the doorway, where it would stick out of the wall", () => {
    for (const open of [0, 0.25, 0.5, 0.99, 1]) {
        const { width, middle } = leafInDoorway(open);
        expect(middle + width / 2).toBeCloseTo(1);
        expect(middle - width / 2).toBeCloseTo(open);
    }
});

it("opens on arrival without going anywhere", () => {
    const arrival = new ElevatorRide(0);
    const show = jest.fn();
    expect(arrival.step(0, false, show)).toBe(false);
    expect(show).toHaveBeenLastCalledWith(0, 0);
    expect(arrival.step(1, false, show)).toBe(true);
    expect(show).toHaveBeenLastCalledWith(1, 0);
});

it("passes every floor on the way, behind closed doors", () => {
    const { frames, changeFloor } = ride(4, 1, false);
    expect(changeFloor).toHaveBeenCalledTimes(1);
    const moving = frames.filter(({ floor }) => floor > 1 && floor < 4);
    expect(moving.every(({ open }) => open === 0)).toBe(true);
    expect([3, 2].every((passed) => moving.some(({ floor }) => Math.round(floor) === passed))).toBe(true);
    expect(frames.every(({ floor }, index) => index === 0 || floor <= frames[index - 1].floor)).toBe(true);
    expect(frames.at(-1)).toEqual({ open: 1, floor: 1 });
});

it("takes longer the farther it goes", () => {
    expect(ride(0, 5, false).frames.length).toBeGreaterThan(ride(0, 1, false).frames.length);
});

it("neither slides nor travels with reduced motion", () => {
    const { frames } = ride(0, 5, true);
    expect(frames.every(({ open, floor }) => [0, 1].includes(open) && [0, 5].includes(floor))).toBe(true);
    expect(frames.length).toBeLessThan(6);
});

it("opens again where it was if the other floor could not be built", () => {
    const { frames } = ride(0, 3, false, false);
    expect(frames.every(({ floor }) => floor === 0)).toBe(true);
    expect(frames.at(-1)?.open).toBe(1);
});
