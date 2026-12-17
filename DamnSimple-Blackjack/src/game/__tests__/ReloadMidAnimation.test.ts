import { BlackjackGame, PlayerHandInfo } from "../BlackjackGame";
import { Card, Rank, Suit } from "../Card";
import { GameResult, GameState } from "../GameState";
import { GameStorage } from "../GameStorage";
import { ControllableAnimationSink, MemoryStorage } from "./helpers";

const BET = 20;
const STARTING_FUNDS = 1000;
const NO_NATURAL = [Rank.Seven, Rank.Ten, Rank.Nine, Rank.Eight];
const PLAYER_NATURAL = [Rank.Seven, Rank.Ace, Rank.Ten, Rank.King];
const DEAL_ANIMATIONS = ["dealer[0]=7(down)", "player-0[0]=10(up)", "dealer[1]=9(up)", "player-0[1]=8(up)"];

const flushMicrotasks = async (): Promise<void> => {
    for (let i = 0; i < 5; i++) {
        await Promise.resolve();
    }
};

const stackDeck = (game: BlackjackGame, ranks: Rank[]): void => {
    const cards = ranks.map((rank) => new Card(Suit.Clubs, rank));
    jest.spyOn(game.getHandManager(), "drawCard").mockImplementation(() => cards.shift());
};

/** Starts a round and leaves it waiting on one animation of the initial deal, as a reload would find it. */
const startDealAndStopAtStep = async (step: number): Promise<ControllableAnimationSink> => {
    const game = new BlackjackGame();
    stackDeck(game, NO_NATURAL);
    const sink = new ControllableAnimationSink();
    game.setAnimationSink(sink);
    game.getGameActions().startNewGame(BET);
    await flushMicrotasks();
    for (let i = 0; i < step; i++) {
        sink.resolveNext();
        await flushMicrotasks();
    }
    return sink;
};

const reloadAndResume = async (ranks: Rank[] = []): Promise<BlackjackGame> => {
    const reloaded = new BlackjackGame();
    stackDeck(reloaded, ranks);
    await reloaded.getGameActions().resumeRestoredRound();
    return reloaded;
};

const card = (rank: Rank, faceUp: boolean = true): Card => {
    const result = new Card(Suit.Hearts, rank);
    result.setFaceUp(faceUp);
    return result;
};

const playerHand = (cards: Card[], overrides: Partial<PlayerHandInfo> = {}): PlayerHandInfo => ({
    id: "hand-0",
    cards,
    bet: BET,
    result: GameResult.InProgress,
    isResolved: false,
    canHit: true,
    isBlackjack: false,
    isSplitAces: false,
    isSplitHand: false,
    ...overrides,
});

const saveRound = (state: GameState, hand: PlayerHandInfo, dealerHand: Card[]): void => {
    GameStorage.saveFunds(STARTING_FUNDS - BET);
    GameStorage.saveGameState(state, BET, GameResult.InProgress, [hand], 0, dealerHand, true, 0, false);
};

describe("Reload during an animation", () => {
    beforeEach(() => {
        Object.defineProperty(globalThis, "localStorage", {
            value: new MemoryStorage(),
            configurable: true,
            writable: true,
        });
        jest.spyOn(console, "log").mockImplementation(() => {});
        jest.spyOn(console, "info").mockImplementation(() => {});
        jest.spyOn(console, "debug").mockImplementation(() => {});
        jest.spyOn(console, "warn").mockImplementation(() => {});
        GameStorage.saveFunds(STARTING_FUNDS);
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    describe("during the initial deal", () => {
        it.each([0, 1, 2, 3])(
            "reaches PlayerTurn and charges the stake once when reloaded at step %i",
            async (step) => {
                const sink = await startDealAndStopAtStep(step);
                expect(sink.steps).toHaveLength(1);
                expect(sink.steps[0].type).toBe("cardDealt");
                expect(sink.steps[0].description).toBe(DEAL_ANIMATIONS[step]);
                expect(GameStorage.loadFunds(0)).toBe(STARTING_FUNDS - BET);

                const reloaded = await reloadAndResume(NO_NATURAL);

                expect(reloaded.getGameState()).toBe(GameState.PlayerTurn);
                expect(reloaded.getDealerHand()).toHaveLength(2);
                expect(reloaded.getPlayerHands()).toHaveLength(1);
                expect(reloaded.getPlayerHands()[0].cards).toHaveLength(2);
                expect(reloaded.getPlayerHands()[0].bet).toBe(BET);
                expect(reloaded.getPlayerFunds()).toBe(STARTING_FUNDS - BET);
                expect(reloaded.getGameActions().isActionCurrentlyInProgress()).toBe(false);
                expect(reloaded.getGameActions().isDealingInitial()).toBe(false);
            },
        );

        it("reaches GameOver and pays 3:2 when the resumed deal makes a natural", async () => {
            await startDealAndStopAtStep(1);

            const reloaded = await reloadAndResume(PLAYER_NATURAL);

            expect(reloaded.getGameState()).toBe(GameState.GameOver);
            expect(reloaded.getPlayerFunds()).toBe(STARTING_FUNDS + BET * 1.5);
        });

        it("recovers a save an earlier version left stuck in Dealing", async () => {
            saveRound(GameState.Dealing, playerHand([]), []);

            const stuck = new BlackjackGame();
            expect(stuck.getGameState()).toBe(GameState.Dealing);
            expect(stuck.getGameActions().startNewGame(BET)).toBe(false);

            const reloaded = await reloadAndResume(NO_NATURAL);

            expect(reloaded.getGameState()).toBe(GameState.PlayerTurn);
            expect(reloaded.getPlayerFunds()).toBe(STARTING_FUNDS - BET);
        });

        it("holds the deal flags and awaits every animation while the deal resumes", async () => {
            await startDealAndStopAtStep(0);

            const reloaded = new BlackjackGame();
            stackDeck(reloaded, NO_NATURAL);
            const sink = new ControllableAnimationSink();
            reloaded.setAnimationSink(sink);
            const resumed = reloaded.getGameActions().resumeRestoredRound();
            await flushMicrotasks();

            expect(reloaded.getGameActions().isDealingInitial()).toBe(true);
            expect(reloaded.getGameActions().isActionCurrentlyInProgress()).toBe(true);
            expect(reloaded.getGameState()).toBe(GameState.Dealing);

            for (let i = 0; i < NO_NATURAL.length; i++) {
                expect(sink.steps).toHaveLength(1);
                expect(sink.steps[0].description).toBe(DEAL_ANIMATIONS[i]);
                sink.resolveNext();
                await flushMicrotasks();
            }
            await resumed;

            expect(reloaded.getGameState()).toBe(GameState.PlayerTurn);
        });

        it.each([0, 1, 2, 3])(
            "does not charge the stake again when reloaded during the resumed deal at step %i",
            async (step) => {
                await startDealAndStopAtStep(step);

                const firstReload = new BlackjackGame();
                stackDeck(firstReload, NO_NATURAL);
                const firstSink = new ControllableAnimationSink();
                firstReload.setAnimationSink(firstSink);
                void firstReload.getGameActions().resumeRestoredRound();
                await flushMicrotasks();
                for (let i = 0; i < step; i++) {
                    firstSink.resolveNext();
                    await flushMicrotasks();
                }

                expect(firstSink.steps).toHaveLength(1);
                expect(firstSink.steps[0].description).toBe(DEAL_ANIMATIONS[step]);
                expect(firstReload.getPlayerFunds()).toBe(STARTING_FUNDS - BET);

                const reloaded = await reloadAndResume(NO_NATURAL);

                expect(GameStorage.loadFunds(0)).toBe(STARTING_FUNDS - BET);
                expect(reloaded.getPlayerFunds()).toBe(STARTING_FUNDS - BET);
                expect(reloaded.getGameState()).toBe(GameState.PlayerTurn);
                expect(reloaded.getPlayerHands()[0].bet).toBe(BET);
                expect(reloaded.getPlayerHands()[0].cards).toHaveLength(2);
                expect(reloaded.getDealerHand()).toHaveLength(2);
            },
        );
    });

    describe("in another restored state", () => {
        it("reveals the hole card and finishes the dealer's turn", async () => {
            saveRound(
                GameState.DealerTurn,
                playerHand([card(Rank.Ten), card(Rank.Nine)], { isResolved: true, canHit: false }),
                [card(Rank.Ten, false), card(Rank.Seven)],
            );

            const reloaded = await reloadAndResume();

            expect(reloaded.getDealerHand()[0].isFaceUp()).toBe(true);
            expect(reloaded.getGameState()).toBe(GameState.GameOver);
            expect(reloaded.getPlayerHands()[0].result).toBe(GameResult.PlayerWins);
        });

        it("resolves a busted active hand", async () => {
            saveRound(GameState.PlayerTurn, playerHand([card(Rank.Ten), card(Rank.Nine), card(Rank.Five)]), [
                card(Rank.Ten, false),
                card(Rank.Seven),
            ]);

            const reloaded = await reloadAndResume();

            expect(reloaded.getPlayerHands()[0].isResolved).toBe(true);
            expect(reloaded.getPlayerHands()[0].result).toBe(GameResult.DealerWins);
            expect(reloaded.getGameState()).toBe(GameState.GameOver);
        });

        it("leaves a healthy PlayerTurn waiting for the player", async () => {
            saveRound(GameState.PlayerTurn, playerHand([card(Rank.Ten), card(Rank.Five)]), [
                card(Rank.Ten, false),
                card(Rank.Seven),
            ]);

            const reloaded = await reloadAndResume();

            expect(reloaded.getGameState()).toBe(GameState.PlayerTurn);
            expect(reloaded.getPlayerHands()[0].isResolved).toBe(false);
        });
    });
});
