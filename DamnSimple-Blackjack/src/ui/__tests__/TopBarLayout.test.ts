import { UIScaleSettings, UI_IDEAL_WIDTH } from "../../Constants";
import { ACTION_BUTTON_LAYOUT } from "../ActionButtonLayout";
import { FLOOR_MAP_BUTTON, floorMapButtonSize, STATUS_SIGN } from "../TopBarLayout";

const LANDSCAPE_WIDTHS = [1920, 1440, 1280, 1024, 844, 667, 568];
const SCALES = Object.values(UIScaleSettings).map(({ scale }) => scale);
/** On the floor, and beside the dealer's score at a table. */
const LEFTS = [20, 202];

const cases = [...LANDSCAPE_WIDTHS, 390].flatMap((width) =>
    SCALES.flatMap((scale) => LEFTS.map((left) => ({ width, idealWidth: UI_IDEAL_WIDTH / scale, left }))),
);

describe("floorMapButtonSize", () => {
    it("keeps its own size on a screen as wide as the GUI", () => {
        const { widthPx, heightPx, fontSizePx } = FLOOR_MAP_BUTTON;
        expect(floorMapButtonSize(UI_IDEAL_WIDTH, UI_IDEAL_WIDTH, 202)).toEqual({
            width: widthPx,
            height: heightPx,
            fontSize: fontSizePx,
        });
    });

    it("is as tall as an action button on a landscape phone at Normal scale", () => {
        for (const width of [844, 667, 568]) {
            const { height } = floorMapButtonSize(width, UI_IDEAL_WIDTH, 202);
            expect((height * width) / UI_IDEAL_WIDTH).toBeGreaterThan(ACTION_BUTTON_LAYOUT.minButtonHeightCss - 1);
        }
    });

    it("stays large enough to tap at every UI scale on any landscape screen", () => {
        for (const { width, idealWidth, left } of cases.filter((screen) => LANDSCAPE_WIDTHS.includes(screen.width))) {
            const { height } = floorMapButtonSize(width, idealWidth, left);
            expect((height * width) / idealWidth).toBeGreaterThanOrEqual(36);
        }
    });

    it("never reaches the sign at the top of an online table, even in portrait", () => {
        for (const { width, idealWidth, left } of cases) {
            const signLeft = idealWidth / 2 + STATUS_SIGN.offsetPx - STATUS_SIGN.widthPx / 2;
            expect(left + floorMapButtonSize(width, idealWidth, left).width).toBeLessThan(signLeft);
        }
    });
});
