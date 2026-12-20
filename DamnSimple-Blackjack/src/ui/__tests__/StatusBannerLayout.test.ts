import { UIScaleSettings, UI_IDEAL_WIDTH } from "../../Constants";
import { STATUS_BANNER, computeStatusBannerLayout, connectionBannerTopVpx } from "../StatusBannerLayout";

describe("StatusBannerLayout", () => {
    it("hugs short messages compactly at the base font size", () => {
        for (const text of ["Bust!", "Push!", "Your Turn"]) {
            const layout = computeStatusBannerLayout(text, UI_IDEAL_WIDTH);
            expect(layout.width).toBeGreaterThanOrEqual(STATUS_BANNER.minWidthVpx);
            expect(layout.width).toBeLessThan(320);
            expect(layout.fontSize).toBe(STATUS_BANNER.baseFontSize);
        }
    });

    it("grows dynamically for medium messages without shrinking the font", () => {
        const short = computeStatusBannerLayout("Bust!", UI_IDEAL_WIDTH);
        const medium = computeStatusBannerLayout("Insurance Available", UI_IDEAL_WIDTH);

        expect(medium.width).toBeGreaterThan(short.width);
        expect(medium.width).toBeLessThanOrEqual(STATUS_BANNER.maxWidthCapVpx);
        expect(medium.fontSize).toBe(STATUS_BANNER.baseFontSize);
    });

    it("clamps long online messages and shrinks font size without dropping below minimum", () => {
        const longMessage = "Bet placed — waiting for table... · 15s";
        const layout = computeStatusBannerLayout(longMessage, UI_IDEAL_WIDTH);
        const maxAvailable = UI_IDEAL_WIDTH - STATUS_BANNER.sideHudReserveVpx * 2;

        expect(layout.width).toBeLessThanOrEqual(Math.min(STATUS_BANNER.maxWidthCapVpx, maxAvailable));
        expect(layout.fontSize).toBeLessThan(STATUS_BANNER.baseFontSize);
        expect(layout.fontSize).toBeGreaterThanOrEqual(STATUS_BANNER.minFontSize);
    });

    it("stays strictly clear of the dealer score and funds panels across all UI scales", () => {
        const dealerRightEdge = 190;
        const fundsRightOffsetAndWidth = 332;
        const sampleMessages = ["Bust!", "Your Turn", "Insurance Available", "Bet placed — waiting for table... · 15s"];

        for (const { scale } of Object.values(UIScaleSettings)) {
            const idealWidth = UI_IDEAL_WIDTH / scale;
            const fundsLeftEdge = idealWidth - fundsRightOffsetAndWidth;
            for (const text of sampleMessages) {
                const layout = computeStatusBannerLayout(text, idealWidth);
                const left = idealWidth / 2 - layout.width / 2;
                const right = idealWidth / 2 + layout.width / 2;
                expect(left).toBeGreaterThan(dealerRightEdge);
                expect(right).toBeLessThan(fundsLeftEdge);
            }
        }
    });

    it("stacks the online connection banner below the status plaque when visible", () => {
        expect(connectionBannerTopVpx(true)).toBeGreaterThanOrEqual(STATUS_BANNER.topVpx + STATUS_BANNER.heightVpx);
        expect(connectionBannerTopVpx(false)).toBe(STATUS_BANNER.topVpx);
    });

    it("handles invalid idealWidth and empty text safely", () => {
        const fallback = computeStatusBannerLayout("   ", 0);
        expect(Number.isFinite(fallback.width)).toBe(true);
        expect(fallback.width).toBe(STATUS_BANNER.minWidthVpx);
        expect(fallback.innerWidth).toBe(STATUS_BANNER.minWidthVpx - STATUS_BANNER.innerInsetVpx * 2);
        expect(fallback.innerHeight).toBe(STATUS_BANNER.heightVpx - STATUS_BANNER.innerInsetVpx * 2);
        expect(fallback.fontSize).toBe(STATUS_BANNER.baseFontSize);
    });
});
