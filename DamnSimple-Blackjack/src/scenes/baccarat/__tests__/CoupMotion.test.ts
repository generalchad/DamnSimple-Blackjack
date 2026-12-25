import { planCoup, progressAt } from "../CoupMotion";

describe("planCoup", () => {
    it.each([4, 5, 6])("deals and turns every one of %i cards before it ends", (count) => {
        const { cards, duration } = planCoup(count);
        expect(cards).toHaveLength(count);
        for (const card of cards) {
            expect(progressAt(card, 0).turned).toBe(0);
            expect(progressAt(card, card.turns).dealt).toBe(1);
            expect(progressAt(card, duration)).toEqual({ dealt: 1, turned: 1 });
        }
    });

    it("deals in order, turns Player's cards before Banker's, and one card at a time", () => {
        const { cards } = planCoup(6);
        expect([...cards].sort((a, b) => a.leaves - b.leaves)).toEqual(cards);
        const turning = cards.map((_, index) => index).sort((a, b) => cards[a].turns - cards[b].turns);
        expect(turning).toEqual([0, 2, 1, 3, 4, 5]);
        turning.slice(1).forEach((card, index) => {
            expect(progressAt(cards[turning[index]], cards[card].turns).turned).toBe(1);
        });
    });

    it("leaves a third card in the shoe until every other card can be read", () => {
        const { cards } = planCoup(6);
        for (const third of [4, 5]) {
            for (const earlier of cards.slice(0, third)) {
                expect(progressAt(earlier, cards[third].leaves).turned).toBe(1);
            }
        }
    });
});
