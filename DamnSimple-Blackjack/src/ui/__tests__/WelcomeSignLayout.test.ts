import {
    Point,
    Slot,
    WELCOME_SIGN,
    bulbCenters,
    discCenters,
    easeOutCubic,
    faceOutline,
    isBulbSetLit,
    marqueePhase,
    perimeter,
    sampleOutline,
    signOutline,
    spaceEvenly,
} from "../WelcomeSignLayout";

/** Ray casting: true when `point` lies inside the closed polygon. */
function isInside(point: Point, polygon: readonly Point[]): boolean {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const a = polygon[i];
        const b = polygon[j];
        if (a.y > point.y !== b.y > point.y && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) {
            inside = !inside;
        }
    }
    return inside;
}

function corners(slot: Slot): Point[] {
    const halfWidth = slot.width / 2;
    const halfHeight = slot.height / 2;
    return [
        { x: slot.center.x - halfWidth, y: slot.center.y - halfHeight },
        { x: slot.center.x + halfWidth, y: slot.center.y - halfHeight },
        { x: slot.center.x + halfWidth, y: slot.center.y + halfHeight },
        { x: slot.center.x - halfWidth, y: slot.center.y + halfHeight },
    ];
}

const outer = sampleOutline(signOutline());
const face = sampleOutline(faceOutline());

describe("WelcomeSignLayout", () => {
    it("keeps the whole sign and its starburst inside the sign's box", () => {
        const { star } = WELCOME_SIGN;
        for (const point of outer) {
            expect(point.x).toBeGreaterThanOrEqual(0);
            expect(point.x).toBeLessThanOrEqual(WELCOME_SIGN.width);
            expect(point.y).toBeGreaterThanOrEqual(0);
            expect(point.y).toBeLessThanOrEqual(WELCOME_SIGN.height);
        }
        expect(star.center.y - star.outerRadius).toBeGreaterThanOrEqual(0);
    });

    it("sets the starburst off to one side, as on the Las Vegas sign", () => {
        expect(WELCOME_SIGN.star.center.x).toBeLessThan(WELCOME_SIGN.width / 2 - WELCOME_SIGN.star.outerRadius);
    });

    it("fits every word and the Sit Down button on the face", () => {
        for (const [name, slot] of Object.entries(WELCOME_SIGN.slots)) {
            for (const corner of corners(slot)) {
                expect({ name, inside: isInside(corner, face) }).toEqual({ name, inside: true });
            }
        }
    });

    it("rests every WELCOME disc on the sign without overlapping the next", () => {
        const discs = discCenters();
        const radius = WELCOME_SIGN.welcome.diameter / 2;
        expect(discs).toHaveLength(WELCOME_SIGN.welcome.letters.length);
        discs.forEach((disc, i) => {
            expect(isInside({ x: disc.x, y: disc.y + radius }, outer)).toBe(true);
            if (i > 0) {
                expect(disc.x - discs[i - 1].x).toBeGreaterThanOrEqual(2 * radius);
            }
        });
        expect((discs[0].x + discs[discs.length - 1].x) / 2).toBeCloseTo(WELCOME_SIGN.width / 2);
    });

    it("runs the bulbs round the border, between the sign's edge and its face", () => {
        const bulbs = bulbCenters();
        expect(bulbs.length % WELCOME_SIGN.marquee.phases).toBe(0);
        for (const bulb of bulbs) {
            expect(isInside(bulb, outer)).toBe(true);
            expect(isInside(bulb, face)).toBe(false);
        }
    });

    it("spaces the bulbs evenly", () => {
        const bulbs = bulbCenters();
        const gaps = bulbs.map((bulb, i) => Math.hypot(...diff(bulbs[(i + 1) % bulbs.length], bulb)));
        // Straight-line gaps cut the curves slightly, so allow a little slack on the target.
        for (const gap of gaps) {
            expect(gap).toBeGreaterThan(WELCOME_SIGN.bulb.spacing * 0.85);
            expect(gap).toBeLessThan(WELCOME_SIGN.bulb.spacing * 1.15);
        }
    });

    it("spaces points evenly round a square", () => {
        const square = [
            { x: 0, y: 0 },
            { x: 10, y: 0 },
            { x: 10, y: 10 },
            { x: 0, y: 10 },
        ];
        expect(perimeter(square)).toBe(40);
        expect(spaceEvenly(square, 8)).toEqual([
            { x: 0, y: 0 },
            { x: 5, y: 0 },
            { x: 10, y: 0 },
            { x: 10, y: 5 },
            { x: 10, y: 10 },
            { x: 5, y: 10 },
            { x: 0, y: 10 },
            { x: 0, y: 5 },
        ]);
    });

    it("steps the marquee one bulb at a time and wraps", () => {
        const { phases, stepMs } = WELCOME_SIGN.marquee;
        expect(marqueePhase(0)).toBe(0);
        expect(marqueePhase(stepMs - 1)).toBe(0);
        expect(marqueePhase(stepMs)).toBe(1);
        expect(marqueePhase(phases * stepMs)).toBe(0);
        expect(marqueePhase(-stepMs)).toBe(0);
    });

    it("lights one set of bulbs at a time, or every set when the marquee holds still", () => {
        const { phases, stepMs } = WELCOME_SIGN.marquee;
        const litSets = (isStill: boolean): number[] =>
            Array.from({ length: phases }, (_, phase) => phase).filter((phase) => isBulbSetLit(phase, stepMs, isStill));
        expect(litSets(false)).toEqual([1]);
        expect(litSets(true)).toHaveLength(phases);
    });

    it("eases a fade from 0 to 1 and holds there", () => {
        expect(easeOutCubic(-1)).toBe(0);
        expect(easeOutCubic(0)).toBe(0);
        expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
        expect(easeOutCubic(1)).toBe(1);
        expect(easeOutCubic(2)).toBe(1);
    });
});

function diff(a: Point, b: Point): [number, number] {
    return [a.x - b.x, a.y - b.y];
}
