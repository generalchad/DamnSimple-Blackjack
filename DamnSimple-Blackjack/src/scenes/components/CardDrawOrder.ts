/**
 * Draw order for see-through meshes, used as Babylon's `alphaIndex`: lower draws first, and
 * only meshes in the same rendering group are compared. Cards write no depth, so anything
 * drawn after a card paints over it. A mesh left at Babylon's default draws last of all.
 */

/** Shadows and signs that lie on the felt or floor, under every card. */
export const SURFACE_DRAW_ORDER = 0;

/** A card in flight passes over every card already on the table. */
export const MOVING_CARD_DRAW_ORDER = 1000;

const FIRST_CARD_DRAW_ORDER = 100;
/** Each card takes two places: itself, then the tint that may lie on it. */
const PLACES_PER_CARD = 2;

/** Later cards in a hand lie on earlier ones. */
export function cardDrawOrder(indexInHand: number): number {
    return FIRST_CARD_DRAW_ORDER + indexInHand * PLACES_PER_CARD;
}

/** A dimmed or busted tint covers its own card, but not the next card in the hand. */
export function cardOverlayDrawOrder(indexInHand: number): number {
    return cardDrawOrder(indexInHand) + 1;
}
