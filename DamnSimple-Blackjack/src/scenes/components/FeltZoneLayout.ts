import { CHIP_DIAMETER } from "../../Constants";
import { ChipPlacement, layoutHalfWidth, layoutHandBets } from "./BetLayout";

/**
 * A flat rectangle on the felt, by its middle. In scene units from the middle of the table: +X is the player's left,
 * and -Z is toward the dealer.
 */
export interface FeltArea {
    readonly x: number;
    readonly z: number;
    readonly width: number;
    readonly depth: number;
}

/** A betting spot painted on the felt. */
export interface FeltZone extends FeltArea {
    /** The id of the bet it takes. */
    readonly id: string;
    /** How much of its depth, on the dealer's side, its printed name takes. Chips stay off that. */
    readonly labelDepth?: number;
    /** How much of its width, on the player's left, its printed name takes instead. */
    readonly labelWidth?: number;
}

/** What lies on one spot, in chips. */
export interface ZoneChips {
    readonly stake: number;
    readonly winnings: number;
    /** Chips beside the stake that back it, as Odds do. */
    readonly backing?: number;
    /** What everyone else at the table has on the spot. */
    readonly others?: number;
}

/** Chips placed from the middle of their spot, and how large to draw them. */
export interface ZoneChipLayout {
    readonly chips: readonly ChipPlacement[];
    readonly scale: number;
}

/** How round the corners of a spot are, on the felt and in the mark round it. */
export const ZONE_CORNER = 0.16;
/** Felt left between the chips and the edge of their spot. */
const EDGE_ROOM = 0.08;
/** Other players' chips lie at the player's right end of a spot, in this much of its width and never more than that. */
const OTHERS_SHARE = 0.38;
const OTHERS_WIDTH = 0.52;

/** The spot at a point on the felt, or null between spots. */
export function zoneAt(zones: readonly FeltZone[], x: number, z: number): FeltZone | null {
    return (
        zones.find((zone) => Math.abs(x - zone.x) <= zone.width / 2 && Math.abs(z - zone.z) <= zone.depth / 2) ?? null
    );
}

/**
 * The next spot in one direction as the player sees the table, or the same spot when there is none.
 * @param right 1 for right, -1 for left, or 0.
 * @param up 1 for up, toward the dealer, -1 for down, or 0.
 */
export function zoneBeside(zones: readonly FeltZone[], from: FeltZone, right: number, up: number): FeltZone {
    let nearest = from;
    let leastEffort = Infinity;
    for (const zone of zones) {
        const [dx, dz] = [from.x - zone.x, from.z - zone.z];
        const [halfWidths, halfDepths] = [(from.width + zone.width) / 2, (from.depth + zone.depth) / 2];
        const ahead = dx * right + dz * up;
        const isInLine = right === 0 ? Math.abs(dx) < halfWidths : Math.abs(dz) < halfDepths;
        // Spots differ much in width, so the space between their edges counts, and then how far off the middle one is.
        const space = ahead - (right === 0 ? halfDepths : halfWidths);
        const effort = space + 0.1 * (Math.abs(dx * up) + Math.abs(dz * right));
        if (ahead > 0 && isInLine && effort < leastEffort) {
            nearest = zone;
            leastEffort = effort;
        }
    }
    return nearest;
}

/** Chips from a middle that is this far from the middle of their spot. */
export interface PlacedChips extends ZoneChipLayout {
    readonly x: number;
}

/** Lays out everything on a spot. Other players' chips are smaller, so that the player's own stand out. */
export function layoutSpot(
    zone: FeltZone,
    { others = 0, ...own }: ZoneChips,
): { readonly own: PlacedChips; readonly others: PlacedChips } {
    const { labelWidth = 0 } = zone;
    const free = zone.width - labelWidth;
    const width = others === 0 ? 0 : Math.min(OTHERS_WIDTH, free * OTHERS_SHARE);
    return {
        own: { x: (width - labelWidth) / 2, ...layoutZoneChips({ ...zone, width: free - width }, own) },
        others: {
            x: (width - zone.width) / 2,
            ...layoutZoneChips({ ...zone, width }, { stake: others, winnings: 0 }),
        },
    };
}

/** Lays a spot's stake and winnings side by side, small enough to stay inside it. */
export function layoutZoneChips(
    { width, depth, labelDepth = 0 }: FeltZone,
    { stake, winnings, backing = 0 }: ZoneChips,
): ZoneChipLayout {
    const chips = layoutHandBets({ stake, winnings, insurance: backing });
    if (chips.length === 0) {
        return { chips, scale: 1 };
    }
    // Stacks lean toward the dealer, so their middle is not where their lowest chip lies.
    const lean = Math.min(...chips.map(({ z }) => z));
    const scale = Math.min(
        1,
        (width - 2 * EDGE_ROOM) / (2 * layoutHalfWidth(chips)),
        (depth - labelDepth - 2 * EDGE_ROOM) / (CHIP_DIAMETER - lean),
    );
    const middle = lean / 2 - labelDepth / 2 / scale;
    return { chips: chips.map((chip) => ({ ...chip, z: chip.z - middle })), scale };
}

/** The four corners of a spot, each rounded, as points in order round its edge. */
export function zoneOutline({ width, depth }: FeltZone, inset: number, radius: number): { x: number; z: number }[] {
    const [halfWidth, halfDepth] = [width / 2 - inset, depth / 2 - inset];
    const round = Math.max(0, Math.min(radius - inset, halfWidth, halfDepth));
    const steps = 6;
    return [0, 1, 2, 3].flatMap((corner) =>
        Array.from({ length: steps + 1 }, (_, step) => {
            const angle = ((corner + step / steps) * Math.PI) / 2;
            const [signX, signZ] = [corner === 0 || corner === 3 ? 1 : -1, corner < 2 ? 1 : -1];
            return {
                x: signX * (halfWidth - round) + round * Math.cos(angle),
                z: signZ * (halfDepth - round) + round * Math.sin(angle),
            };
        }),
    );
}
