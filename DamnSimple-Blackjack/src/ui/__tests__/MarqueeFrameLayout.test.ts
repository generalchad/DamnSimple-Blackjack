import { MARQUEE_FRAME, frameBulbCenters } from "../MarqueeFrameLayout";
import { WELCOME_SIGN } from "../WelcomeSignLayout";

describe("frameBulbCenters", () => {
    const { bandWidth, bulb } = MARQUEE_FRAME;

    describe.each([
        [460, 220],
        [500, 260],
        [460, 420],
        [320, 300],
    ])("round a %d x %d dialog", (width, height) => {
        const bulbs = frameBulbCenters(width, height);

        it("uses whole sets of phases, so the chase does not stutter", () => {
            expect(bulbs.length).toBeGreaterThan(0);
            expect(bulbs.length % WELCOME_SIGN.marquee.phases).toBe(0);
        });

        it("keeps every bulb on the border", () => {
            for (const { x, y } of bulbs) {
                const toEdge = Math.min(x, y, width - x, height - y);
                expect(toEdge).toBeGreaterThanOrEqual(bulb.radius);
                expect(toEdge).toBeLessThanOrEqual(bandWidth - bulb.radius);
            }
        });

        it("spaces the bulbs evenly", () => {
            bulbs.forEach((from, i) => {
                const to = bulbs[(i + 1) % bulbs.length];
                const gap = Math.hypot(to.x - from.x, to.y - from.y);
                // Straight-line gaps cut the corners slightly, so allow a little slack on the target.
                expect(gap).toBeGreaterThan(bulb.spacing * 0.85);
                expect(gap).toBeLessThan(bulb.spacing * 1.15);
            });
        });
    });

    it("has no bulbs before the first layout gives the dialog a size", () => {
        expect(frameBulbCenters(0, 0)).toEqual([]);
    });
});
