import { UI_IDEAL_WIDTH, UIScaleSettings } from "../../Constants";
import { STATION_SIGN, stationSignScale } from "../StationSignLayout";
import { Box } from "../WelcomeSignLayout";

const SCREENS = [
    { width: 1920, height: 1080 },
    { width: 1440, height: 810 },
    { width: 844, height: 390 },
    { width: 667, height: 375 },
    { width: 390, height: 844 },
];
const cases = SCREENS.flatMap((screen) =>
    Object.values(UIScaleSettings).map(({ scale }) => ({ screen, idealWidth: UI_IDEAL_WIDTH / scale })),
);

function contains(outer: Box, inner: Box): boolean {
    return (
        inner.x >= outer.x &&
        inner.y >= outer.y &&
        inner.x + inner.width <= outer.x + outer.width &&
        inner.y + inner.height <= outer.y + outer.height
    );
}

describe("STATION_SIGN", () => {
    it("keeps its words and buttons inside the raised line and apart", () => {
        const { plaque, borderInset, shoulderDrop, name, description, buttons } = STATION_SIGN;
        const inside = {
            x: plaque.x + borderInset,
            y: plaque.y + shoulderDrop,
            width: plaque.width - 2 * borderInset,
            height: plaque.height - shoulderDrop - borderInset,
        };
        for (const box of [name, description, buttons]) {
            expect(contains(inside, box)).toBe(true);
        }
        expect(name.y + name.height).toBeLessThan(description.y);
        expect(description.y + description.height).toBeLessThan(buttons.y);
    });
});

describe("stationSignScale", () => {
    it("never outgrows the screen, or hides the top third of it", () => {
        for (const { screen, idealWidth } of cases) {
            const css = (stationSignScale(screen, idealWidth) * screen.width) / idealWidth;
            expect(STATION_SIGN.width * css).toBeLessThanOrEqual(screen.width);
            expect(STATION_SIGN.height * css).toBeLessThan(screen.height * 0.66);
        }
    });

    it("keeps the description readable on every landscape screen", () => {
        for (const { screen, idealWidth } of cases.filter(({ screen: { width, height } }) => width > height)) {
            const css = (stationSignScale(screen, idealWidth) * screen.width) / idealWidth;
            expect(STATION_SIGN.textFontSize * css).toBeGreaterThanOrEqual(12);
        }
    });

    it("grows with the UI scale on a desktop", () => {
        const at = (scale: number): number => {
            const idealWidth = UI_IDEAL_WIDTH / scale;
            return stationSignScale(SCREENS[1], idealWidth) / idealWidth;
        };
        expect(at(1.3)).toBeGreaterThan(at(1));
    });
});
