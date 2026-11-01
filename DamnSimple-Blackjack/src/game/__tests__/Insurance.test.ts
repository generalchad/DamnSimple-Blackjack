import { BlackjackGame } from "../BlackjackGame";
import { Card, Suit, Rank } from "../Card";
import { GameState } from "../GameState";
import { GameStorage } from "../GameStorage";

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

describe("Insurance flow", () => {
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

    describe("opening the insurance offer on initial deal", () => {
        it("opens the offer when the dealer upcard is an Ace and player does not have Blackjack", async () => {
            const game = new BlackjackGame();
            await startHandWithCards(
                game,
                20,
                new Card(Suit.Clubs, Rank.Nine),
                new Card(Suit.Hearts, Rank.Ten),
                new Card(Suit.Spades, Rank.Ace),
                new Card(Suit.Diamonds, Rank.Seven),
            );

            expect(game.getGameState()).toBe(GameState.PlayerTurn);
            expect(game.isInsuranceOfferOpen()).toBe(true);
            expect(game.isInsuranceOfferResolved()).toBe(false);
            expect(game.getInsuranceBetAmount()).toBe(0);
        });

        it("does not open the offer when the dealer upcard is not an Ace", async () => {
            const game = new BlackjackGame();
            await startHandWithCards(
                game,
                20,
                new Card(Suit.Clubs, Rank.Ace),
                new Card(Suit.Hearts, Rank.Ten),
                new Card(Suit.Spades, Rank.King),
                new Card(Suit.Diamonds, Rank.Seven),
            );

            expect(game.getGameState()).toBe(GameState.PlayerTurn);
            expect(game.isInsuranceOfferOpen()).toBe(false);
            expect(game.isInsuranceOfferResolved()).toBe(false);
        });

        it("does not open the offer when the player has a natural Blackjack", async () => {
            const game = new BlackjackGame();
            await startHandWithCards(
                game,
                20,
                new Card(Suit.Clubs, Rank.Nine),
                new Card(Suit.Hearts, Rank.Ace),
                new Card(Suit.Spades, Rank.Ace),
                new Card(Suit.Diamonds, Rank.King),
            );

            expect(game.isInsuranceOfferOpen()).toBe(false);
        });
    });

    describe("taking and declining insurance", () => {
        it("deducts half the main bet, records the insurance bet, and closes the offer when taken", async () => {
            const game = new BlackjackGame();
            const initialFunds = game.getPlayerFunds();
            const bet = 20;

            await startHandWithCards(
                game,
                bet,
                new Card(Suit.Clubs, Rank.Nine),
                new Card(Suit.Hearts, Rank.Ten),
                new Card(Suit.Spades, Rank.Ace),
                new Card(Suit.Diamonds, Rank.Seven),
            );

            expect(game.getPlayerFunds()).toBe(initialFunds - bet);
            expect(game.isInsuranceOfferOpen()).toBe(true);

            game.playerTakeInsurance();

            expect(game.getInsuranceBetAmount()).toBe(10);
            expect(game.getPlayerFunds()).toBe(initialFunds - bet - 10);
            expect(game.isInsuranceOfferOpen()).toBe(false);
            expect(game.isInsuranceOfferResolved()).toBe(true);

            // Calling playerTakeInsurance again after resolution is a no-op
            game.playerTakeInsurance();
            expect(game.getPlayerFunds()).toBe(initialFunds - bet - 10);
        });

        it("closes the offer without deducting funds when explicitly declined", async () => {
            const game = new BlackjackGame();
            const initialFunds = game.getPlayerFunds();
            const bet = 20;

            await startHandWithCards(
                game,
                bet,
                new Card(Suit.Clubs, Rank.Nine),
                new Card(Suit.Hearts, Rank.Ten),
                new Card(Suit.Spades, Rank.Ace),
                new Card(Suit.Diamonds, Rank.Seven),
            );

            const fundsAfterDeal = game.getPlayerFunds();
            expect(fundsAfterDeal).toBe(initialFunds - bet);
            expect(game.isInsuranceOfferOpen()).toBe(true);

            game.playerDeclineInsurance();

            expect(game.isInsuranceOfferOpen()).toBe(false);
            expect(game.isInsuranceOfferResolved()).toBe(true);
            expect(game.getInsuranceBetAmount()).toBe(0);
            expect(game.getPlayerFunds()).toBe(fundsAfterDeal);

            // Cannot take insurance after declining
            game.playerTakeInsurance();
            expect(game.getInsuranceBetAmount()).toBe(0);
            expect(game.getPlayerFunds()).toBe(fundsAfterDeal);
        });

        it.each(["hit", "stand", "double", "split"] as const)(
            "implicitly declines and closes the offer when the player chooses %s",
            async (action) => {
                const game = new BlackjackGame();
                const bet = 20;

                await startHandWithCards(
                    game,
                    bet,
                    new Card(Suit.Clubs, Rank.Nine),
                    new Card(Suit.Hearts, Rank.Eight),
                    new Card(Suit.Spades, Rank.Ace),
                    new Card(Suit.Diamonds, Rank.Eight),
                    [new Card(Suit.Clubs, Rank.Two), new Card(Suit.Hearts, Rank.Three)],
                );

                expect(game.isInsuranceOfferOpen()).toBe(true);
                expect(game.isInsuranceOfferResolved()).toBe(false);

                if (action === "hit") {
                    await game.playerHit();
                } else if (action === "stand") {
                    await game.playerStand();
                } else if (action === "double") {
                    game.doubleDown();
                    await game.getGameActions().waitForPendingActions();
                } else if (action === "split") {
                    await game.playerSplit();
                }

                expect(game.isInsuranceOfferOpen()).toBe(false);
                expect(game.isInsuranceOfferResolved()).toBe(true);
                expect(game.getInsuranceBetAmount()).toBe(0);
            },
        );
    });

    describe("persistence across save and load", () => {
        it("preserves the declined offer state across reload so the offer does not re-open", async () => {
            const game = new BlackjackGame();
            await startHandWithCards(
                game,
                20,
                new Card(Suit.Clubs, Rank.Nine),
                new Card(Suit.Hearts, Rank.Ten),
                new Card(Suit.Spades, Rank.Ace),
                new Card(Suit.Diamonds, Rank.Seven),
            );

            expect(game.isInsuranceOfferOpen()).toBe(true);
            game.playerDeclineInsurance();
            expect(game.isInsuranceOfferOpen()).toBe(false);
            expect(game.isInsuranceOfferResolved()).toBe(true);

            const reloadedGame = new BlackjackGame();
            expect(reloadedGame.getGameState()).toBe(GameState.PlayerTurn);
            expect(reloadedGame.isInsuranceOfferResolved()).toBe(true);
            expect(reloadedGame.isInsuranceOfferOpen()).toBe(false);
            expect(reloadedGame.getInsuranceBetAmount()).toBe(0);
        });

        it("preserves an open offer across reload when the player has not yet decided", async () => {
            const game = new BlackjackGame();
            await startHandWithCards(
                game,
                20,
                new Card(Suit.Clubs, Rank.Nine),
                new Card(Suit.Hearts, Rank.Ten),
                new Card(Suit.Spades, Rank.Ace),
                new Card(Suit.Diamonds, Rank.Seven),
            );

            expect(game.isInsuranceOfferOpen()).toBe(true);
            expect(game.isInsuranceOfferResolved()).toBe(false);

            const reloadedGame = new BlackjackGame();
            expect(reloadedGame.getGameState()).toBe(GameState.PlayerTurn);
            expect(reloadedGame.isInsuranceOfferResolved()).toBe(false);
            expect(reloadedGame.isInsuranceOfferOpen()).toBe(true);
        });

        it("loads an older save shape without insuranceOfferResolved safely", async () => {
            const game = new BlackjackGame();
            await startHandWithCards(
                game,
                20,
                new Card(Suit.Clubs, Rank.Nine),
                new Card(Suit.Hearts, Rank.Ten),
                new Card(Suit.Spades, Rank.Ace),
                new Card(Suit.Diamonds, Rank.Seven),
            );

            // Simulate legacy save without the new keys
            mockStorage.removeItem("damnSimpleBlackjack_insuranceOfferOpen");
            mockStorage.removeItem("damnSimpleBlackjack_insuranceOfferResolved");
            mockStorage.setItem("damnSimpleBlackjack_insuranceTaken", "true");

            const loaded = GameStorage.loadGameState();
            expect(loaded.insuranceOfferResolved).toBe(true);

            const reloadedGame = new BlackjackGame();
            expect(reloadedGame.isInsuranceOfferResolved()).toBe(true);
            expect(reloadedGame.isInsuranceOfferOpen()).toBe(false);
        });
    });

    describe("resolving insurance", () => {
        it("forfeits the insurance stake without adding funds and sets the forfeit message when dealer lacks Blackjack", async () => {
            const game = new BlackjackGame();
            const initialFunds = game.getPlayerFunds();
            const bet = 20;

            await startHandWithCards(
                game,
                bet,
                new Card(Suit.Clubs, Rank.Nine),
                new Card(Suit.Hearts, Rank.Ten),
                new Card(Suit.Spades, Rank.Ace),
                new Card(Suit.Diamonds, Rank.Seven),
            );

            game.playerTakeInsurance();
            const fundsAfterInsurance = game.getPlayerFunds();
            expect(fundsAfterInsurance).toBe(initialFunds - bet - 10);
            expect(game.getInsuranceBetAmount()).toBe(10);

            game.getGameActions().resolveInsurance();

            expect(game.getPlayerFunds()).toBe(fundsAfterInsurance);
            expect(game.getInsuranceBetAmount()).toBe(0);
            expect(game.getInsuranceResultMessage()).toBe("Insurance Forfeited");
        });

        it("pays 2:1 (returning 3x the insurance stake) when the dealer has Blackjack", async () => {
            const game = new BlackjackGame();
            const initialFunds = game.getPlayerFunds();
            const bet = 20;

            await startHandWithCards(
                game,
                bet,
                new Card(Suit.Clubs, Rank.King),
                new Card(Suit.Hearts, Rank.Ten),
                new Card(Suit.Spades, Rank.Ace),
                new Card(Suit.Diamonds, Rank.Seven),
            );

            game.playerTakeInsurance();
            const fundsAfterInsurance = game.getPlayerFunds();
            expect(fundsAfterInsurance).toBe(initialFunds - bet - 10);

            game.getGameActions().resolveInsurance();

            expect(game.getPlayerFunds()).toBe(fundsAfterInsurance + 30);
            expect(game.getInsuranceBetAmount()).toBe(0);
            expect(game.getInsuranceResultMessage()).toBe("Insurance Paid 2:1 (+20)");
        });
    });
});
