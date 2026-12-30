import { moved, Point, wayTo } from "../../figures/Space";
import { CABINET, cabinetSight, CONSOLE, FRONT, FrontPanel } from "../../slots/CabinetLayout";
import { poseAtMachine } from "../../slots/SlotPose";
import { TapHands } from "../../slots/TapHands";
import {
    BANNER,
    chipSpot,
    METERS,
    PAY_TABLE,
    REELS,
    SCREEN,
    SPIN_BUTTON,
    spinButtonTop,
    TOUCH_CHIPS,
    TOUCH_VIEW,
    touchCell,
    touchedPart,
} from "../TouchLayout";

const topOf = ({ y, height }: FrontPanel): number => y + height / 2;
const bottomOf = ({ y, height }: FrontPanel): number => y - height / 2;

describe("the touch screen", () => {
    it("shows everything above the console, without any overlap", () => {
        const chips = { x: 0, y: TOUCH_CHIPS.y, width: 0.62, height: TOUCH_CHIPS.radius * 2 };
        const parts = [chips, METERS, REELS, PAY_TABLE, BANNER];
        parts.slice(1).forEach((part, index) => expect(bottomOf(part)).toBeGreaterThan(topOf(parts[index])));
        for (const part of parts) {
            expect(bottomOf(part)).toBeGreaterThan(bottomOf(SCREEN));
            expect(topOf(part)).toBeLessThan(topOf(SCREEN));
            expect(part.width).toBeLessThan(SCREEN.width);
        }
        expect(bottomOf(SCREEN)).toBeGreaterThan(CONSOLE.back);
        expect(topOf(SCREEN)).toBeLessThan(CABINET.top);
        expect(SPIN_BUTTON.width).toBeLessThan(CONSOLE.width);
    });

    it("spreads its symbols evenly over the reels", () => {
        const first = touchCell(0, 0, 5, 3);
        const last = touchCell(4, 2, 5, 3);
        expect(touchCell(2, 1, 5, 3)).toEqual({ x: REELS.x, y: REELS.y });
        expect(first.x).toBeCloseTo(-last.x);
        expect(first.y - REELS.y).toBeCloseTo(REELS.y - last.y);
    });
});

describe("what a player touches", () => {
    const { eyes } = poseAtMachine(new TapHands());
    const at = (point: Point) => touchedPart(eyes, wayTo(eyes, point));

    it("is each chip, the one real button, or nothing", () => {
        for (let chip = 0; chip < TOUCH_CHIPS.count; chip++) {
            const { at: middle } = chipSpot(chip);
            for (const aside of [-0.045, 0, 0.045]) {
                expect(at({ ...middle, x: middle.x + aside })).toEqual({ kind: "chip", chip });
            }
        }
        expect(at(spinButtonTop())).toEqual({ kind: "spin" });
        expect(at(moved(spinButtonTop(), [{ x: 1, y: 0, z: 0 }, 0.11]))).toEqual({ kind: "spin" });
        expect(at(moved(spinButtonTop(), [{ x: 1, y: 0, z: 0 }, 0.2]))).toBeNull();
        expect(at({ x: 0, y: REELS.y, z: FRONT })).toBeNull();
        expect(touchedPart(eyes, { x: 0, y: 0.1, z: -0.99 })).toBeNull();
    });

    it.each([
        ["a desktop", 1920, 1080, 0.1],
        ["a phone held upright", 390, 844, 0.18],
        ["a landscape phone", 844, 390, 0.2],
        ["a phone with the largest buttons", 667, 375, 0.3],
    ])("is large enough for a finger on %s", (_what, width, height, covered) => {
        const edges = { left: 0.01, right: 0.01, top: 0.02, bottom: covered };
        const { eye, pitch, fieldOfView } = cabinetSight(eyes, TOUCH_VIEW, width / height, edges, height);
        const { at: chip } = chipSpot(0);
        const depth = (chip.z - eye.z) * Math.cos(pitch) + (eye.y - chip.y) * Math.sin(pitch);
        const pixels = height / (2 * Math.tan(fieldOfView / 2)) / depth;
        expect(TOUCH_CHIPS.pitch * pixels).toBeGreaterThanOrEqual(30);
        expect(2 * TOUCH_CHIPS.reach * pixels).toBeGreaterThanOrEqual(24);
    });
});
