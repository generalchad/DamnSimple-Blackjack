import { BlackjackGame } from "../BlackjackGame";
import { Rank, Suit } from "../Card";
import { GameResult, GameState } from "../GameState";
import { MemoryStorage } from "./helpers";

type Save = Readonly<Record<string, string>>;

const SAVE_PREFIX = "damnSimpleBlackjack_";

const card = (rank: Rank, faceUp: boolean = true): object => ({ suit: Suit.Hearts, rank, faceUp });

const playerTurn = (bet: number): Save => ({
    funds: "980",
    qualityLevel: "Low",
    gameState: String(GameState.PlayerTurn),
    currentBet: String(bet),
    gameResult: String(GameResult.InProgress),
    dealerHand: JSON.stringify([card(Rank.Ten, false), card(Rank.Seven)]),
});

const splitlessHand = (ranks: Rank[]): object => ({
    id: "hand-0",
    cards: ranks.map((rank) => card(rank)),
    bet: 20,
    result: GameResult.InProgress,
    isResolved: false,
    canHit: true,
    isBlackjack: false,
    isSplitAces: false,
});

/** Saves written as raw text, in shapes earlier versions stored and the current one no longer writes. */
const SINGLE_HAND: Save = {
    ...playerTurn(20),
    playerHand: JSON.stringify([card(Rank.Ten), card(Rank.Nine)]),
};
const INSURANCE_TAKEN_ONLY: Save = {
    ...playerTurn(20),
    playerHands: JSON.stringify([splitlessHand([Rank.Ten, Rank.Nine])]),
    activePlayerHandIndex: "0",
    dealerHand: JSON.stringify([card(Rank.Six, false), card(Rank.Ace)]),
    insuranceTaken: "true",
    insuranceBet: "10",
};
const NO_SPLIT_HAND_FLAG: Save = {
    ...playerTurn(20),
    playerHands: JSON.stringify([
        { ...splitlessHand([Rank.Ten, Rank.Nine]), isResolved: true, canHit: false },
        { ...splitlessHand([Rank.Ten, Rank.Eight]), id: "hand-1" },
    ]),
    activePlayerHandIndex: "1",
};

const OLD_SAVES: ReadonlyArray<[string, Save]> = [
    ["a single playerHand", SINGLE_HAND],
    ["insuranceTaken without insuranceOfferResolved", INSURANCE_TAKEN_ONLY],
    ["hands without isSplitHand", NO_SPLIT_HAND_FLAG],
];

const store = (save: Save): void => {
    for (const [key, value] of Object.entries(save)) {
        localStorage.setItem(SAVE_PREFIX + key, value);
    }
};

const activeRanks = (game: BlackjackGame): Rank[] =>
    game.getPlayerHands()[game.getActivePlayerHandIndex()].cards.map((c) => c.getRank());

describe("Saves from earlier versions", () => {
    beforeEach(() => {
        Object.defineProperty(globalThis, "localStorage", {
            value: new MemoryStorage(),
            configurable: true,
            writable: true,
        });
        for (const method of ["log", "info", "debug", "warn"] as const) {
            jest.spyOn(console, method).mockImplementation(() => {});
        }
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    describe.each(OLD_SAVES)("%s", (_name, save) => {
        it("loads without clearing or changing a key", () => {
            store(save);

            const game = new BlackjackGame();

            expect(game.getGameState()).toBe(GameState.PlayerTurn);
            expect(game.getPlayerFunds()).toBe(980);
            for (const [key, value] of Object.entries(save)) {
                expect([key, localStorage.getItem(SAVE_PREFIX + key)]).toEqual([key, value]);
            }
        });

        it("can be played to the end of the round", async () => {
            store(save);
            const game = new BlackjackGame();

            await game.getGameActions().resumeRestoredRound();
            expect(game.getGameState()).toBe(GameState.PlayerTurn);
            await game.playerStand();

            expect(game.getGameState()).toBe(GameState.GameOver);
            expect(game.getPlayerHands().every((hand) => hand.result !== GameResult.InProgress)).toBe(true);
        });
    });

    it("reaches the player's turn from a save made before the Dealing state shifted the numbering", async () => {
        const playerTurnBeforeDealing = "2";
        store({ ...SINGLE_HAND, gameState: playerTurnBeforeDealing });
        const game = new BlackjackGame();

        await game.getGameActions().resumeRestoredRound();

        expect(game.getGameState()).toBe(GameState.PlayerTurn);
        expect(activeRanks(game)).toEqual([Rank.Ten, Rank.Nine]);
        expect(game.getPlayerFunds()).toBe(980);
    });

    it("turns a single playerHand into one hand carrying the round's bet", () => {
        store(SINGLE_HAND);

        const game = new BlackjackGame();

        expect(game.getPlayerHands()).toHaveLength(1);
        expect(game.getPlayerHands()[0]).toMatchObject({ bet: 20, isSplitAces: false, isSplitHand: false });
        expect(activeRanks(game)).toEqual([Rank.Ten, Rank.Nine]);
    });

    it("treats insuranceTaken as a resolved offer and keeps the stake", () => {
        store(INSURANCE_TAKEN_ONLY);

        const game = new BlackjackGame();

        expect(game.isInsuranceOfferResolved()).toBe(true);
        expect(game.isInsuranceOfferOpen()).toBe(false);
        expect(game.getInsuranceBetAmount()).toBe(10);
    });

    it("defaults a missing isSplitHand to false and keeps the active hand", () => {
        store(NO_SPLIT_HAND_FLAG);

        const game = new BlackjackGame();

        expect(game.getPlayerHands().map((hand) => hand.isSplitHand)).toEqual([false, false]);
        expect(activeRanks(game)).toEqual([Rank.Ten, Rank.Eight]);
    });
});
