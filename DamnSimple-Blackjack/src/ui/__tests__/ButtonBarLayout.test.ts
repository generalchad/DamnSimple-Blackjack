import { UI_IDEAL_WIDTH, UIScaleSettings } from "../../Constants";
import { layoutButtonBar } from "../ButtonBarLayout";
import { FELT_BAR } from "../FeltBarLayout";

/** The widths of the bars under a slot machine and a table with betting spots, and how many stay in the upper row. */
const BARS = {
    slots: { widths: [1, 2.7, 1, 3, 1.8, 1.8], firstRow: 4 },
    felt: { widths: FELT_BAR.controls.map(({ width }) => width), firstRow: FELT_BAR.firstRow },
};

function layout(bar: keyof typeof BARS, screen: { width: number; height: number }, idealWidth: number) {
    const { widths, firstRow } = BARS[bar];
    const controls = widths.map((width, index) => ({ id: String(index), width }));
    return layoutButtonBar(controls, firstRow, screen, idealWidth);
}

const SCREENS = {
    desktop: { width: 1440, height: 810 },
    tablet: { width: 1024, height: 768 },
    phone: { width: 844, height: 390 },
    "small phone": { width: 667, height: 375 },
    "phone held upright": { width: 390, height: 844 },
    "small phone held upright": { width: 360, height: 640 },
};
const CASES = Object.entries(SCREENS).flatMap(([name, screen]) =>
    Object.values(UIScaleSettings).flatMap(({ name: scaleName, scale }) =>
        (["slots", "felt"] as const).map((bar) => ({ bar, name, scaleName, screen, scale })),
    ),
);

describe("layoutButtonBar", () => {
    it.each(CASES)("fits the $bar bar on the $name at $scaleName, large enough to tap", ({ bar, screen, scale }) => {
        const idealWidth = UI_IDEAL_WIDTH / scale;
        const cssPerGui = screen.width / idealWidth;
        const { height, places, coveredShare } = layout(bar, screen, idealWidth);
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
            new Set(layout("slots", screen, UI_IDEAL_WIDTH).places.map(({ bottom }) => bottom)).size;
        expect([rows(SCREENS.desktop), rows(SCREENS["small phone"]), rows(SCREENS["phone held upright"])]).toEqual([
            1, 1, 2,
        ]);
    });
});
