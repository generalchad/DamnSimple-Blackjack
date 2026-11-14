import { Constants } from "../../../Constants";
import { deckStackHeight } from "../DeckStack";

const CARDS_PER_DECK = 52;

describe("deckStackHeight", () => {
    it("grows by one card thickness per card", () => {
        expect(deckStackHeight(10) - deckStackHeight(9)).toBeCloseTo(Constants.DECK_CARD_THICKNESS);
    });

    it("is flat when the shoe is empty", () => {
        expect(deckStackHeight(0)).toBe(0);
        expect(deckStackHeight(-3)).toBe(0);
    });

    it("keeps the largest shoe low enough for the top-down camera", () => {
        // Above one card width the stack leans far enough in perspective to leave the screen.
        expect(deckStackHeight(Constants.MAX_NUM_DECKS * CARDS_PER_DECK)).toBeLessThan(Constants.CARD_WIDTH);
    });
});
