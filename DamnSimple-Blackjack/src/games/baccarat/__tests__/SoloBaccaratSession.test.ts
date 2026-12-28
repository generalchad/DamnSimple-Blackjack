import { CasinoWalletStorage } from "../../../core/storage/CasinoWalletStorage";
import { StorageBackend } from "../../../core/storage/KeyValueStorage";
import { totalChips } from "../rules/BaccaratBets";
import { SoloBaccaratSession } from "../SoloBaccaratSession";

const FUNDS_KEY = "damnSimpleBlackjack_funds";

describe("SoloBaccaratSession", () => {
    let store: Map<string, string>;
    /** The key of each write, in order. */
    let writes: string[];
    let wallet: CasinoWalletStorage;
    let draws: number;
    const randomInt = (max: number): number => (draws++ * 7919 + 3) % max;

    beforeEach(() => {
        store = new Map();
        writes = [];
        draws = 0;
        const backend: StorageBackend = {
            getItem: (key) => store.get(key) ?? null,
            setItem: (key, value) => {
                writes.push(key);
                store.set(key, value);
            },
            removeItem: (key) => void store.delete(key),
        };
        wallet = new CasinoWalletStorage(() => backend);
    });

    it("starts from the same funds as Blackjack, with nothing dealt", () => {
        const session = new SoloBaccaratSession(wallet, randomInt);
        expect(session).toMatchObject({ balanceCents: 100_000, bettingFunds: 1000, lastRound: null, winners: [] });
        expect(writes).toEqual([]);
    });

    it("has settled a coup in one write by the time it returns, so a reload neither loses nor repeats it", () => {
        store.set(FUNDS_KEY, "120.5");
        const session = new SoloBaccaratSession(wallet, randomInt);
        const round = session.deal({ player: 50, banker: 50, tie: 5 })!;
        const paid = Object.values(round.results).reduce((sum, { payoutCents }) => sum + payoutCents, 0);
        expect(session.balanceCents).toBe(12_050 - 10_500 + paid);
        expect(writes.filter((key) => key === FUNDS_KEY)).toHaveLength(1);

        const reloaded = new SoloBaccaratSession(wallet, randomInt);
        expect(reloaded.lastRound).toEqual(round);
        expect(reloaded).toMatchObject({
            balanceCents: session.balanceCents,
            winners: session.winners,
            cardsLeft: session.cardsLeft,
        });
    });

    it("turns down bets it cannot take, and writes nothing", () => {
        const session = new SoloBaccaratSession(wallet, randomInt);
        expect(session.deal({ player: 1001 })).toBeNull();
        expect(session.deal({ player: 3 })).toBeNull();
        expect(session).toMatchObject({ balanceCents: 100_000, lastRound: null });
        expect(writes).toEqual([]);
    });

    it("conserves every cent over many coups and shoes", () => {
        const session = new SoloBaccaratSession(wallet, randomInt);
        let expected = 100_000;
        for (let coup = 0; coup < 400 && !session.isOutOfFunds; coup++) {
            const bets = { player: 5, banker: coup % 3 === 0 ? 5 : 0 };
            if (totalChips(bets) > session.bettingFunds) {
                break;
            }
            const { results } = session.deal(bets)!;
            for (const { stakeCents, payoutCents } of Object.values(results)) {
                expected += payoutCents - stakeCents;
            }
            expect(session.balanceCents).toBe(expected);
        }
        expect(wallet.loadCents(0)).toBe(expected);
    });

    it("goes back to the starting funds on request, and keeps the table", () => {
        const session = new SoloBaccaratSession(wallet, randomInt);
        session.deal({ banker: 100 });
        const { lastRound } = session;
        session.resetSoloFunds();
        expect(session).toMatchObject({ balanceCents: 100_000, lastRound, isOutOfFunds: false });
        expect(store.get(FUNDS_KEY)).toBe("1000");
    });

    it("knows when no bet can be afforded", () => {
        store.set(FUNDS_KEY, "4.95");
        expect(new SoloBaccaratSession(wallet, randomInt)).toMatchObject({ isOutOfFunds: true, bettingFunds: 4 });
    });
});
