import { UIScaleSettings, UI_IDEAL_WIDTH } from "../../Constants";
import { playMoneyNoticeSize } from "../PlayMoneyNoticeLayout";

const cases = [1920, 1440, 844, 667, 568, 390, 320].flatMap((width) =>
    Object.values(UIScaleSettings).map(({ scale }) => ({ width, idealWidth: UI_IDEAL_WIDTH / scale })),
);

describe("playMoneyNoticeSize", () => {
    it("is easy to read at every UI scale on any screen, and fits across it", () => {
        for (const { width, idealWidth } of cases) {
            const cssPerGui = width / idealWidth;
            const notice = playMoneyNoticeSize(width, idealWidth);
            expect(notice.fontSize * cssPerGui).toBeGreaterThanOrEqual(13.5);
            expect(notice.width * cssPerGui).toBeLessThanOrEqual(width);
        }
    });
});
