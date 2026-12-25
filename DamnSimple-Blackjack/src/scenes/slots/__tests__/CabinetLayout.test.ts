import {
    BULB_ROWS,
    CABINET,
    DECK,
    frameCabinet,
    MARQUEE,
    MESSAGE_STRIP,
    PLAYER_FIELD_OF_VIEW,
    REEL_WINDOW,
    reelOffset,
    rowHeight,
    SIDE_PANELS,
} from "../CabinetLayout";

const topOf = ({ y, height }: { y: number; height: number }): number => y + height / 2;
const bottomOf = ({ y, height }: { y: number; height: number }): number => y - height / 2;

describe("the front of a cabinet", () => {
    it("stacks its parts without any overlap", () => {
        const [lowerBulbs, upperBulbs] = BULB_ROWS;
        const parts = [MESSAGE_STRIP, REEL_WINDOW, lowerBulbs, MARQUEE, upperBulbs];
        parts.slice(1).forEach((part, index) => expect(bottomOf(part)).toBeGreaterThan(topOf(parts[index])));
        expect(DECK.top).toBeLessThan(bottomOf(MESSAGE_STRIP));
        expect(topOf(upperBulbs)).toBeLessThan(CABINET.top);
    });

    it("leaves a frame on both sides of the reels", () => {
        for (const { x, width } of SIDE_PANELS) {
            expect(Math.abs(x) - width / 2).toBeGreaterThan(REEL_WINDOW.width / 2);
            expect(Math.abs(x) + width / 2).toBeLessThan(CABINET.width / 2);
        }
    });

    it("puts the middle row and the middle reel in the middle", () => {
        expect([rowHeight(1, 3), reelOffset(1, 3), reelOffset(2, 5)].map((at) => at + 0)).toEqual([0, 0, 0]);
        expect(rowHeight(0, 3)).toBeCloseTo(-rowHeight(2, 3));
        expect(rowHeight(0, 3)).toBeLessThan(REEL_WINDOW.height / 2);
    });
});

describe("frameCabinet", () => {
    /** Where a height or a width on the cabinet lands on the screen, from 0 at the bottom or left to 1. */
    const project = (aspect: number, covered: number) => {
        const { eyeHeight, distance } = frameCabinet(aspect, covered);
        const seen = 2 * distance * Math.tan(PLAYER_FIELD_OF_VIEW / 2);
        return { up: (y: number) => 0.5 + (y - eyeHeight) / seen, across: (width: number) => width / (seen * aspect) };
    };

    it.each([
        ["a desktop", 16 / 9, 0.12],
        ["a landscape phone", 844 / 390, 0.2],
        ["a phone with the largest buttons", 667 / 375, 0.3],
        ["a tablet", 4 / 3, 0.12],
        ["a phone held upright", 390 / 844, 0.18],
    ])("shows the reels and the frame above the buttons on %s", (_what, aspect, covered) => {
        const { up, across } = project(aspect, covered);
        expect(up(bottomOf(MESSAGE_STRIP))).toBeGreaterThan(covered);
        expect(up(topOf(MARQUEE))).toBeLessThan(1);
        expect(across(CABINET.width)).toBeLessThan(1);
    });

    it("gives the reels about half of the free height on a wide screen, and crops the machine", () => {
        const covered = 0.2;
        const { up } = project(844 / 390, covered);
        const share = (up(topOf(REEL_WINDOW)) - up(bottomOf(REEL_WINDOW))) / (1 - covered);
        expect(share).toBeGreaterThan(0.45);
        expect(up(CABINET.top)).toBeGreaterThan(1);
        expect(up(CABINET.bottom)).toBeLessThan(0);
    });
});
