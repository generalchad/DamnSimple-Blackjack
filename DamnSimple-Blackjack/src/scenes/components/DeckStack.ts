import { Constants } from "../../Constants";

/**
 * Height of the deck from the felt to the back of its top card.
 * The deck mesh and the deal animation both read this, so a dealt card
 * always leaves from where the top of the deck is drawn.
 */
export function deckStackHeight(cardsRemaining: number): number {
    return Math.max(0, cardsRemaining) * Constants.DECK_CARD_THICKNESS;
}
