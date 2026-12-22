import { BlackjackGame } from "../BlackjackGame";
import { Rank, Suit } from "../Card";
import { GameResult, GameState } from "../GameState";
import { GameStorage } from "../GameStorage";
import { MemoryStorage } from "./helpers";

const SAVE_PREFIX = "damnSimpleBlackjack_";
const ROUND_KEYS = [
    "gameState",
    "currentBet",
    "gameResult",
    "playerHands",
    "playerHand",
    "activePlayerHandIndex",
    "dealerHand",
    "insuranceOfferResolved",
    "insuranceBet",
];

const TEN = { suit: Suit.Hearts, rank: Rank.Ten, faceUp: true };
const NINE = { suit: Suit.Clubs, rank: Rank.Nine, faceUp: true };
const HAND = {
    id: "hand-0",
    cards: [TEN, NINE],
    bet: 20,
    result: GameResult.InProgress,
    isResolved: false,
    canHit: true,
    isBlackjack: false,
    isSplitAces: false,
    isSplitHand: false,
};
const VALID_SAVE: Record<string, string> = {
    funds: "980.5",
    qualityLevel: "Low",
    uiScaleLevel: "Large",
    numDecks: "2",
    gameState: String(GameState.PlayerTurn),
    currentBet: "20",
    gameResult: String(GameResult.InProgress),
    playerHands: JSON.stringify([HAND]),
    activePlayerHandIndex: "0",
    dealerHand: JSON.stringify([TEN, NINE]),
    insuranceOfferResolved: "true",
    insuranceBet: "10",
};

const read = (key: string): string | null => localStorage.getItem(SAVE_PREFIX + key);

const store = (save: Record<string, string>): void => {
    for (const [key, value] of Object.entries(save)) {
        localStorage.setItem(SAVE_PREFIX + key, value);
    }
};

const hands = (...values: unknown[]): Record<string, string> => ({ playerHands: JSON.stringify(values) });
const dealer = (...values: unknown[]): Record<string, string> => ({ dealerHand: JSON.stringify(values) });

const CORRUPT_ROUNDS: ReadonlyArray<[string, Record<string, string>]> = [
    ["a null hand", hands(null)],
    ["a hand without cards", hands({ ...HAND, cards: undefined })],
    ["a null card", hands({ ...HAND, cards: [null, TEN] })],
    ["a card that is a string", hands({ ...HAND, cards: ["10 of Hearts"] })],
    ["an unknown suit", hands({ ...HAND, cards: [{ ...TEN, suit: "Stars" }] })],
    ["an unknown rank", hands({ ...HAND, cards: [{ ...TEN, rank: "1" }] })],
    ["a face-up flag that is not a boolean", hands({ ...HAND, cards: [{ ...TEN, faceUp: "false" }] })],
    ["a hand bet of null, as NaN is saved", hands({ ...HAND, bet: null })],
    ["a negative hand bet", hands({ ...HAND, bet: -20 })],
    ["an unknown hand result", hands({ ...HAND, result: 99 })],
    ["a hand flag that is not a boolean", hands({ ...HAND, isResolved: "yes" })],
    ["one bad hand among good ones", hands(HAND, { ...HAND, id: "hand-1", bet: "20" })],
    ["a player's turn with no hands", hands()],
    ["hands that are not a list", { playerHands: "{}" }],
    ["broken JSON", { playerHands: "[{" }],
    ["a null dealer card", dealer(null)],
    ["an unknown dealer rank", dealer({ ...TEN, rank: "11" })],
    ["a bet that is not a number", { currentBet: "NaN" }],
    ["a negative bet", { currentBet: "-20" }],
    ["an unknown result", { gameResult: "99" }],
    ["an unknown state", { gameState: "99" }],
    ["a state that is not a number", { gameState: "PlayerTurn" }],
];

describe("Corrupt saves", () => {
    beforeEach(() => {
        Object.defineProperty(globalThis, "localStorage", {
            value: new MemoryStorage(),
            configurable: true,
            writable: true,
        });
        for (const method of ["log", "info", "debug", "warn", "error"] as const) {
            jest.spyOn(console, method).mockImplementation(() => {});
        }
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    const expectFreshTableWithSettingsKept = (game: BlackjackGame): void => {
        expect(game.getGameState()).toBe(GameState.Initial);
        expect(game.getPlayerHands()).toEqual([]);
        expect(game.getInsuranceBetAmount()).toBe(0);
        expect(game.getPlayerFunds()).toBe(980.5);
        for (const key of ["funds", "qualityLevel", "uiScaleLevel", "numDecks"]) {
            expect([key, read(key)]).toEqual([key, VALID_SAVE[key]]);
        }
    };

    it("restores the save these cases are built from", () => {
        store(VALID_SAVE);

        const game = new BlackjackGame();

        expect(game.getGameState()).toBe(GameState.PlayerTurn);
        expect(game.getPlayerHands()).toHaveLength(1);
        expect(game.getInsuranceBetAmount()).toBe(10);
    });

    it.each(CORRUPT_ROUNDS)("starts a fresh table with funds and settings intact after %s", (_name, corruption) => {
        store({ ...VALID_SAVE, ...corruption });

        expect(GameStorage.loadGameState().gameState).toBeNull();
        expect(ROUND_KEYS.filter((key) => read(key) !== null)).toEqual([]);

        store({ ...VALID_SAVE, ...corruption });
        const game = new BlackjackGame();

        expectFreshTableWithSettingsKept(game);
        expect(game.startNewGame(20)).toBe(true);
    });

    it("does not bring back an old single hand when the current hands are corrupt", () => {
        store({ ...VALID_SAVE, playerHands: "[null]", playerHand: JSON.stringify([TEN, NINE]) });

        expectFreshTableWithSettingsKept(new BlackjackGame());
    });

    it("starts a fresh table when restoring throws for a reason validation did not foresee", () => {
        store(VALID_SAVE);
        jest.spyOn(BlackjackGame.prototype, "setPlayerHands").mockImplementationOnce(() => {
            throw new Error("unforeseen");
        });

        expectFreshTableWithSettingsKept(new BlackjackGame());
    });

    it.each(["7", "-1", "1.5", "abc"])("falls back to the first hand for the active hand index %s", (index) => {
        store({ ...VALID_SAVE, activePlayerHandIndex: index });

        const game = new BlackjackGame();

        expect(game.getGameState()).toBe(GameState.PlayerTurn);
        expect(game.getActivePlayerHandIndex()).toBe(0);
    });

    it.each(["NaN", "Infinity", "-5", "lots"])("replaces saved funds of %s with the default", (funds) => {
        store({ ...VALID_SAVE, funds });

        const game = new BlackjackGame();

        expect(game.getPlayerFunds()).toBe(1000);
        expect(game.getGameState()).toBe(GameState.PlayerTurn);
    });
});
