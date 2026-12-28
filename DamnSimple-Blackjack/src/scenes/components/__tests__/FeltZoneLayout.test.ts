import { CHIP_DIAMETER } from "../../../Constants";
import { FeltZone, layoutSpot, layoutZoneChips, PlacedChips, zoneAt, zoneBeside, zoneOutline } from "../FeltZoneLayout";

const zone = (id: string, x: number, z: number, width = 2, depth = 1): FeltZone => ({ id, x, z, width, depth });

/** As the player sees it: two small spots either side of a wide one, above two large ones. */
const PAIR_LEFT = zone("pairLeft", 3, 0);
const TIE = zone("tie", 0, 0, 3);
const PAIR_RIGHT = zone("pairRight", -3, 0);
const LEFT = zone("left", 2, 1.5, 3.8, 1.8);
const RIGHT = zone("right", -2, 1.5, 3.8, 1.8);
const ZONES = [PAIR_LEFT, TIE, PAIR_RIGHT, LEFT, RIGHT];

describe("FeltZoneLayout", () => {
    it("finds the spot under a point, and none between spots", () => {
        expect(zoneAt(ZONES, 3.9, -0.4)).toBe(PAIR_LEFT);
        expect(zoneAt(ZONES, -2, 1.5)).toBe(RIGHT);
        expect(zoneAt(ZONES, 1.75, 0)).toBeNull();
        expect(zoneAt(ZONES, 0, -3)).toBeNull();
    });

    describe("zoneBeside", () => {
        it("moves across a row as the player sees it, and stops at the end", () => {
            expect(zoneBeside(ZONES, PAIR_LEFT, 1, 0)).toBe(TIE);
            expect(zoneBeside(ZONES, TIE, 1, 0)).toBe(PAIR_RIGHT);
            expect(zoneBeside(ZONES, TIE, -1, 0)).toBe(PAIR_LEFT);
            expect(zoneBeside(ZONES, LEFT, 1, 0)).toBe(RIGHT);
            expect(zoneBeside(ZONES, PAIR_RIGHT, 1, 0)).toBe(PAIR_RIGHT);
        });

        it("moves between rows to the spot most nearly above or below", () => {
            expect(zoneBeside(ZONES, LEFT, 0, 1)).toBe(PAIR_LEFT);
            expect(zoneBeside(ZONES, PAIR_RIGHT, 0, -1)).toBe(RIGHT);
            expect(zoneBeside(ZONES, TIE, 0, 1)).toBe(TIE);
        });

        it("reaches every spot from every other", () => {
            for (const start of ZONES) {
                const reached = new Set([start]);
                for (const from of reached) {
                    for (const [right, up] of [
                        [1, 0],
                        [-1, 0],
                        [0, 1],
                        [0, -1],
                    ]) {
                        reached.add(zoneBeside(ZONES, from, right, up));
                    }
                }
                expect(reached.size).toBe(ZONES.length);
            }
        });
    });

    describe("layoutZoneChips", () => {
        it.each([
            ["one chip", { stake: 5, winnings: 0 }],
            ["an uneven win", { stake: 65, winnings: 61.5 }],
            ["a fortune", { stake: 99_995, winnings: 799_960 }],
        ])("keeps %s inside its spot", (_, bets) => {
            for (const spot of ZONES) {
                const { chips, scale } = layoutZoneChips(spot, bets);
                expect(chips.length).toBeGreaterThan(0);
                expect(scale).toBeGreaterThan(0);
                expect(scale).toBeLessThanOrEqual(1);
                for (const { x, z } of chips) {
                    expect((Math.abs(x) + CHIP_DIAMETER / 2) * scale).toBeLessThan(spot.width / 2);
                    expect((Math.abs(z) + CHIP_DIAMETER / 2) * scale).toBeLessThan(spot.depth / 2);
                }
            }
        });

        it("keeps chips off the name printed on a spot", () => {
            const named = { ...LEFT, labelDepth: 0.6 };
            const { chips, scale } = layoutZoneChips(named, { stake: 50_045, winnings: 0 });
            const top = -LEFT.depth / 2 + named.labelDepth;
            for (const { z } of chips) {
                expect((z - CHIP_DIAMETER / 2) * scale).toBeGreaterThan(top);
                expect((z + CHIP_DIAMETER / 2) * scale).toBeLessThan(LEFT.depth / 2);
            }
        });

        it("draws a small bet at full size, and nothing for no bet", () => {
            expect(layoutZoneChips(TIE, { stake: 25, winnings: 0 }).scale).toBe(1);
            expect(layoutZoneChips(TIE, { stake: 0, winnings: 0 }).chips).toEqual([]);
        });
    });

    it("keeps other players' chips beside the player's own, smaller and on the same spot", () => {
        for (const spot of ZONES) {
            const { own, others } = layoutSpot(spot, { stake: 500, winnings: 500, backing: 25, others: 45_545 });
            const edges = ({ chips, scale, x }: PlacedChips): number[] =>
                chips.flatMap((chip) => [-1, 1].map((side) => x + (chip.x + (side * CHIP_DIAMETER) / 2) * scale));
            expect(others.scale).toBeLessThan(1);
            // The player's right is toward -X.
            expect(Math.max(...edges(others))).toBeLessThan(Math.min(...edges(own)));
            expect(Math.min(...edges(others))).toBeGreaterThan(-spot.width / 2);
            expect(Math.max(...edges(own))).toBeLessThan(spot.width / 2);
        }
        expect(layoutSpot(TIE, { stake: 25, winnings: 0 })).toMatchObject({
            own: { x: 0, scale: 1 },
            others: { chips: [] },
        });
    });

    it("outlines a spot with rounded corners that touch every side", () => {
        const points = zoneOutline(LEFT, 0, 0.2);
        expect(Math.max(...points.map(({ x }) => x))).toBeCloseTo(LEFT.width / 2);
        expect(Math.min(...points.map(({ x }) => x))).toBeCloseTo(-LEFT.width / 2);
        expect(Math.max(...points.map(({ z }) => z))).toBeCloseTo(LEFT.depth / 2);
        expect(Math.min(...points.map(({ z }) => z))).toBeCloseTo(-LEFT.depth / 2);
        const isCorner = points.some(
            ({ x, z }) => Math.abs(x) > LEFT.width / 2 - 0.01 && Math.abs(z) > LEFT.depth / 2 - 0.01,
        );
        expect(isCorner).toBe(false);
    });
});
