export type CarpetMotifKind = "atom" | "tealBoomerang" | "goldBoomerang" | "starburst";

/** How many of each motif one carpet tile holds; the counts fill the tile's grid exactly. */
export const CARPET_MOTIF_MIX: Readonly<Record<CarpetMotifKind, number>> = {
    atom: 4,
    tealBoomerang: 3,
    goldBoomerang: 3,
    starburst: 6,
};

/** Motif dimensions in tile pixels. */
export const CARPET_MOTIF_SIZE = {
    orbitRadius: 40,
    orbitMinorRadius: 13,
    orbitLineWidth: 3,
    boomerangLength: 64,
    boomerangThickness: 14,
    starburstRadius: 24,
} as const;

/** `paintBoomerang` bows the arm by this share of its length, centred on the motif. */
const BOOMERANG_BOW = 0.28;
const boomerangReach = Math.hypot(
    CARPET_MOTIF_SIZE.boomerangLength / 2,
    (CARPET_MOTIF_SIZE.boomerangLength * BOOMERANG_BOW) / 2,
);

/** Radius, in tile pixels, of a circle about the motif's centre that holds it at any rotation. */
export const CARPET_MOTIF_REACH: Readonly<Record<CarpetMotifKind, number>> = {
    atom: CARPET_MOTIF_SIZE.orbitRadius + CARPET_MOTIF_SIZE.orbitLineWidth / 2,
    tealBoomerang: boomerangReach,
    goldBoomerang: boomerangReach,
    starburst: CARPET_MOTIF_SIZE.starburstRadius,
};

/** Cells per side of a carpet tile; each cell holds one motif. */
export const CARPET_GRID = 4;
/** Clear space kept round every motif, so no two touch even at the edge of their jitter. */
const MOTIF_MARGIN = 6;

export interface CarpetMotifPlacement {
    kind: CarpetMotifKind;
    x: number;
    y: number;
    rotation: number;
}

/**
 * Places the carpet's motifs one to a grid cell, shuffled and jittered so the pattern looks
 * scattered. A motif never leaves its cell, so none overlap, and none cross the tile's edge,
 * so the tile repeats without a seam.
 */
export function layoutCarpetMotifs(tileSize: number, random: () => number): CarpetMotifPlacement[] {
    const kinds = shuffle(expandMix(), random);
    if (kinds.length !== CARPET_GRID * CARPET_GRID) {
        throw new Error(`Carpet motif mix holds ${kinds.length} motifs for ${CARPET_GRID * CARPET_GRID} cells.`);
    }
    const cell = tileSize / CARPET_GRID;
    return kinds.map((kind, index) => {
        const slack = Math.max(0, cell / 2 - CARPET_MOTIF_REACH[kind] - MOTIF_MARGIN);
        const column = index % CARPET_GRID;
        const row = Math.floor(index / CARPET_GRID);
        return {
            kind,
            x: (column + 0.5) * cell + (random() * 2 - 1) * slack,
            y: (row + 0.5) * cell + (random() * 2 - 1) * slack,
            rotation: random() * Math.PI * 2,
        };
    });
}

function expandMix(): CarpetMotifKind[] {
    return (Object.keys(CARPET_MOTIF_MIX) as CarpetMotifKind[]).flatMap((kind) =>
        Array<CarpetMotifKind>(CARPET_MOTIF_MIX[kind]).fill(kind),
    );
}

/** Fisher-Yates, driven by the seeded generator so the carpet is the same on every load. */
function shuffle<T>(items: T[], random: () => number): T[] {
    for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
}
