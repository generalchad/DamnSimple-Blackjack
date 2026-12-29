import { ENCLOSURE_HEIGHTS } from "../../../casino/floor/CasinoMap";
import { SCENE_UNITS_PER_METRE, TABLE_TOP_HEIGHT } from "../../../casino/floor/StationPlacement";
import { Constants } from "../../../Constants";
import { EYE_HEIGHT, frameFelt } from "../../components/FeltFraming";
import type { FeltArea } from "../../components/FeltZoneLayout";
import { BACCARAT_VIEW, BACCARAT_ZONES, BEAD_PLATE, cardPlace, MESSAGE, placeBeads, TOTALS } from "../BaccaratLayout";

const SIDES = ["player", "banker"] as const;
const CARDS: FeltArea[] = SIDES.flatMap((side) =>
    [0, 1, 2].map((index) => {
        const { x, z, isSideways } = cardPlace(side, index);
        const [width, depth] = [Constants.CARD_WIDTH, Constants.CARD_HEIGHT];
        return isSideways ? { x, z, width: depth, depth: width } : { x, z, width, depth };
    }),
);
const EVERYTHING: FeltArea[] = [...BACCARAT_ZONES, ...CARDS, MESSAGE, ...Object.values(TOTALS), BEAD_PLATE];

describe("BaccaratLayout", () => {
    it("keeps the player's eyes under the ceiling", () => {
        expect(TABLE_TOP_HEIGHT + EYE_HEIGHT / SCENE_UNITS_PER_METRE).toBeLessThan(ENCLOSURE_HEIGHTS.walls - 0.1);
    });

    it("lets nothing on the felt cover anything else", () => {
        EVERYTHING.forEach((area, index) => {
            for (const other of EVERYTHING.slice(index + 1)) {
                const apart =
                    Math.abs(area.x - other.x) - (area.width + other.width) / 2 > 0.01 ||
                    Math.abs(area.z - other.z) - (area.depth + other.depth) / 2 > 0.01;
                expect([area, other, apart]).toEqual([area, other, true]);
            }
        });
    });

    it("fills the scoreboard down each column, and drops the oldest column when it is full", () => {
        const winners = Array.from({ length: 38 }, (_, coup) => coup);
        expect(placeBeads(winners.slice(0, 8)).slice(5)).toEqual([
            { winner: 5, column: 0, row: 5 },
            { winner: 6, column: 1, row: 0 },
            { winner: 7, column: 1, row: 1 },
        ]);
        expect(placeBeads(winners.slice(0, 36))).toHaveLength(36);
        const full = placeBeads(winners);
        expect(full[0]).toEqual({ winner: 6, column: 0, row: 0 });
        expect(full[full.length - 1]).toEqual({ winner: 37, column: 5, row: 1 });
        expect(placeBeads([])).toEqual([]);
    });

    it.each([
        [16 / 9, 0.12],
        [844 / 390, 0.18],
        [4 / 3, 0.1],
        [390 / 844, 0.2],
    ])("keeps everything in view above the buttons on a screen %d wide for its height", (aspect, covered) => {
        const { fieldOfView, z } = frameFelt(BACCARAT_VIEW, aspect, covered);
        const halfDepth = EYE_HEIGHT * Math.tan(fieldOfView / 2);
        const lowestSeen = z + halfDepth - covered * 2 * halfDepth;
        for (const area of EVERYTHING) {
            expect(Math.abs(area.x) + area.width / 2).toBeLessThan(halfDepth * aspect);
            expect(area.z - area.depth / 2).toBeGreaterThan(z - halfDepth);
            expect(area.z + area.depth / 2).toBeLessThan(lowestSeen);
        }
    });
});
