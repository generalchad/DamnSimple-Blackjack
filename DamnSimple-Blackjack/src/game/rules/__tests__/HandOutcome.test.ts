// src/game/rules/__tests__/HandOutcome.test.ts
import { Card, Rank, Suit } from "../../Card";
import { GameResult } from "../../GameState";
import { evaluateHandOutcome, summarizeRoundResult } from "../HandOutcome";
import { HandForPayout } from "../Payouts";
import { DEFAULT_RULES_CONFIG, RulesConfig } from "../RulesConfig";

const card = (rank: Rank) => new Card(Suit.Hearts, rank);

function hand(bet: number, cards: Card[], overrides: Partial<HandForPayout> = {}): HandForPayout {
    return { bet, cards, isBlackjack: false, isSplitAces: false, ...overrides };
}

interface OutcomeCase {
    name: string;
    hand: HandForPayout;
    dealerScore: number;
    dealerHasBlackjack: boolean;
    expected: { result: GameResult; payout: number };
    config?: RulesConfig;
}

const outcomeCases: OutcomeCase[] = [
    {
        name: "pays a natural blackjack 3:2",
        hand: hand(10, [card(Rank.Ace), card(Rank.King)], { isBlackjack: true }),
        dealerScore: 20,
        dealerHasBlackjack: false,
        expected: { result: GameResult.PlayerBlackjack, payout: 25 },
    },
    {
        name: "pushes a natural blackjack against a dealer natural",
        hand: hand(10, [card(Rank.Ace), card(Rank.King)], { isBlackjack: true }),
        dealerScore: 21,
        dealerHasBlackjack: true,
        expected: { result: GameResult.Push, payout: 10 },
    },
    {
        name: "pays 1:1 for a two-card 21 without the natural flag",
        hand: hand(10, [card(Rank.Ace), card(Rank.King)]),
        dealerScore: 20,
        dealerHasBlackjack: false,
        expected: { result: GameResult.PlayerWins, payout: 20 },
    },
    {
        name: "pays split-aces 21 at 1:1 as a regular win",
        hand: hand(10, [card(Rank.Ace), card(Rank.King)], { isBlackjack: true, isSplitAces: true }),
        dealerScore: 20,
        dealerHasBlackjack: false,
        expected: { result: GameResult.PlayerWins, payout: 20 },
    },
    {
        name: "keeps a player bust as a dealer win even when the dealer also busts",
        hand: hand(10, [card(Rank.King), card(Rank.Queen), card(Rank.Five)]),
        dealerScore: 25,
        dealerHasBlackjack: false,
        expected: { result: GameResult.DealerWins, payout: 0 },
    },
    {
        name: "lets a dealer blackjack beat a non-natural 21",
        hand: hand(10, [card(Rank.Seven), card(Rank.Seven), card(Rank.Seven)]),
        dealerScore: 21,
        dealerHasBlackjack: true,
        expected: { result: GameResult.DealerWins, payout: 0 },
    },
    {
        name: "lets a dealer blackjack beat a standing hand",
        hand: hand(10, [card(Rank.King), card(Rank.Nine)]),
        dealerScore: 21,
        dealerHasBlackjack: true,
        expected: { result: GameResult.DealerWins, payout: 0 },
    },
    {
        name: "pays a standing hand when the dealer busts",
        hand: hand(10, [card(Rank.King), card(Rank.Nine)]),
        dealerScore: 25,
        dealerHasBlackjack: false,
        expected: { result: GameResult.PlayerWins, payout: 20 },
    },
    {
        name: "wins when the player's score is higher",
        hand: hand(10, [card(Rank.King), card(Rank.Nine)]),
        dealerScore: 18,
        dealerHasBlackjack: false,
        expected: { result: GameResult.PlayerWins, payout: 20 },
    },
    {
        name: "loses when the dealer's score is higher",
        hand: hand(10, [card(Rank.King), card(Rank.Eight)]),
        dealerScore: 19,
        dealerHasBlackjack: false,
        expected: { result: GameResult.DealerWins, payout: 0 },
    },
    {
        name: "pushes when scores are equal",
        hand: hand(10, [card(Rank.King), card(Rank.Nine)]),
        dealerScore: 19,
        dealerHasBlackjack: false,
        expected: { result: GameResult.Push, payout: 10 },
    },
    {
        name: "uses the supplied config for the natural payout ratio",
        hand: hand(10, [card(Rank.Ace), card(Rank.King)], { isBlackjack: true }),
        dealerScore: 20,
        dealerHasBlackjack: false,
        expected: { result: GameResult.PlayerBlackjack, payout: 22 },
        config: { ...DEFAULT_RULES_CONFIG, BLACKJACK_PAYOUT_RATIO: 1.2 },
    },
];

describe("evaluateHandOutcome", () => {
    it.each(outcomeCases)("$name", ({ hand: playerHand, dealerScore, dealerHasBlackjack, expected, config }) => {
        const outcome =
            config === undefined
                ? evaluateHandOutcome(playerHand, dealerScore, dealerHasBlackjack)
                : evaluateHandOutcome(playerHand, dealerScore, dealerHasBlackjack, config);

        expect(outcome).toEqual(expected);
    });
});

describe("summarizeRoundResult", () => {
    const cases: { name: string; results: GameResult[]; expected: GameResult }[] = [
        { name: "defaults to a dealer win for no hands", results: [], expected: GameResult.DealerWins },
        {
            name: "returns a dealer win when every hand lost",
            results: [GameResult.DealerWins],
            expected: GameResult.DealerWins,
        },
        {
            name: "returns a player win when a hand won",
            results: [GameResult.DealerWins, GameResult.PlayerWins],
            expected: GameResult.PlayerWins,
        },
        {
            name: "returns a player win when a hand had a blackjack",
            results: [GameResult.Push, GameResult.PlayerBlackjack],
            expected: GameResult.PlayerWins,
        },
        {
            name: "returns a push when no hand won but one pushed",
            results: [GameResult.DealerWins, GameResult.Push],
            expected: GameResult.Push,
        },
        {
            name: "prefers a win over a push",
            results: [GameResult.Push, GameResult.PlayerWins],
            expected: GameResult.PlayerWins,
        },
    ];

    it.each(cases)("$name", ({ results, expected }) => {
        expect(summarizeRoundResult(results)).toBe(expected);
    });
});
