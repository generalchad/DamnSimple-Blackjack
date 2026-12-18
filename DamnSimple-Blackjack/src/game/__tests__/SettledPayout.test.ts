import { Logger, LogLevel } from "../../utils/Logger";
import { BlackjackGame } from "../BlackjackGame";
import { Card, Rank, Suit } from "../Card";
import { GameState } from "../GameState";
import { GameStorage } from "../GameStorage";
import { MemoryStorage } from "./helpers";

const BET = 20;
const FUNDS = 1000;

/** Deals from a stacked shoe: dealer hole, player, dealer upcard, player, then the draws. */
async function deal(player: [Rank, Rank], dealer: [Rank, Rank], draws: Rank[] = []): Promise<BlackjackGame> {
    GameStorage.saveFunds(FUNDS);
    const game = new BlackjackGame();
    const cards = [dealer[0], player[0], dealer[1], player[1], ...draws].map((rank) => new Card(Suit.Spades, rank));
    jest.spyOn(game.getHandManager(), "drawCard").mockImplementation(() => cards.shift());
    expect(await game.getGameActions().startNewGameAsync(BET)).toBe(true);
    return game;
}

function settledPayouts(game: BlackjackGame): (number | null)[] {
    return game.getPlayerHands().map((_, index) => game.getSettledPayout(index));
}

describe("BlackjackGame.getSettledPayout", () => {
    const originalLevel = Logger.getLevel();

    beforeEach(() => {
        Logger.setLevel(LogLevel.Error);
        Object.defineProperty(globalThis, "localStorage", { value: new MemoryStorage(), configurable: true });
    });

    afterEach(() => {
        Logger.setLevel(originalLevel);
        jest.restoreAllMocks();
    });

    it("is null while a hand is in play", async () => {
        const game = await deal([Rank.Ten, Rank.Six], [Rank.Ten, Rank.Seven]);
        expect(game.getGameState()).toBe(GameState.PlayerTurn);
        expect(settledPayouts(game)).toEqual([null]);
        expect(game.getSettledPayout(5)).toBeNull();
    });

    it("reports what settlement credited, hand by hand, through a four-way split", async () => {
        // Dealer stands on 18. The hands finish on 16 (loss), 18 (push), 19 (win) and 16 (loss).
        const game = await deal(
            [Rank.Eight, Rank.Eight],
            [Rank.Ten, Rank.Eight],
            [Rank.Eight, Rank.Eight, Rank.Eight, Rank.Ten, Rank.Ace, Rank.Seven],
        );
        for (let split = 0; split < 3; split++) {
            await game.playerSplit();
        }
        const fundsAfterStakes = game.getPlayerFunds();
        for (let hand = 0; hand < 4; hand++) {
            await game.playerStand();
        }

        expect(game.getGameState()).toBe(GameState.GameOver);
        const payouts = settledPayouts(game);
        expect(payouts).toEqual([0, BET, 2 * BET, 0]);
        const credited = payouts.reduce<number>((sum, payout) => sum + (payout ?? 0), 0);
        expect(game.getPlayerFunds() - fundsAfterStakes).toBe(credited);
    });

    it("pays a natural 3:2 the moment it settles", async () => {
        const game = await deal([Rank.Ace, Rank.King], [Rank.Ten, Rank.Seven]);
        expect(game.getGameState()).toBe(GameState.GameOver);
        expect(settledPayouts(game)).toEqual([BET * 2.5]);
        expect(game.getPlayerFunds()).toBe(FUNDS + BET * 1.5);
    });

    it("reports a bust as nothing before the dealer plays", async () => {
        const game = await deal([Rank.Ten, Rank.Six], [Rank.Ten, Rank.Seven], [Rank.Nine]);
        await game.playerHit();
        expect(settledPayouts(game)).toEqual([0]);
    });
});
