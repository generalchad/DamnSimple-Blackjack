import { Logger, LogLevel } from "../../../utils/Logger";
import { CasinoWalletStorage } from "../CasinoWalletStorage";
import { StorageBackend } from "../KeyValueStorage";

const FUNDS_KEY = "damnSimpleBlackjack_funds";
const DEFAULT_CENTS = 100_000;

describe("CasinoWalletStorage", () => {
    let store: Map<string, string>;
    let wallet: CasinoWalletStorage;

    beforeEach(() => {
        store = new Map();
        const backend: StorageBackend = {
            getItem: (key) => store.get(key) ?? null,
            setItem: (key, value) => void store.set(key, value),
            removeItem: (key) => void store.delete(key),
        };
        wallet = new CasinoWalletStorage(() => backend);
    });

    it.each([
        ["1000", 100_000],
        ["980.5", 98_050],
        ["0.5", 50],
        ["0", 0],
        ["10.55", 1055],
        ["1234567.5", 123_456_750],
    ])("reads a Blackjack balance of %s chips as exactly %i cents", (saved, cents) => {
        store.set(FUNDS_KEY, saved);
        expect(wallet.loadCents(DEFAULT_CENTS)).toBe(cents);
        expect(store.get(FUNDS_KEY)).toBe(saved);
    });

    it.each([[null], [""], ["abc"], ["-5"], ["Infinity"]])("starts from the default for a balance of %p", (saved) => {
        if (saved !== null) store.set(FUNDS_KEY, saved);
        expect(wallet.loadCents(DEFAULT_CENTS)).toBe(DEFAULT_CENTS);
    });

    it("writes the balance where older versions read it, in chips", () => {
        wallet.saveCents(98_050);
        expect([...store]).toEqual([[FUNDS_KEY, "980.5"]]);
        expect(wallet.loadCents(DEFAULT_CENTS)).toBe(98_050);
    });

    it("reads back every number of cents it writes", () => {
        for (let cents = 0; cents <= 10_000; cents++) {
            wallet.saveCents(cents);
            expect(wallet.loadCents(DEFAULT_CENTS)).toBe(cents);
        }
    });

    it("keeps the saved balance rather than writing one that is not whole cents", () => {
        const level = Logger.getLevel();
        Logger.setLevel(LogLevel.None);
        wallet.saveCents(500);
        wallet.saveCents(Number.NaN);
        wallet.saveCents(-1);
        wallet.saveCents(10.5);
        Logger.setLevel(level);
        expect(wallet.loadCents(DEFAULT_CENTS)).toBe(500);
    });

    it("keeps one round per game, apart from each other and from the balance", () => {
        wallet.saveCents(500);
        wallet.saveRound("roulette", { bets: [100] });
        wallet.saveRound("sic-bo", { bets: [200] });
        expect(store.get("dsCasino_round_roulette")).toBe('{"bets":[100]}');

        wallet.clearRound("roulette");

        expect(wallet.loadRound("roulette")).toBeNull();
        expect(wallet.loadRound("sic-bo")).toEqual({ bets: [200] });
        expect(wallet.loadCents(DEFAULT_CENTS)).toBe(500);
    });

    it("treats an unreadable round as none", () => {
        store.set("dsCasino_round_slots", "{oops");
        expect(wallet.loadRound("slots")).toBeNull();
    });
});
