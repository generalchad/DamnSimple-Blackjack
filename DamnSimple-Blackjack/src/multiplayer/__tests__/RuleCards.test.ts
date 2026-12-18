import { Rank, Suit } from "../../game/Card";
import { InternalCard } from "../TableTypes";
import { toRuleCard, toRuleCards } from "../RuleCards";

describe("RuleCards", () => {
    it("preserves suit, rank, and face state", () => {
        const faceUp: InternalCard = { id: "c-1", suit: Suit.Hearts, rank: Rank.Ace, faceUp: true };
        const faceDown: InternalCard = { id: "c-2", suit: Suit.Spades, rank: Rank.King, faceUp: false };

        const ruleFaceUp = toRuleCard(faceUp);
        expect(ruleFaceUp.getSuit()).toBe(Suit.Hearts);
        expect(ruleFaceUp.getRank()).toBe(Rank.Ace);
        expect(ruleFaceUp.isFaceUp()).toBe(true);

        const ruleFaceDown = toRuleCard(faceDown);
        expect(ruleFaceDown.getSuit()).toBe(Suit.Spades);
        expect(ruleFaceDown.getRank()).toBe(Rank.King);
        expect(ruleFaceDown.isFaceUp()).toBe(false);
    });

    it("preserves order when converting a list", () => {
        const cards: InternalCard[] = [
            { id: "c-1", suit: Suit.Hearts, rank: Rank.Two, faceUp: true },
            { id: "c-2", suit: Suit.Diamonds, rank: Rank.Ten, faceUp: false },
            { id: "c-3", suit: Suit.Clubs, rank: Rank.Ace, faceUp: true },
        ];

        const ruleCards = toRuleCards(cards);

        expect(ruleCards.map((card) => [card.getSuit(), card.getRank(), card.isFaceUp()])).toEqual([
            [Suit.Hearts, Rank.Two, true],
            [Suit.Diamonds, Rank.Ten, false],
            [Suit.Clubs, Rank.Ace, true],
        ]);
    });

    it("does not mutate the input cards", () => {
        const cards: readonly InternalCard[] = [
            { id: "c-1", suit: Suit.Hearts, rank: Rank.Nine, faceUp: true },
            { id: "c-2", suit: Suit.Spades, rank: Rank.Ace, faceUp: false },
        ];
        const before = JSON.stringify(cards);

        toRuleCards(cards);

        expect(JSON.stringify(cards)).toBe(before);
    });
});
