import { Card } from "./Card";

/**
 * Narrow visual-sequencing interface through which game logic awaits
 * card dealing, layout, and flip animations without depending on Babylon.js
 * or CardVisualizer directly.
 */
export interface AnimationSink {
    cardDealt(
        card: Card,
        indexInHand: number,
        isPlayer: boolean,
        handIndex: number,
        faceUp: boolean
    ): Promise<void>;
    renderCards(isRestoring?: boolean): Promise<void>;
    flipCard(card: Card): Promise<void>;
}

/** Default no-op animation sink that resolves every visual step immediately. */
export const NOOP_ANIMATION_SINK: AnimationSink = {
    cardDealt: () => Promise.resolve(),
    renderCards: () => Promise.resolve(),
    flipCard: (card: Card) => card.flip(),
};
