import { CASINO_LEVELS, elevatorDoor } from "../CasinoBuilding";
import {
    buttonHeights,
    CAR_PANEL,
    carCorners,
    placeToPress,
    placeToSee,
    pressPoint,
    sameSpotInCar,
    touchOfPanel,
} from "../CarPanel";
import { distanceBetween, headingVector } from "../FloorGeometry";
import { canStandAt } from "../FloorMovement";
import { outlineContains } from "../FloorOutline";
import { Eyes } from "../FloorTap";

const EYE_HEIGHT = 1.6;
const COUNT = CASINO_LEVELS.length;
const PHONE = { fieldOfView: 1, aspect: 844 / 390 };

describe.each(CASINO_LEVELS.map(({ name, layout }) => [name, layout] as const))("the elevator of %s", (_, layout) => {
    const door = elevatorDoor(layout);
    const [left, panel] = carCorners(door);
    const eyesAt = ({ point, heading, pitch }: ReturnType<typeof placeToSee>): Eyes => ({
        position: point,
        height: EYE_HEIGHT,
        heading,
        pitch,
        ...PHONE,
    });

    it("has its corners beside the doors, facing into the car", () => {
        for (const { centre, facing } of [left, panel]) {
            expect(outlineContains(door.room.outline, centre)).toBe(true);
            expect(facing.x * door.facing.x + facing.z * door.facing.z).toBeCloseTo(Math.SQRT1_2);
        }
        const ahead = { x: -door.facing.x, z: -door.facing.z };
        const toPanel = { x: panel.centre.x - left.centre.x, z: panel.centre.z - left.centre.z };
        // Clockwise from the way to the doors is to the right.
        expect(toPanel.x * ahead.z - toPanel.z * ahead.x).toBeGreaterThan(door.doorway.width);
    });

    it("leaves room to stand in front of every button", () => {
        for (let floor = 0; floor < COUNT; floor++) {
            expect(canStandAt(layout, placeToPress(panel, COUNT, floor, EYE_HEIGHT).point)).toBe(true);
        }
        expect(canStandAt(layout, placeToSee(panel).point)).toBe(true);
    });

    it("tells which button a rider points at, as large as a fingertip on a phone", () => {
        const eyes = eyesAt(placeToSee(panel));
        const found: number[] = [];
        for (let y = 1; y >= -1; y -= 2 / 390) {
            const touch = touchOfPanel(panel, COUNT, eyes, 0, y);
            if (touch !== null && touch.floor !== null) {
                found.push(touch.floor);
            }
        }
        for (let floor = 0; floor < COUNT; floor++) {
            expect(found.filter((other) => other === floor).length).toBeGreaterThan(36);
        }
        expect(found).toEqual([...found].sort((a, b) => b - a));
    });

    it("notices nobody who looks past the panel, or at it from behind", () => {
        const eyes = eyesAt(placeToSee(panel));
        expect(touchOfPanel(panel, COUNT, eyes, 0.9, 0)).toBeNull();
        expect(touchOfPanel(panel, COUNT, { ...eyes, heading: eyes.heading + Math.PI }, 0, 0)).toBeNull();
        const outside = { x: panel.centre.x - panel.facing.x, z: panel.centre.z - panel.facing.z };
        const back = { ...eyes, position: outside, heading: eyes.heading + Math.PI, pitch: 0.2 };
        expect(touchOfPanel(panel, COUNT, back, 0, 0)).toBeNull();
    });
});

it("keeps every button on the panel, and within the reach of an arm", () => {
    const { layout } = CASINO_LEVELS[0];
    const [, panel] = carCorners(elevatorDoor(layout));
    const heights = buttonHeights(COUNT);
    expect(heights[0]).toBeGreaterThan(CAR_PANEL.bottom + 0.1);
    expect(heights[COUNT - 1]).toBeLessThan(CAR_PANEL.top - 0.2);
    for (let floor = 0; floor < COUNT; floor++) {
        const { point, heading } = placeToPress(panel, COUNT, floor, EYE_HEIGHT);
        const ahead = headingVector(heading);
        // A figure stands a little behind its own eyes.
        const shoulder = {
            x: point.x - ahead.x * 0.08 + ahead.z * 0.19,
            z: point.z - ahead.z * 0.08 - ahead.x * 0.19,
        };
        const button = pressPoint(panel, COUNT, floor);
        expect(Math.hypot(distanceBetween(shoulder, button), button.y - 1.41)).toBeLessThan(0.7);
    }
});

it("puts a rider at the same spot in the car of every floor", () => {
    const doors = CASINO_LEVELS.map(({ layout }) => elevatorDoor(layout));
    const from = placeToPress(carCorners(doors[0])[1], COUNT, 0, EYE_HEIGHT);
    for (const door of doors) {
        const { point, heading } = sameSpotInCar(doors[0], door, from);
        const wanted = placeToPress(carCorners(door)[1], COUNT, 0, EYE_HEIGHT);
        expect(distanceBetween(point, wanted.point)).toBeLessThan(0.02);
        expect(Math.cos(heading - wanted.heading)).toBeCloseTo(1);
    }
});
