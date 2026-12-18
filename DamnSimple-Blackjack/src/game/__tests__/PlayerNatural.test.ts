import { BlackjackGame } from "../BlackjackGame";
import { Card, Suit, Rank } from "../Card";
import { GameResult, GameState } from "../GameState";
import { AnimationSink } from "../animation";
import { MemoryStorage } from "./helpers";

/** Resolves every step at once and records which cards reached the dealer. */
class RecordingSink implements AnimationSink {
    public dealerCardsDealt = 0;

    public cardDealt(_card: Card, _indexInHand: number, isPlayer: boolean): Promise<void> {
        if (!isPlayer) {
            this.dealerCardsDealt++;
        }
        return Promise.resolve();
    }

    public renderCards(): Promise<void> {
        return Promise.resolve();
    }

    public flipCard(card: Card): Promise<void> {
        card.setFaceUp(!card.isFaceUp());
        return Promise.resolve();
    }
}

describe("A player natural", () => {
    let consoleSpies: jest.SpyInstance[];

    beforeEach(() => {
        Object.defineProperty(globalThis, "localStorage", {
            value: new MemoryStorage(),
            configurable: true,
            writable: true,
        });
        consoleSpies = (["log", "info", "debug", "warn"] as const).map((method) =>
            jest.spyOn(console, method).mockImplementation(() => {}),
        );
    });

    afterEach(() => {
        consoleSpies.forEach((spy) => spy.mockRestore());
    });

    /** Deals dealer hole, player, dealer up, player, then any extra cards on request. */
    const playRound = async (bet: number, cards: Card[]): Promise<{ game: BlackjackGame; sink: RecordingSink }> => {
        const game = new BlackjackGame();
        const sink = new RecordingSink();
        game.setAnimationSink(sink);
        jest.spyOn(game.getHandManager(), "drawCard").mockImplementation(() => cards.shift());
        expect(await game.getGameActions().startNewGameAsync(bet)).toBe(true);
        return { game, sink };
    };

    it("leaves the dealer at two cards and pays 3:2", async () => {
        const fundsBefore = new BlackjackGame().getPlayerFunds();
        // The dealer shows 16 and would hit if it played; the Five is the card it would draw.
        const { game, sink } = await playRound(20, [
            new Card(Suit.Clubs, Rank.Seven),
            new Card(Suit.Hearts, Rank.Ace),
            new Card(Suit.Spades, Rank.Nine),
            new Card(Suit.Diamonds, Rank.King),
            new Card(Suit.Clubs, Rank.Five),
        ]);

        expect(game.getGameState()).toBe(GameState.GameOver);
        expect(game.getDealerHand()).toHaveLength(2);
        expect(sink.dealerCardsDealt).toBe(2);
        expect(game.getDealerHand()[0].isFaceUp()).toBe(true);
        expect(game.getPlayerHands()[0].result).toBe(GameResult.PlayerBlackjack);
        expect(game.getPlayerFunds()).toBe(fundsBefore + 30);
        expect([GameResult.PlayerBlackjack, GameResult.PlayerWins]).toContain(game.getGameResult());
    });

    it("pushes against a dealer natural without drawing", async () => {
        const fundsBefore = new BlackjackGame().getPlayerFunds();
        const { game, sink } = await playRound(20, [
            new Card(Suit.Clubs, Rank.King),
            new Card(Suit.Hearts, Rank.Ace),
            new Card(Suit.Spades, Rank.Ace),
            new Card(Suit.Diamonds, Rank.Queen),
            new Card(Suit.Clubs, Rank.Five),
        ]);

        expect(game.getGameState()).toBe(GameState.GameOver);
        expect(sink.dealerCardsDealt).toBe(2);
        expect(game.getPlayerHands()[0].result).toBe(GameResult.Push);
        expect(game.getPlayerFunds()).toBe(fundsBefore);
        expect(game.getGameResult()).toBe(GameResult.Push);
    });
});
