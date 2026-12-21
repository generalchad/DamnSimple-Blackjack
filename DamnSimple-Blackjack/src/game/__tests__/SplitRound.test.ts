import { Logger, LogLevel } from "../../utils/Logger";
import { BlackjackGame } from "../BlackjackGame";
import { Card, Rank, Suit } from "../Card";
import { GameResult, GameState } from "../GameState";
import { GameStorage } from "../GameStorage";
import { MemoryStorage } from "./helpers";

const BET = 20;
const FUNDS = 1000;

async function dealPair(
    rank: Rank,
    draws: Rank[],
    funds = FUNDS,
    dealer = [Rank.Ten, Rank.Eight],
): Promise<BlackjackGame> {
    GameStorage.saveFunds(funds);
    const game = new BlackjackGame();
    const cards = [dealer[0], rank, dealer[1], rank, ...draws].map((value) => new Card(Suit.Clubs, value));
    jest.spyOn(game.getHandManager(), "drawCard").mockImplementation(() => cards.shift());
    expect(await game.getGameActions().startNewGameAsync(BET)).toBe(true);
    return game;
}

describe("Split rounds", () => {
    const originalLevel = Logger.getLevel();

    beforeEach(() => {
        Logger.setLevel(LogLevel.Error);
        Object.defineProperty(globalThis, "localStorage", { value: new MemoryStorage(), configurable: true });
    });

    afterEach(() => {
        Logger.setLevel(originalLevel);
        jest.restoreAllMocks();
    });

    it("plays four hands in order, refuses a fifth and settles each stake once", async () => {
        const game = await dealPair(Rank.Eight, [Rank.Eight, Rank.Eight, Rank.Eight, Rank.Ten, Rank.Ace, Rank.Seven]);
        for (let count = 2; count <= 4; count++) {
            expect(game.canSplit()).toBe(true);
            await game.playerSplit();
            expect(game.getPlayerHands()).toHaveLength(count);
            expect(game.getPlayerFunds()).toBe(FUNDS - count * BET);
        }
        expect(game.canSplit()).toBe(false);
        await game.playerSplit();
        const hands = game.getPlayerHands();
        expect(hands.map((hand) => hand.cards.length)).toEqual([2, 1, 1, 1]);
        expect(game.getPlayerFunds()).toBe(FUNDS - 4 * BET);

        for (let index = 0; index < 4; index++) {
            expect(game.getActivePlayerHandIndex()).toBe(index);
            expect(hands[index].cards).toHaveLength(2);
            expect(hands[index].canHit).toBe(true);
            await game.playerStand();
        }

        expect(game.getGameState()).toBe(GameState.GameOver);
        expect(new Set(hands.flatMap((hand) => hand.cards)).size).toBe(8);
        expect(hands.map((hand) => hand.result)).toEqual([
            GameResult.DealerWins,
            GameResult.Push,
            GameResult.PlayerWins,
            GameResult.DealerWins,
        ]);
        expect(game.getPlayerFunds()).toBe(FUNDS - BET);
    });

    it("refuses a split without a matching stake and leaves the original hand playable", async () => {
        const game = await dealPair(Rank.Eight, [], 2 * BET - 1);
        expect(game.canSplit()).toBe(false);
        await game.playerSplit();
        expect(game.getPlayerFunds()).toBe(BET - 1);
        expect(game.getPlayerHands()).toHaveLength(1);
        expect(game.getPlayerScore()).toBe(16);
        await game.playerStand();
        expect(game.getGameState()).toBe(GameState.GameOver);
    });

    it("doubles only the active stake and settles a later busted hand separately", async () => {
        const game = await dealPair(Rank.Eight, [Rank.Three, Rank.Ten, Rank.Nine, Rank.King]);
        await game.playerSplit();
        expect(game.canDoubleDown()).toBe(true);
        expect(game.doubleDown()).toBe(true);
        await game.getGameActions().waitForPendingActions();
        expect(game.getPlayerHands().map((hand) => hand.bet)).toEqual([2 * BET, BET]);
        expect(game.getPlayerFunds()).toBe(FUNDS - 3 * BET);
        expect(game.getActivePlayerHandIndex()).toBe(1);
        await game.playerHit();
        expect(game.getGameState()).toBe(GameState.GameOver);
        expect(game.getPlayerHands().map((hand) => hand.result)).toEqual([
            GameResult.PlayerWins,
            GameResult.DealerWins,
        ]);
        expect(game.getPlayerFunds()).toBe(FUNDS + BET);
    });

    it("records a dealer win when every split hand busts", async () => {
        const game = await dealPair(Rank.Eight, [Rank.Nine, Rank.King, Rank.Nine, Rank.King]);
        await game.playerSplit();
        await game.playerHit();
        await game.playerHit();

        expect(game.getGameState()).toBe(GameState.GameOver);
        expect(game.getPlayerHands().map((hand) => hand.result)).toEqual([
            GameResult.DealerWins,
            GameResult.DealerWins,
        ]);
        expect(game.getPlayerFunds()).toBe(FUNDS - 2 * BET);
        expect(game.getGameResult()).toBe(GameResult.DealerWins);
        expect(GameStorage.loadGameState().gameResult).toBe(GameResult.DealerWins);
    });

    it("keeps both losses on a revealed two-card 16 after the insured split hands bust", async () => {
        const game = await dealPair(
            Rank.Eight,
            [Rank.Nine, Rank.King, Rank.Nine, Rank.King, Rank.Ten, Rank.King],
            FUNDS,
            [Rank.Five, Rank.Ace],
        );
        game.playerTakeInsurance();
        await game.playerSplit();
        await game.playerHit();
        await game.playerHit();

        expect(game.getDealerHand()).toHaveLength(2);
        expect(game.getDealerFullScore()).toBe(16);
        expect(game.getPlayerHands().map((hand) => hand.result)).toEqual([
            GameResult.DealerWins,
            GameResult.DealerWins,
        ]);
        expect(game.getGameResult()).toBe(GameResult.DealerWins);
        expect(game.getInsuranceBetAmount()).toBe(0);
        expect(game.getPlayerFunds()).toBe(FUNDS - 2 * BET - BET / 2);
    });

    it("auto-stands split aces even on another ace and pays a winning 21 at even money", async () => {
        const game = await dealPair(Rank.Ace, [Rank.King, Rank.Ace]);
        await game.playerSplit();
        expect(game.getGameState()).toBe(GameState.GameOver);
        for (const hand of game.getPlayerHands()) {
            expect(hand.cards).toHaveLength(2);
            expect(hand).toMatchObject({ isResolved: true, canHit: false, isBlackjack: false, isSplitAces: true });
        }
        expect(game.getPlayerHands().map((hand) => hand.result)).toEqual([
            GameResult.PlayerWins,
            GameResult.DealerWins,
        ]);
        expect(game.getPlayerFunds()).toBe(FUNDS);
    });
});
