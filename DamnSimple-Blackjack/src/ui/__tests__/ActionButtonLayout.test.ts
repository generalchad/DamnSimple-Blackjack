import { UIScaleSettings, UI_IDEAL_WIDTH } from "../../Constants";
import { ACTION_BUTTON_LAYOUT, computeActionButtonLayout } from "../ActionButtonLayout";

const BUTTON_COUNT = 7;

const VIEWPORTS = [
    { width: 1920, height: 1080 },
    { width: 1440, height: 810 },
    { width: 1280, height: 720 },
    { width: 1024, height: 768 },
    { width: 960, height: 540 },
    { width: 844, height: 390 },
    { width: 390, height: 844 },
] as const;

describe("ActionButtonLayout", () => {
    it("uses enlarged base dimensions on 1920x1080 at Normal scale", () => {
        const layout = computeActionButtonLayout({
            viewportWidthCss: 1920,
            viewportHeightCss: 1080,
            idealWidth: UI_IDEAL_WIDTH,
            buttonCount: BUTTON_COUNT,
        });

        expect(layout.buttonWidth).toBe(248);
        expect(layout.buttonHeight).toBe(72);
        expect(layout.actionFontSize).toBeGreaterThanOrEqual(24);
        expect(layout.keyBadgeSize).toBeGreaterThanOrEqual(32);
        expect(layout.tops).toHaveLength(BUTTON_COUNT);
        expect(layout.tops[0]).toBeGreaterThanOrEqual(ACTION_BUTTON_LAYOUT.topClearanceVpx);
        expect(layout.tops[BUTTON_COUNT - 1] + layout.buttonHeight).toBeLessThanOrEqual(
            1080 - ACTION_BUTTON_LAYOUT.bottomMarginVpx,
        );
    });

    it("maintains comfortable CSS tap height on smaller and narrow viewports at Normal scale", () => {
        const smallViewports = [
            { width: 1440, height: 810 },
            { width: 1280, height: 720 },
            { width: 1024, height: 768 },
            { width: 960, height: 540 },
            { width: 390, height: 844 },
        ];

        for (const viewport of smallViewports) {
            const layout = computeActionButtonLayout({
                viewportWidthCss: viewport.width,
                viewportHeightCss: viewport.height,
                idealWidth: UI_IDEAL_WIDTH,
                buttonCount: BUTTON_COUNT,
            });
            const renderedHeightCss = layout.buttonHeight * (viewport.width / UI_IDEAL_WIDTH);
            expect(renderedHeightCss).toBeGreaterThanOrEqual(45);
            expect(layout.buttonWidth).toBeLessThanOrEqual(UI_IDEAL_WIDTH * ACTION_BUTTON_LAYOUT.maxWidthShare);
        }
    });

    it("keeps buttons non-overlapping, clear of the HUD, and within label width across viewports and scales", () => {
        for (const viewport of VIEWPORTS) {
            for (const { scale } of Object.values(UIScaleSettings)) {
                const idealWidth = UI_IDEAL_WIDTH / scale;
                const virtualHeight = viewport.height * (idealWidth / viewport.width);
                const layout = computeActionButtonLayout({
                    viewportWidthCss: viewport.width,
                    viewportHeightCss: viewport.height,
                    idealWidth,
                    buttonCount: BUTTON_COUNT,
                });

                expect(layout.tops).toHaveLength(BUTTON_COUNT);
                for (let i = 1; i < layout.tops.length; i++) {
                    expect(layout.tops[i]).toBeGreaterThanOrEqual(layout.tops[i - 1] + layout.buttonHeight);
                }

                expect(layout.tops[0]).toBeGreaterThanOrEqual(ACTION_BUTTON_LAYOUT.topClearanceVpx);
                expect(layout.tops[BUTTON_COUNT - 1] + layout.buttonHeight).toBeLessThanOrEqual(
                    virtualHeight - ACTION_BUTTON_LAYOUT.bottomMarginVpx + 1,
                );

                const contentWidth = layout.buttonWidth * ACTION_BUTTON_LAYOUT.contentWidthShare;
                const textColumnWidth = Math.max(1, contentWidth - layout.keyBadgeSize - layout.keyBadgeGap);
                const maxFontForLongestLabel = Math.max(
                    12,
                    textColumnWidth / ACTION_BUTTON_LAYOUT.longestLabelEmFactor,
                );
                expect(layout.actionFontSize).toBeLessThanOrEqual(maxFontForLongestLabel + 1);
            }
        }
    });

    it("handles invalid dimensions and zero button counts safely", () => {
        const fallback = computeActionButtonLayout({
            viewportWidthCss: 0,
            viewportHeightCss: Number.NaN,
            idealWidth: -100,
            buttonCount: 0,
        });

        expect(fallback.tops).toEqual([]);
        expect(Number.isFinite(fallback.buttonWidth)).toBe(true);
        expect(Number.isFinite(fallback.buttonHeight)).toBe(true);
        expect(Number.isFinite(fallback.actionFontSize)).toBe(true);
        expect(fallback.buttonWidth).toBeGreaterThan(0);
        expect(fallback.buttonHeight).toBeGreaterThan(0);
    });
});
