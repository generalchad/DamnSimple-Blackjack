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

const startReadyRound = async (ranks: Rank[]): Promise<BlackjackGame> => {
    const game = new BlackjackGame();
    stackDeck(game, ranks);
    await game.getGameActions().startNewGameAsync(BET);
    return game;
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
                const saved = GameStorage.loadGameState();
                expect((saved.dealerHand?.length ?? 0) + (saved.playerHands?.[0]?.cards.length ?? 0)).toBe(step + 1);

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

            for (const expectedAnimation of ["player-0[0]=7(up)", "dealer[1]=10(up)", "player-0[1]=9(up)"]) {
                expect(sink.steps).toHaveLength(1);
                expect(sink.steps[0].description).toBe(expectedAnimation);
                sink.resolveNext();
                await flushMicrotasks();
            }
            await resumed;

            expect(reloaded.getGameState()).toBe(GameState.PlayerTurn);
        });

        it.each([0, 1, 2])(
            "does not charge the stake again when reloaded during the resumed deal at step %i",
            async (step) => {
                await startDealAndStopAtStep(step);

                const firstReload = new BlackjackGame();
                stackDeck(firstReload, NO_NATURAL);
                const firstSink = new ControllableAnimationSink();
                firstReload.setAnimationSink(firstSink);
                void firstReload.getGameActions().resumeRestoredRound();
                await flushMicrotasks();

                expect(firstSink.steps).toHaveLength(1);
                expect(firstSink.steps[0].description).toBe(
                    ["player-0[0]=7(up)", "dealer[1]=7(up)", "player-0[1]=7(up)"][step],
                );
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

    describe("while an action is awaiting a card animation", () => {
        it("keeps a busting hit when the animation is interrupted", async () => {
            const game = await startReadyRound([Rank.Five, Rank.Ten, Rank.Seven, Rank.Six, Rank.King]);
            const sink = new ControllableAnimationSink();
            game.setAnimationSink(sink);

            void game.playerHit();
            await flushMicrotasks();

            expect(sink.steps[0].description).toBe("player-0[2]=K(up)");
            expect(GameStorage.loadGameState().playerHands?.[0].cards).toHaveLength(3);
            expect(game.getPlayerFunds() + game.getPlayerHands()[0].bet).toBe(STARTING_FUNDS);

            const reloaded = await reloadAndResume();

            expect(reloaded.getGameState()).toBe(GameState.GameOver);
            expect(reloaded.getPlayerHands()[0].cards.map((dealtCard) => dealtCard.getRank())).toEqual([
                Rank.Ten,
                Rank.Six,
                Rank.King,
            ]);
            expect(reloaded.getPlayerHands()[0].result).toBe(GameResult.DealerWins);
            expect(reloaded.getPlayerFunds()).toBe(STARTING_FUNDS - BET);
        });

        it("saves a doubled stake and resolves the hand before waiting for its card", async () => {
            const game = await startReadyRound([Rank.Five, Rank.Ten, Rank.Seven, Rank.Six, Rank.King]);
            const sink = new ControllableAnimationSink();
            game.setAnimationSink(sink);

            expect(game.getGameActions().doubleDown()).toBe(true);
            await flushMicrotasks();

            const savedHand = GameStorage.loadGameState().playerHands?.[0];
            expect(sink.steps[0].description).toBe("player-0[2]=K(up)");
            expect(savedHand?.bet).toBe(BET * 2);
            expect(savedHand?.isResolved).toBe(true);
            expect(savedHand?.canHit).toBe(false);
            expect(game.getPlayerFunds() + game.getPlayerHands()[0].bet).toBe(STARTING_FUNDS);

            const reloaded = await reloadAndResume();

            expect(reloaded.getGameState()).toBe(GameState.GameOver);
            expect(reloaded.getPlayerHands()[0].result).toBe(GameResult.DealerWins);
            expect(reloaded.getPlayerFunds()).toBe(STARTING_FUNDS - BET * 2);
        });

        it.each(["layout", "card"] as const)(
            "resumes a split when reloaded during its %s animation",
            async (interruptedStep) => {
                const game = await startReadyRound([
                    Rank.Five,
                    Rank.Eight,
                    Rank.Seven,
                    Rank.Eight,
                    Rank.Two,
                    Rank.Three,
                ]);
                const sink = new ControllableAnimationSink();
                game.setAnimationSink(sink);

                void game.playerSplit();
                await flushMicrotasks();
                expect(sink.steps[0].type).toBe("renderCards");

                if (interruptedStep === "card") {
                    sink.resolveNext();
                    await flushMicrotasks();
                    expect(sink.steps[0].description).toBe("player-0[1]=2(up)");
                }

                expect(game.getPlayerFunds() + game.getPlayerHands().reduce((total, hand) => total + hand.bet, 0)).toBe(
                    STARTING_FUNDS,
                );

                const reloaded = await reloadAndResume(interruptedStep === "layout" ? [Rank.Two] : [Rank.Three]);

                expect(reloaded.getGameState()).toBe(GameState.PlayerTurn);
                expect(reloaded.getActivePlayerHandIndex()).toBe(0);
                expect(reloaded.getPlayerHands().map((hand) => hand.cards.length)).toEqual([2, 1]);
                expect(reloaded.getPlayerHands()[0].cards[1].getRank()).toBe(Rank.Two);
                expect(reloaded.getPlayerHands()[0].canHit).toBe(true);
                expect(reloaded.getPlayerFunds()).toBe(STARTING_FUNDS - BET * 2);
            },
        );

        it("keeps a stand when reloading as the next split hand moves into place", async () => {
            const game = await startReadyRound([Rank.Ten, Rank.Eight, Rank.Nine, Rank.Eight, Rank.Ten]);
            await game.playerSplit();
            const sink = new ControllableAnimationSink();
            game.setAnimationSink(sink);

            void game.playerStand();
            await flushMicrotasks();
            expect(sink.steps[0].type).toBe("renderCards");

            const reloaded = await reloadAndResume([Rank.Ace]);
            expect(reloaded.getActivePlayerHandIndex()).toBe(1);
            expect(reloaded.getPlayerHands()[0]).toMatchObject({ isResolved: true, canHit: false });
            expect(reloaded.getPlayerHands()[1].cards.map((card) => card.getRank())).toEqual([Rank.Eight, Rank.Ace]);
            expect(reloaded.getPlayerFunds()).toBe(STARTING_FUNDS - 2 * BET);

            await reloaded.playerStand();
            expect(reloaded.getGameState()).toBe(GameState.GameOver);
            expect(reloaded.getPlayerHands().map((hand) => hand.result)).toEqual([
                GameResult.DealerWins,
                GameResult.Push,
            ]);
            expect(reloaded.getPlayerFunds()).toBe(STARTING_FUNDS - BET);
        });

        it.each(["layout", "card"] as const)(
            "deals both split-ace replacements after reloading during the %s animation",
            async (interruptedStep) => {
                const game = await startReadyRound([
                    Rank.Five,
                    Rank.Ace,
                    Rank.Seven,
                    Rank.Ace,
                    Rank.Two,
                    Rank.Three,
                    Rank.Ten,
                ]);
                const sink = new ControllableAnimationSink();
                game.setAnimationSink(sink);

                void game.playerSplit();
                await flushMicrotasks();
                expect(sink.steps[0].type).toBe("renderCards");
                if (interruptedStep === "card") {
                    sink.resolveNext();
                    await flushMicrotasks();
                    expect(sink.steps[0].description).toBe("player-0[1]=2(up)");
                }

                const savedHands = GameStorage.loadGameState().playerHands;
                expect(savedHands?.map((hand) => hand.cards.length)).toEqual(
                    interruptedStep === "layout" ? [1, 1] : [2, 1],
                );
                if (interruptedStep === "card") {
                    expect(savedHands?.[0].isResolved).toBe(true);
                    expect(savedHands?.[0].canHit).toBe(false);
                }
                expect(game.getPlayerFunds() + game.getPlayerHands().reduce((total, hand) => total + hand.bet, 0)).toBe(
                    STARTING_FUNDS,
                );

                const reloaded = await reloadAndResume(
                    interruptedStep === "layout" ? [Rank.Two, Rank.Three, Rank.Ten] : [Rank.Three, Rank.Ten],
                );

                expect(reloaded.getGameState()).toBe(GameState.GameOver);
                expect(reloaded.getPlayerHands().map((hand) => hand.cards.length)).toEqual([2, 2]);
                expect(reloaded.getPlayerHands().every((hand) => hand.isResolved && !hand.canHit)).toBe(true);
            },
        );

        it("keeps a dealer draw when its animation is interrupted", async () => {
            const game = await startReadyRound([Rank.Five, Rank.Ten, Rank.Seven, Rank.Six, Rank.Ten]);
            const sink = new ControllableAnimationSink();
            game.setAnimationSink(sink);

            void game.playerStand();
            await flushMicrotasks();
            expect(sink.steps[0].type).toBe("flipCard");

            sink.resolveNext();
            await flushMicrotasks();

            expect(sink.steps[0].description).toBe("dealer[2]=10(up)");
            expect(GameStorage.loadGameState().dealerHand).toHaveLength(3);
            expect(game.getPlayerFunds() + game.getPlayerHands()[0].bet).toBe(STARTING_FUNDS);

            const reloaded = await reloadAndResume();

            expect(reloaded.getGameState()).toBe(GameState.GameOver);
            expect(reloaded.getDealerHand().map((dealtCard) => dealtCard.getRank())).toEqual([
                Rank.Five,
                Rank.Seven,
                Rank.Ten,
            ]);
            expect(reloaded.getPlayerHands()[0].result).toBe(GameResult.PlayerWins);
        });

        it.each([
            { hole: Rank.Five, up: Rank.Seven, insurance: 0, expectedFunds: STARTING_FUNDS - BET },
            { hole: Rank.Five, up: Rank.Ace, insurance: BET / 2, expectedFunds: STARTING_FUNDS - BET - BET / 2 },
            { hole: Rank.King, up: Rank.Ace, insurance: BET / 2, expectedFunds: STARTING_FUNDS },
        ])(
            "settles a bust without drawing after reloading the $hole/$up reveal",
            async ({ hole, up, insurance, expectedFunds }) => {
                const game = await startReadyRound([hole, Rank.Ten, up, Rank.Six, Rank.King]);
                if (insurance > 0) game.playerTakeInsurance();
                const sink = new ControllableAnimationSink();
                game.setAnimationSink(sink);

                void game.playerHit();
                await flushMicrotasks();
                sink.resolveNext();
                await flushMicrotasks();

                expect(sink.steps[0].type).toBe("flipCard");
                const saved = GameStorage.loadGameState();
                expect(saved.gameState).toBe(GameState.DealerTurn);
                expect(saved.playerHands?.[0].result).toBe(GameResult.DealerWins);
                expect(saved.insuranceBetAmount).toBe(insurance);

                const reloaded = await reloadAndResume([Rank.Two, Rank.Two]);

                expect(reloaded.getGameState()).toBe(GameState.GameOver);
                expect(reloaded.getDealerHand()).toHaveLength(2);
                expect(reloaded.getDealerHand().every((card) => card.isFaceUp())).toBe(true);
                expect(reloaded.getInsuranceBetAmount()).toBe(0);
                expect(reloaded.getPlayerFunds()).toBe(expectedFunds);
                expect(GameStorage.loadGameState().gameState).toBe(GameState.GameOver);
                expect((await reloadAndResume()).getPlayerFunds()).toBe(expectedFunds);
            },
        );
    });
});
