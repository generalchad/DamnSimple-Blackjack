import { moved, Point, wayTo } from "../../figures/Space";
import {
    BELLY,
    BET_METER,
    buttonPixels,
    buttonTop,
    CABINET,
    cabinetSight,
    CONSOLE,
    FRONT,
    FrontPanel,
    LAMPS,
    LEVER,
    leverTip,
    LIP,
    LIP_FRONT,
    MARQUEE,
    MECHANICAL_VIEW,
    MESSAGE_STRIP,
    onConsole,
    OUT_OF_CONSOLE,
    partUnder,
    PAY_GLASS,
    PUSH_BUTTON,
    REEL_WINDOW,
    reelOffset,
    rowHeight,
    SIDE_PANELS,
} from "../CabinetLayout";
import { SlotArms } from "../SlotArms";
import { poseAtMachine } from "../SlotPose";
import { SLOT_SEAT } from "../TapHands";

const topOf = ({ y, height }: FrontPanel): number => y + height / 2;
const bottomOf = ({ y, height }: FrontPanel): number => y - height / 2;
const leftOf = ({ x, width }: FrontPanel): number => x - width / 2;
const rightOf = ({ x, width }: FrontPanel): number => x + width / 2;

describe("the front of a cabinet", () => {
    it("stacks its parts without any overlap", () => {
        const parts = [MESSAGE_STRIP, REEL_WINDOW, PAY_GLASS, MARQUEE];
        parts.slice(1).forEach((part, index) => expect(bottomOf(part)).toBeGreaterThan(topOf(parts[index])));
        expect(CONSOLE.back).toBeLessThan(bottomOf(MESSAGE_STRIP));
        expect(CONSOLE.foot).toBeGreaterThan(topOf(BELLY));
        expect(topOf(MARQUEE)).toBeLessThan(CABINET.top);
        expect(leftOf(BET_METER)).toBeGreaterThan(rightOf(MESSAGE_STRIP));
    });

    it("leaves a frame on both sides of the reels", () => {
        for (const panel of SIDE_PANELS) {
            expect(Math.abs(panel.x) - panel.width / 2).toBeGreaterThan(REEL_WINDOW.width / 2);
            expect(Math.abs(panel.x) + panel.width / 2).toBeLessThan(CABINET.width / 2);
        }
    });

    it("puts the middle row and the middle reel in the middle", () => {
        expect([rowHeight(1, 3), reelOffset(1, 3), reelOffset(2, 5)].map((at) => at + 0)).toEqual([0, 0, 0]);
        expect(rowHeight(0, 3)).toBeCloseTo(-rowHeight(2, 3));
        expect(rowHeight(0, 3)).toBeLessThan(REEL_WINDOW.height / 2);
    });

    it("has every lamp on the panel of its row, and none on top of another", () => {
        const panels = { marquee: MARQUEE, left: SIDE_PANELS[0], right: SIDE_PANELS[1], lip: LIP };
        LAMPS.forEach(({ row, x, y }, index) => {
            const panel = panels[row];
            expect(Math.abs(x - panel.x)).toBeLessThan(panel.width / 2);
            expect(Math.abs(y - panel.y)).toBeLessThan(panel.height / 2);
            for (const other of LAMPS.slice(index + 1)) {
                expect(Math.hypot(other.x - x, other.y - y)).toBeGreaterThan(0.02);
            }
        });
    });

    it("keeps its buttons on the console, and its handle clear of the player and the next machine", () => {
        for (let button = 0; button < PUSH_BUTTON.count; button++) {
            expect(Math.abs(buttonTop(button).x) + PUSH_BUTTON.radius).toBeLessThan(CONSOLE.width / 2);
        }
        expect(LEVER.hub.x + LEVER.knob).toBeLessThan(0.45);
        for (const way of [0, 0.5, 1]) {
            expect(leverTip(way).z).toBeGreaterThan(SLOT_SEAT.place.z + 0.22);
        }
    });
});

const seatedEyes = (): Point => poseAtMachine(new SlotArms()).eyes;

describe("what a player points at", () => {
    const eye = seatedEyes();
    const at = (point: Point, lever = 0) => partUnder(eye, wayTo(eye, point), lever);

    it("finds each button and nothing beside them", () => {
        for (let button = 0; button < PUSH_BUTTON.count; button++) {
            const top = buttonTop(button);
            for (const aside of [-0.04, 0, 0.04]) {
                expect(at({ ...top, x: top.x + aside })).toEqual({ kind: "button", button });
            }
        }
        expect(at({ x: 0, y: REEL_WINDOW.y, z: FRONT })).toBeNull();
        expect(at(onConsole(0.36, 0.01))).toBeNull();
        expect(partUnder(eye, { x: 0, y: 0.3, z: -0.95 }, 0)).toBeNull();
    });

    it("finds the handle wherever it is", () => {
        for (const way of [0, 0.5, 1]) {
            expect(at(leverTip(way), way)).toEqual({ kind: "handle" });
            expect(at(leverTip(way, 0.6), way)).toEqual({ kind: "handle" });
        }
        expect(at(leverTip(1), 0)).toBeNull();
    });
});

describe("cabinetSight", () => {
    const eye = seatedEyes();
    /** Where a point lands on the screen, from 0 at the left or the bottom to 1. */
    const project = (point: Point, aspect: number, covered: number, height: number) => {
        const edges = { left: 0.01, right: 0.01, top: 0.02, bottom: covered };
        const sight = cabinetSight(eye, MECHANICAL_VIEW, aspect, edges, height);
        const [x, y, z] = [point.x - sight.eye.x, point.y - sight.eye.y, point.z - sight.eye.z];
        const along = x * Math.sin(sight.yaw) + z * Math.cos(sight.yaw);
        const depth = along * Math.cos(sight.pitch) - y * Math.sin(sight.pitch);
        const half = Math.tan(sight.fieldOfView / 2);
        return {
            sight,
            across: 0.5 + (x * Math.cos(sight.yaw) - z * Math.sin(sight.yaw)) / depth / half / aspect / 2,
            up: 0.5 + (along * Math.sin(sight.pitch) + y * Math.cos(sight.pitch)) / depth / half / 2,
        };
    };

    it.each([
        ["a desktop", 1920, 1080, 0.1, PAY_GLASS],
        ["a tablet", 1024, 768, 0.12, PAY_GLASS],
        ["a phone held upright", 390, 844, 0.18, PAY_GLASS],
        ["a landscape phone", 844, 390, 0.2, REEL_WINDOW],
        ["a phone with the largest buttons", 667, 375, 0.3, REEL_WINDOW],
    ])("shows as much of the machine as fits above the panel on %s", (_what, width, height, covered, highest) => {
        const see = (point: Point) => project(point, width / height, covered, height);
        const top = see({ x: 0, y: topOf(highest) - 0.02, z: FRONT });
        expect(top.up).toBeLessThan(1);
        expect(see(buttonTop(0)).up).toBeGreaterThan(covered);
        for (const point of [buttonTop(0), buttonTop(5), LEVER.hub, { x: -0.35, y: 1.2, z: FRONT }]) {
            expect(see(point).across).toBeGreaterThan(0);
            expect(see(point).across).toBeLessThan(1);
        }
        expect(top.sight.fieldOfView).toBeLessThan(1.3);
        expect(buttonPixels(top.sight, height)).toBeGreaterThanOrEqual(36);
    });
});

describe("the hands of a player at a machine", () => {
    const FRAME = 1 / 60;

    it.each([
        ["upright", 0],
        ["leaning back", 0.3],
    ])("reach every button and the handle, for somebody who sits %s", (_how, leansBack) => {
        const { places, poses } = new SlotArms();
        const far = (side: "left" | "right", at: Point): number => {
            const { parts } = poseAtMachine({ places: { ...places, [side]: at }, poses }, leansBack);
            return Math.min(...parts.map(({ to }) => Math.hypot(to.x - at.x, to.y - at.y, to.z - at.z)));
        };
        for (let button = 0; button < PUSH_BUTTON.count; button++) {
            const over = moved(buttonTop(button), [OUT_OF_CONSOLE, 0.1]);
            expect(far(button < PUSH_BUTTON.count / 2 ? "left" : "right", over)).toBeLessThan(0.12);
        }
        expect(far("right", leverTip(0))).toBeLessThan(0.12);
        expect(far("right", leverTip(1))).toBeLessThan(0.12);
    });

    it("rest where they cover no button", () => {
        const { left, right } = new SlotArms().places;
        for (const hand of [left, right]) {
            expect(hand.z).toBeLessThan(LIP_FRONT - 0.1);
            expect(hand.y).toBeLessThan(buttonTop(0).y + 0.05);
        }
    });

    it("push a button at once, and come to it", () => {
        const arms = new SlotArms();
        arms.push(1);
        expect(arms.depthOf(1)).toBe(1);
        expect(arms.depthOf(2)).toBe(0);
        for (let frame = 0; frame < 20; frame++) {
            arms.step(FRAME, 0, false);
        }
        expect(arms.depthOf(1)).toBe(0);
        expect(arms.poses.left.kind).toBe("point");
        const over = moved(buttonTop(1), [OUT_OF_CONSOLE, 0.12]);
        const { left } = arms.places;
        expect(Math.hypot(left.x - over.x, left.y - over.y, left.z - over.z)).toBeLessThan(0.1);
        for (let frame = 0; frame < 240; frame++) {
            arms.step(FRAME, 0, false);
        }
        expect(arms.poses.left.kind).toBe("flat");
    });

    it("go with the handle all the way, and leave it when it springs back", () => {
        const arms = new SlotArms();
        for (let frame = 0; frame <= 30; frame++) {
            arms.step(FRAME, frame / 30, true);
        }
        const knob = leverTip(1);
        const { right } = arms.places;
        expect(Math.hypot(right.x - knob.x, right.y - knob.y, right.z - knob.z)).toBeLessThan(0.001);
        expect(arms.poses.right.kind).toBe("grip");
        for (let frame = 0; frame < 120; frame++) {
            arms.step(FRAME, 0, false);
        }
        expect(arms.places.right.y).toBeLessThan(0.9);
    });
});
