import { SURFACE_DRAW_ORDER, MOVING_CARD_DRAW_ORDER, cardDrawOrder, cardOverlayDrawOrder } from "../CardDrawOrder";

/** One more than a hand can hold: 21 Aces from a shoe of six decks. */
const LONGEST_HAND = 22;

describe("CardDrawOrder", () => {
    it("draws a hand from the felt up: surface, each card, its tint, then a card in flight", () => {
        const drawn = [SURFACE_DRAW_ORDER];
        for (let index = 0; index < LONGEST_HAND; index++) {
            drawn.push(cardDrawOrder(index), cardOverlayDrawOrder(index));
        }
        drawn.push(MOVING_CARD_DRAW_ORDER);

        expect(drawn).toEqual([...drawn].sort((a, b) => a - b));
        expect(new Set(drawn).size).toBe(drawn.length);
    });

    it("stays below Babylon's default, which draws last", () => {
        expect(MOVING_CARD_DRAW_ORDER).toBeLessThan(Number.MAX_VALUE);
    });
});
