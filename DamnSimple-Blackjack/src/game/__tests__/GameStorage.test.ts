import { GameStorage } from "../GameStorage";
import { Constants, DEFAULT_QUALITY_LEVEL, DEFAULT_UI_SCALE_LEVEL } from "../../Constants";

describe("GameStorage", () => {
    let store: Record<string, string>;
    const originalLocalStorage = globalThis.localStorage;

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
        Object.defineProperty(globalThis, "localStorage", {
            value: originalLocalStorage,
            configurable: true,
            writable: true,
        });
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
    });
});
