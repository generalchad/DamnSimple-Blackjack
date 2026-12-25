import { UI_IDEAL_WIDTH, UIScaleSettings } from "../../Constants";
import { layoutSlotBar } from "../SlotBarLayout";

const SCREENS = {
    desktop: { width: 1440, height: 810 },
    tablet: { width: 1024, height: 768 },
    phone: { width: 844, height: 390 },
    "small phone": { width: 667, height: 375 },
    "phone held upright": { width: 390, height: 844 },
    "small phone held upright": { width: 360, height: 640 },
};
const CASES = Object.entries(SCREENS).flatMap(([name, screen]) =>
    Object.values(UIScaleSettings).map(({ name: scaleName, scale }) => ({ name, scaleName, screen, scale })),
);

describe("layoutSlotBar", () => {
    it.each(CASES)("fits the $name at $scaleName, with buttons large enough to tap", ({ screen, scale }) => {
        const idealWidth = UI_IDEAL_WIDTH / scale;
        const cssPerGui = screen.width / idealWidth;
        const { height, places, coveredShare } = layoutSlotBar(screen, idealWidth);
        expect(height * cssPerGui).toBeGreaterThanOrEqual(42);
        for (const { centre, width } of places) {
            expect(Math.abs(centre) + width / 2).toBeLessThanOrEqual(idealWidth / 2);
        }
        for (const place of places) {
            for (const other of places.filter(({ id, bottom }) => id !== place.id && bottom === place.bottom)) {
                expect(Math.abs(place.centre - other.centre)).toBeGreaterThan((place.width + other.width) / 2);
            }
        }
        const highest = Math.max(...places.map(({ bottom }) => bottom)) + height;
        expect(highest * cssPerGui).toBeLessThan(coveredShare * screen.height);
        expect(coveredShare).toBeLessThan(0.4);
    });

    it("keeps everything in one row in landscape, and takes a second one held upright", () => {
        const rows = (screen: { width: number; height: number }) =>
            new Set(layoutSlotBar(screen, UI_IDEAL_WIDTH).places.map(({ bottom }) => bottom)).size;
        expect([rows(SCREENS.desktop), rows(SCREENS["small phone"]), rows(SCREENS["phone held upright"])]).toEqual([
            1, 1, 2,
        ]);
    });
});
