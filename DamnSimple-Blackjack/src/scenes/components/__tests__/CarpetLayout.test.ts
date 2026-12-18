import { CARPET_GRID, CARPET_MOTIF_MIX, CARPET_MOTIF_REACH, layoutCarpetMotifs } from "../CarpetLayout";
import { createSeededRandom } from "../SeededRandom";

const TILE = 512;

describe("layoutCarpetMotifs", () => {
    const seeds = [1, 7, 1964, 20261217];

    it("fills every cell with the motif mix", () => {
        const motifs = layoutCarpetMotifs(TILE, createSeededRandom(1964));
        expect(motifs).toHaveLength(CARPET_GRID * CARPET_GRID);
        for (const [kind, count] of Object.entries(CARPET_MOTIF_MIX)) {
            expect(motifs.filter((motif) => motif.kind === kind)).toHaveLength(count);
        }
    });

    it.each(seeds)("keeps every motif inside the tile (seed %i)", (seed) => {
        for (const { kind, x, y } of layoutCarpetMotifs(TILE, createSeededRandom(seed))) {
            const reach = CARPET_MOTIF_REACH[kind];
            expect(x - reach).toBeGreaterThanOrEqual(0);
            expect(y - reach).toBeGreaterThanOrEqual(0);
            expect(x + reach).toBeLessThanOrEqual(TILE);
            expect(y + reach).toBeLessThanOrEqual(TILE);
        }
    });

    it.each(seeds)("never lets two motifs touch, across tile edges too (seed %i)", (seed) => {
        const motifs = layoutCarpetMotifs(TILE, createSeededRandom(seed));
        motifs.forEach((a, i) => {
            motifs.slice(i + 1).forEach((b) => {
                for (const dx of [-TILE, 0, TILE]) {
                    for (const dy of [-TILE, 0, TILE]) {
                        const gap = Math.hypot(a.x - b.x - dx, a.y - b.y - dy);
                        expect(gap).toBeGreaterThan(CARPET_MOTIF_REACH[a.kind] + CARPET_MOTIF_REACH[b.kind]);
                    }
                }
            });
        });
    });

    it("lays the carpet out the same on every load", () => {
        expect(layoutCarpetMotifs(TILE, createSeededRandom(1964))).toEqual(
            layoutCarpetMotifs(TILE, createSeededRandom(1964)),
        );
    });
});
