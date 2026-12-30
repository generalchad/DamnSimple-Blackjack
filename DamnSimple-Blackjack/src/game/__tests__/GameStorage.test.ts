import { GameStorage } from "../GameStorage";
import { Constants, DEFAULT_QUALITY_LEVEL, DEFAULT_MOUSE_SPEED_LEVEL, DEFAULT_UI_SCALE_LEVEL } from "../../Constants";
import { PlayerHandInfo } from "../BlackjackGame";
import { Card, Rank, Suit } from "../Card";
import { GameResult, GameState } from "../GameState";

const HAND: PlayerHandInfo = {
    id: "hand-0",
    cards: [new Card(Suit.Hearts, Rank.Ten), new Card(Suit.Clubs, Rank.Nine)],
    bet: 20,
    result: GameResult.InProgress,
    isResolved: false,
    canHit: true,
    isBlackjack: false,
    isSplitAces: false,
};
const DEALER_CARDS = [new Card(Suit.Spades, Rank.Six), new Card(Suit.Spades, Rank.Ace)];

describe("GameStorage", () => {
    let store: Record<string, string>;
    const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");

    beforeEach(() => {
        store = {};
        const mockStorage: Storage = {
            get length(): number {
                return Object.keys(store).length;
            },
            clear(): void {
                store = {};
            },
            getItem(key: string): string | null {
                return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
            },
            key(index: number): string | null {
                const keys = Object.keys(store);
                return keys[index] ?? null;
            },
            removeItem(key: string): void {
                delete store[key];
            },
            setItem(key: string, value: string): void {
                store[key] = String(value);
            },
        };
        Object.defineProperty(globalThis, "localStorage", {
            value: mockStorage,
            configurable: true,
            writable: true,
        });
    });

    afterEach(() => {
        if (originalLocalStorage) {
            Object.defineProperty(globalThis, "localStorage", originalLocalStorage);
        }
    });

    it("returns Constants.DEFAULT_NUM_DECKS when nothing is stored", () => {
        expect(GameStorage.loadNumDecks()).toBe(Constants.DEFAULT_NUM_DECKS);
    });

    it("returns the saved value when a valid deck count (1..8) is stored", () => {
        GameStorage.saveNumDecks(2);
        expect(GameStorage.loadNumDecks()).toBe(2);

        GameStorage.saveNumDecks(8);
        expect(GameStorage.loadNumDecks()).toBe(8);
    });

    it("falls back to Constants.DEFAULT_NUM_DECKS when an out-of-range or non-numeric value is stored", () => {
        globalThis.localStorage.setItem("damnSimpleBlackjack_numDecks", "0");
        expect(GameStorage.loadNumDecks()).toBe(Constants.DEFAULT_NUM_DECKS);

        globalThis.localStorage.setItem("damnSimpleBlackjack_numDecks", "9");
        expect(GameStorage.loadNumDecks()).toBe(Constants.DEFAULT_NUM_DECKS);

        globalThis.localStorage.setItem("damnSimpleBlackjack_numDecks", "abc");
        expect(GameStorage.loadNumDecks()).toBe(Constants.DEFAULT_NUM_DECKS);
    });

    it("saves and loads funds, quality level, and UI scale level settings", () => {
        expect(GameStorage.loadFunds(1000)).toBe(1000);
        GameStorage.saveFunds(1500);
        expect(GameStorage.loadFunds(1000)).toBe(1500);

        expect(GameStorage.loadQualityLevel()).toBe(DEFAULT_QUALITY_LEVEL);
        GameStorage.saveQualityLevel("Low");
        expect(GameStorage.loadQualityLevel()).toBe("Low");

        expect(GameStorage.loadUIScaleLevel()).toBe(DEFAULT_UI_SCALE_LEVEL);
        GameStorage.saveUIScaleLevel("Large");
        expect(GameStorage.loadUIScaleLevel()).toBe("Large");

        expect(GameStorage.loadMouseSpeedLevel()).toBe(DEFAULT_MOUSE_SPEED_LEVEL);
        GameStorage.saveMouseSpeedLevel("Fast");
        expect(GameStorage.loadMouseSpeedLevel()).toBe("Fast");
    });

    it("round-trips half-dollar funds", () => {
        GameStorage.saveFunds(1022.5);
        expect(GameStorage.loadFunds(1000)).toBe(1022.5);
    });

    it("round-trips a half-dollar bet and insurance stake", () => {
        GameStorage.saveGameState(
            GameState.PlayerTurn,
            15.5,
            GameResult.InProgress,
            [HAND],
            0,
            DEALER_CARDS,
            true,
            7.5,
            false,
        );

        const loaded = GameStorage.loadGameState();

        expect(loaded.currentBet).toBe(15.5);
        expect(loaded.insuranceBetAmount).toBe(7.5);
    });

    it("loads an old whole-number save unchanged", () => {
        const key = (name: string): string => `damnSimpleBlackjack_${name}`;
        globalThis.localStorage.setItem(key("funds"), "1500");
        globalThis.localStorage.setItem(key("gameState"), String(GameState.PlayerTurn));
        globalThis.localStorage.setItem(key("currentBet"), "20");
        globalThis.localStorage.setItem(key("gameResult"), String(GameResult.InProgress));
        globalThis.localStorage.setItem(key("playerHands"), JSON.stringify([{ ...HAND, cards: [] }]));
        globalThis.localStorage.setItem(key("dealerHand"), "[]");
        globalThis.localStorage.setItem(key("insuranceBet"), "10");

        const loaded = GameStorage.loadGameState();

        expect(GameStorage.loadFunds(1000)).toBe(1500);
        expect(loaded.currentBet).toBe(20);
        expect(loaded.insuranceBetAmount).toBe(10);
    });

    describe("loading a corrupt round", () => {
        const saveRoundAndSettings = (): void => {
            GameStorage.saveFunds(1022.5);
            GameStorage.saveQualityLevel("Low");
            GameStorage.saveUIScaleLevel("Large");
            GameStorage.saveNumDecks(2);
            GameStorage.saveGameState(
                GameState.PlayerTurn,
                20,
                GameResult.InProgress,
                [HAND],
                0,
                DEALER_CARDS,
                true,
                10,
                false,
            );
        };

        const expectRoundGoneAndSettingsKept = (): void => {
            expect(GameStorage.loadGameState().gameState).toBeNull();
            expect(globalThis.localStorage.getItem("damnSimpleBlackjack_gameState")).toBeNull();
            expect(globalThis.localStorage.getItem("damnSimpleBlackjack_playerHands")).toBeNull();
            expect(globalThis.localStorage.getItem("damnSimpleBlackjack_insuranceBet")).toBeNull();
            expect(GameStorage.loadFunds(0)).toBe(1022.5);
            expect(GameStorage.loadQualityLevel()).toBe("Low");
            expect(GameStorage.loadUIScaleLevel()).toBe("Large");
            expect(GameStorage.loadNumDecks()).toBe(2);
        };

        it("keeps funds and settings when playerHands is not valid", () => {
            saveRoundAndSettings();
            globalThis.localStorage.setItem("damnSimpleBlackjack_playerHands", "{not json");

            expectRoundGoneAndSettingsKept();
        });

        it("keeps funds and settings when dealerHand is missing", () => {
            saveRoundAndSettings();
            globalThis.localStorage.removeItem("damnSimpleBlackjack_dealerHand");

            expectRoundGoneAndSettingsKept();
        });

        it("keeps funds and settings when the saved state is not a state", () => {
            saveRoundAndSettings();
            globalThis.localStorage.setItem("damnSimpleBlackjack_gameState", "99");

            expectRoundGoneAndSettingsKept();
        });

        it("still clears everything on an explicit reset", () => {
            saveRoundAndSettings();

            GameStorage.clearAllGameData();

            expect(GameStorage.loadFunds(1000)).toBe(1000);
            expect(GameStorage.loadQualityLevel()).toBe(DEFAULT_QUALITY_LEVEL);
            expect(GameStorage.loadNumDecks()).toBe(Constants.DEFAULT_NUM_DECKS);
        });
    });

    it.each(["abc", "Infinity", "-Infinity", "1e309"])("falls back for invalid stored amount %s", (raw) => {
        GameStorage.saveGameState(
            GameState.PlayerTurn,
            20,
            GameResult.InProgress,
            [HAND],
            0,
            DEALER_CARDS,
            true,
            10,
            false,
        );
        globalThis.localStorage.setItem("damnSimpleBlackjack_funds", raw);
        globalThis.localStorage.setItem("damnSimpleBlackjack_insuranceBet", raw);

        expect(GameStorage.loadFunds(1000)).toBe(1000);
        expect(GameStorage.loadGameState().insuranceBetAmount).toBe(0);

        globalThis.localStorage.setItem("damnSimpleBlackjack_currentBet", raw);
        expect(GameStorage.loadGameState().gameState).toBeNull();
    });
});
