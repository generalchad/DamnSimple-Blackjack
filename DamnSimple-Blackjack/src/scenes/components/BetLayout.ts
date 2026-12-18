import { CHIP_DIAMETER, CHIP_THICKNESS } from "../../Constants";
import { ChipDenomination, ChipStack, chipStacks } from "../../ui/BetChips";

/**
 * Where the chips go on the felt. Everything that decides the spot lives here, so moving the
 * stakes, for another seat or another table, is a change to this file and nothing else.
 * World axes: +X is the player's left, -Z is toward the dealer, +Y is up from the felt.
 */

/** Where a hand's cards lie, in world units. */
export interface HandAnchor {
    /** The middle of the cards. */
    x: number;
    y: number;
    z: number;
    /** The z of the cards' edge nearest the dealer. */
    farEdgeZ: number;
    /** How large the hand is drawn: 1 for a hand in play, less for a waiting split hand. */
    scale: number;
}

/** Tells the chips where the hands are. */
export interface HandAnchorSource {
    /** Where a hand's cards lie once they settle, or null when there is no such hand. */
    getPlayerHandAnchor(handIndex: number): HandAnchor | null;
    /** Where a lone new hand is dealt: the spot a bet takes before any card is down. */
    getSeatAnchor(): HandAnchor;
}

/** The money in front of one hand. */
export interface HandBets {
    stake: number;
    winnings: number;
    insurance: number;
}

/** One chip, placed relative to its hand's bet spot and before the spot's scale. */
export interface ChipPlacement {
    denomination: ChipDenomination;
    x: number;
    y: number;
    z: number;
}

/** A hand's bet spot on the felt: the middle of its stake and how large its chips are drawn. */
export interface BetSpot {
    x: number;
    z: number;
    scale: number;
}

/** Felt left between the cards' far edge and the chips. */
const CARD_CLEARANCE = 0.12;
const STACK_GAP = 0.05;
/** Between the stake and the winnings or the insurance beside it. */
const GROUP_GAP = 0.2;
/**
 * Each chip sits this far toward the dealer from the one below it. The camera looks straight
 * down, so a neat stack shows only its top chip; a lean shows every chip's rim.
 */
const STACK_LEAN = 0.05;
/** How far a chip strays sideways in a stack, so it looks placed by hand. */
const STACK_JITTER = 0.012;
/** How wide a hand's chips may spread when no other hand is near. */
const OPEN_ROOM = 3.6;

/**
 * What a hand has on the felt. While it plays, its stake. Once it settles, a loss leaves nothing,
 * a push leaves the stake and a win leaves the stake with its winnings beside it.
 * @param settledPayout What the settlement returned, stake included, or null while the hand plays.
 */
export function handBets(bet: number, settledPayout: number | null, insurance: number = 0): HandBets {
    if (settledPayout === null) {
        return { stake: bet, winnings: 0, insurance };
    }
    if (settledPayout <= 0) {
        return { stake: 0, winnings: 0, insurance };
    }
    return { stake: bet, winnings: Math.max(0, settledPayout - bet), insurance };
}

/**
 * Lays a hand's chips out in one row centred on its bet spot. From the player's left: the
 * insurance, the stake, then the winnings. Each amount is a run of stacks, largest value first.
 */
export function layoutHandBets(bets: HandBets): ChipPlacement[] {
    const groups = [bets.insurance, bets.stake, bets.winnings]
        .map((amount) => chipStacks(amount))
        .filter((stacks) => stacks.length > 0);
    const totalWidth =
        groups.reduce((sum, stacks) => sum + rowWidth(stacks.length), 0) + Math.max(0, groups.length - 1) * GROUP_GAP;
    let leftEdge = totalWidth / 2;
    return groups.flatMap((stacks) => {
        const width = rowWidth(stacks.length);
        const placements = layoutRow(stacks, leftEdge - width / 2);
        leftEdge -= width + GROUP_GAP;
        return placements;
    });
}

/** How far a layout reaches from its spot, sideways, chip edges included. Zero when it is empty. */
export function layoutHalfWidth(chips: readonly ChipPlacement[]): number {
    if (chips.length === 0) {
        return 0;
    }
    return Math.max(...chips.map((chip) => Math.abs(chip.x))) + CHIP_DIAMETER / 2;
}

/**
 * How wide hand `index`'s chips may spread before they meet a neighbour's: the distance to the
 * nearest other hand, less a gap. Every hand's chips share one row on the felt, so only the
 * sideways distance counts.
 */
export function roomForHand(anchors: readonly HandAnchor[], index: number): number {
    const own = anchors[index];
    const distances = anchors.filter((_, other) => other !== index).map((other) => Math.abs(other.x - own.x));
    return distances.length === 0 ? OPEN_ROOM : Math.min(OPEN_ROOM, Math.min(...distances) - GROUP_GAP);
}

/** How far a hand's chips must shrink to spread no wider than `room`: 1 when they already fit. */
export function fitToRoom(halfWidth: number, anchorScale: number, room: number): number {
    const naturalHalfWidth = halfWidth * anchorScale;
    return naturalHalfWidth > room / 2 ? Math.max(0, room / 2) / naturalHalfWidth : 1;
}

/**
 * Puts a hand's bet spot just beyond its cards, toward the dealer and centred on them.
 * @param fit How far the chips shrink to fit beside their neighbours, from `fitToRoom`.
 */
export function betSpotForHand(anchor: HandAnchor, fit: number): BetSpot {
    const scale = anchor.scale * fit;
    return {
        x: anchor.x,
        z: anchor.farEdgeZ - CARD_CLEARANCE * anchor.scale - (CHIP_DIAMETER / 2) * scale,
        scale,
    };
}

/**
 * Where a hand drawn above or below the felt appears to sit on it, seen from the camera. Waiting
 * split hands float below the table top, so their chips go where the camera shows them.
 */
export function projectOntoFelt(anchor: HandAnchor, camera: { x: number; y: number; z: number }): HandAnchor {
    const height = camera.y - anchor.y;
    if (height <= 0) {
        return { ...anchor, y: 0 };
    }
    const t = camera.y / height;
    return {
        x: camera.x + (anchor.x - camera.x) * t,
        y: 0,
        z: camera.z + (anchor.z - camera.z) * t,
        farEdgeZ: camera.z + (anchor.farEdgeZ - camera.z) * t,
        scale: anchor.scale * t,
    };
}

function rowWidth(stackCount: number): number {
    return stackCount === 0 ? 0 : stackCount * CHIP_DIAMETER + (stackCount - 1) * STACK_GAP;
}

function layoutRow(stacks: ChipStack[], centerX: number): ChipPlacement[] {
    const pitch = CHIP_DIAMETER + STACK_GAP;
    return stacks.flatMap((stack, index) => {
        const stackX = centerX + ((stacks.length - 1) / 2 - index) * pitch;
        return Array.from({ length: stack.count }, (_, level) => ({
            denomination: stack.denomination,
            x: stackX + Math.sin(level * 2.4) * STACK_JITTER,
            y: (level + 0.5) * CHIP_THICKNESS,
            z: -level * STACK_LEAN,
        }));
    });
}
