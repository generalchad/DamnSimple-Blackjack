import { BlackjackGame } from "../BlackjackGame";
import { Card, Rank, Suit } from "../Card";
import { GameResult, GameState } from "../GameState";
import { NOOP_ANIMATION_SINK } from "../animation";

class MemoryStorage implements Storage {
    private store: Map<string, string> = new Map();

    public get length(): number {
        return this.store.size;
    }

    public clear(): void {
        this.store.clear();
    }

    public getItem(key: string): string | null {
        return this.store.has(key) ? this.store.get(key)! : null;
    }

    public key(index: number): string | null {
        return Array.from(this.store.keys())[index] ?? null;
    }

    public removeItem(key: string): void {
        this.store.delete(key);
    }

    public setItem(key: string, value: string): void {
        this.store.set(String(key), String(value));
    }
}

interface SettlementScenario {
    name: string;
    dealerHole: Rank;
    playerCard1: Rank;
    dealerUp: Rank;
    playerCard2: Rank;
    extraCards?: Rank[];
    act?: (game: BlackjackGame) => Promise<void>;
    expectedFundsDelta: number;
    expectedGameResult?: GameResult;
    expectedHandResults: GameResult[];
    expectedInsuranceMessage?: string;
    assertExtra?: (game: BlackjackGame) => void;
}

const SUITS = [Suit.Clubs, Suit.Hearts, Suit.Spades, Suit.Diamonds];

describe("RoundSettlement outcomes", () => {
    let mockStorage: MemoryStorage;
    let consoleLogSpy: jest.SpyInstance;
    let consoleInfoSpy: jest.SpyInstance;
    let consoleDebugSpy: jest.SpyInstance;
    let consoleWarnSpy: jest.SpyInstance;

    beforeEach(() => {
        mockStorage = new MemoryStorage();
        Object.defineProperty(globalThis, "localStorage", {
            value: mockStorage,
            configurable: true,
            writable: true,
        });
        consoleLogSpy = jest.spyOn(console, "log").mockImplementation(() => {});
        consoleInfoSpy = jest.spyOn(console, "info").mockImplementation(() => {});
        consoleDebugSpy = jest.spyOn(console, "debug").mockImplementation(() => {});
        consoleWarnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
    });

    afterEach(() => {
        consoleLogSpy.mockRestore();
        consoleInfoSpy.mockRestore();
        consoleDebugSpy.mockRestore();
        consoleWarnSpy.mockRestore();
    });

    /**
     * Deals a deterministic initial 4-card sequence through startNewGameAsync:
     * 1. Dealer hole card (face down)
     * 2. Player card 1 (face up)
     * 3. Dealer upcard (face up)
     * 4. Player card 2 (face up)
     */
    const startHandWithCards = async (
        game: BlackjackGame,
        bet: number,
        dealerHole: Card,
        playerCard1: Card,
        dealerUp: Card,
        playerCard2: Card,
        extraCards: Card[] = [],
    ): Promise<void> => {
        const sequence = [dealerHole, playerCard1, dealerUp, playerCard2, ...extraCards];
        const handManager = game.getHandManager();
        jest.spyOn(handManager, "drawCard").mockImplementation(() => {
            return sequence.shift();
        });

        const started = await game.getGameActions().startNewGameAsync(bet);
        expect(started).toBe(true);
    };

    const scenarios: SettlementScenario[] = [
        {
            name: "win (player 20 vs dealer 18)",
            dealerHole: Rank.Eight,
            playerCard1: Rank.Ten,
            dealerUp: Rank.Ten,
            playerCard2: Rank.Queen,
            act: (game) => game.playerStand(),
            expectedFundsDelta: 20,
            expectedGameResult: GameResult.PlayerWins,
            expectedHandResults: [GameResult.PlayerWins],
        },
        {
            name: "loss (player 18 vs dealer 20)",
            dealerHole: Rank.Ten,
            playerCard1: Rank.Ten,
            dealerUp: Rank.Queen,
            playerCard2: Rank.Eight,
            act: (game) => game.playerStand(),
            expectedFundsDelta: -20,
            expectedGameResult: GameResult.DealerWins,
            expectedHandResults: [GameResult.DealerWins],
        },
        {
            name: "push (player 19 vs dealer 19)",
            dealerHole: Rank.Nine,
            playerCard1: Rank.Ten,
            dealerUp: Rank.Ten,
            playerCard2: Rank.Nine,
            act: (game) => game.playerStand(),
            expectedFundsDelta: 0,
            expectedGameResult: GameResult.Push,
            expectedHandResults: [GameResult.Push],
        },
        {
            name: "dealer bust (player 18 stands; dealer 16 draws King to 26)",
            dealerHole: Rank.Six,
            playerCard1: Rank.Ten,
            dealerUp: Rank.Ten,
            playerCard2: Rank.Eight,
            extraCards: [Rank.King],
            act: (game) => game.playerStand(),
            expectedFundsDelta: 20,
            expectedGameResult: GameResult.PlayerWins,
            expectedHandResults: [GameResult.PlayerWins],
        },
        {
            name: "both blackjack (player natural 21 vs dealer natural 21)",
            dealerHole: Rank.King,
            playerCard1: Rank.Ace,
            dealerUp: Rank.Ace,
            playerCard2: Rank.Queen,
            expectedFundsDelta: 0,
            expectedHandResults: [GameResult.Push],
        },
        {
            name: "natural (player natural 21 vs dealer 18, pays 3:2)",
            dealerHole: Rank.Eight,
            playerCard1: Rank.Ace,
            dealerUp: Rank.Ten,
            playerCard2: Rank.King,
            expectedFundsDelta: 30,
            expectedGameResult: GameResult.PlayerWins,
            expectedHandResults: [GameResult.PlayerBlackjack],
        },
        {
            name: "split-aces 21 (two 21s vs dealer 18, pays 1:1 per hand)",
            dealerHole: Rank.Eight,
            playerCard1: Rank.Ace,
            dealerUp: Rank.Ten,
            playerCard2: Rank.Ace,
            extraCards: [Rank.King, Rank.Queen],
            act: (game) => game.playerSplit(),
            expectedFundsDelta: 40,
            expectedGameResult: GameResult.PlayerWins,
            expectedHandResults: [GameResult.PlayerWins, GameResult.PlayerWins],
            assertExtra: (game) => {
                const hands = game.getPlayerHands();
                expect(hands).toHaveLength(2);
                hands.forEach((hand, idx) => {
                    expect(hand.isSplitAces).toBe(true);
                    expect(hand.isBlackjack).toBe(false);
                    expect(hand.cards).toHaveLength(2);
                    expect(game.getPlayerScoreForHand(idx)).toBe(21);
                });
            },
        },
        {
            name: "doubled hand (win: player 11 doubles with Ten to 21 vs dealer 18)",
            dealerHole: Rank.Eight,
            playerCard1: Rank.Five,
            dealerUp: Rank.Ten,
            playerCard2: Rank.Six,
            extraCards: [Rank.Ten],
            act: async (game) => {
                const doubled = game.doubleDown();
                expect(doubled).toBe(true);
                await game.getGameActions().waitForPendingActions();
            },
            expectedFundsDelta: 40,
            expectedGameResult: GameResult.PlayerWins,
            expectedHandResults: [GameResult.PlayerWins],
        },
        {
            name: "doubled hand (loss: player 11 doubles with Seven to 18 vs dealer 20)",
            dealerHole: Rank.Ten,
            playerCard1: Rank.Five,
            dealerUp: Rank.Queen,
            playerCard2: Rank.Six,
            extraCards: [Rank.Seven],
            act: async (game) => {
                const doubled = game.doubleDown();
                expect(doubled).toBe(true);
                await game.getGameActions().waitForPendingActions();
            },
            expectedFundsDelta: -40,
            expectedGameResult: GameResult.DealerWins,
            expectedHandResults: [GameResult.DealerWins],
        },
        {
            name: "insurance won (dealer Ace/King blackjack; $10 insurance pays 2:1 while main $20 hand loses)",
            dealerHole: Rank.King,
            playerCard1: Rank.Ten,
            dealerUp: Rank.Ace,
            playerCard2: Rank.Seven,
            act: async (game) => {
                game.playerTakeInsurance();
                await game.playerStand();
            },
            expectedFundsDelta: 0,
            expectedGameResult: GameResult.DealerWins,
            expectedHandResults: [GameResult.DealerWins],
            expectedInsuranceMessage: "Insurance Paid 2:1 (+20)",
        },
        {
            name: "insurance lost (dealer Ace/Nine 20; $10 insurance forfeited and $20 hand loses)",
            dealerHole: Rank.Nine,
            playerCard1: Rank.Ten,
            dealerUp: Rank.Ace,
            playerCard2: Rank.Nine,
            act: async (game) => {
                game.playerTakeInsurance();
                await game.playerStand();
            },
            expectedFundsDelta: -30,
            expectedGameResult: GameResult.DealerWins,
            expectedHandResults: [GameResult.DealerWins],
            expectedInsuranceMessage: "Insurance Forfeited",
        },
    ];

    it.each(scenarios)("$name", async (scenario) => {
        const game = new BlackjackGame();
        game.setAnimationSink(NOOP_ANIMATION_SINK);
        const initialFunds = game.getPlayerFunds();
        const bet = 20;

        const extraCards = (scenario.extraCards ?? []).map(
            (rank, idx) => new Card(SUITS[(idx + 4) % SUITS.length], rank),
        );

        await startHandWithCards(
            game,
            bet,
            new Card(Suit.Clubs, scenario.dealerHole),
            new Card(Suit.Hearts, scenario.playerCard1),
            new Card(Suit.Spades, scenario.dealerUp),
            new Card(Suit.Diamonds, scenario.playerCard2),
            extraCards,
        );

        if (scenario.act) {
            await scenario.act(game);
        }

        expect(game.getGameState()).toBe(GameState.GameOver);
        expect(game.getPlayerFunds()).toBe(initialFunds + scenario.expectedFundsDelta);
        if (scenario.expectedGameResult !== undefined) {
            expect(game.getGameResult()).toBe(scenario.expectedGameResult);
        }
        expect(game.getPlayerHands().map((hand) => hand.result)).toEqual(scenario.expectedHandResults);

        if (scenario.expectedInsuranceMessage !== undefined) {
            expect(game.isInsuranceOfferResolved()).toBe(true);
            expect(game.getInsuranceBetAmount()).toBe(0);
            expect(game.getInsuranceResultMessage()).toBe(scenario.expectedInsuranceMessage);
        }

        scenario.assertExtra?.(game);
    });
});
