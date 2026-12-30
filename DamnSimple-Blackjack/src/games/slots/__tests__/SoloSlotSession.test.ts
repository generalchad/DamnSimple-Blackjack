import { CasinoWalletStorage } from "../../../core/storage/CasinoWalletStorage";
import { StorageBackend } from "../../../core/storage/KeyValueStorage";
import { CLASSIC_SLOT, VIDEO_SLOT } from "../rules/SlotMachines";
import { SoloSlotSession } from "../SoloSlotSession";

const FUNDS_KEY = "damnSimpleBlackjack_funds";

describe("SoloSlotSession", () => {
    let store: Map<string, string>;
    /** The key of each write, in order. */
    let writes: string[];
    let wallet: CasinoWalletStorage;

    beforeEach(() => {
        store = new Map();
        writes = [];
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

    it("starts from the same funds as Blackjack, at the lowest stake", () => {
        const session = new SoloSlotSession(CLASSIC_SLOT, wallet, () => 0);
        expect(session).toMatchObject({ balanceCents: 100_000, stakeChips: 1, lastSpin: null, canSpin: true });
        expect(writes).toEqual([]);
    });

    it("has settled a spin in one write by the time it returns, so a reload neither loses nor repeats it", () => {
        store.set(FUNDS_KEY, "20.5");
        const session = new SoloSlotSession(CLASSIC_SLOT, wallet, (max) => max - 1);
        session.chooseStake(5);
        writes.length = 0;
        const result = session.spin();
        expect(result?.payoutCents).toBe(500_000);
        expect(store.get(FUNDS_KEY)).toBe("5015.5");
        expect(writes.filter((key) => key === FUNDS_KEY)).toHaveLength(1);

        const reloaded = new SoloSlotSession(CLASSIC_SLOT, wallet, () => 0);
        expect(reloaded).toMatchObject({ balanceCents: 501_550, stakeChips: 5, lastSpin: result });
    });

    it("conserves every cent over many spins of both machines on one wallet", () => {
        let draws = 0;
        const randomInt = (max: number): number => (draws++ * 7 + 3) % max;
        let expected = 100_000;
        for (const machine of [CLASSIC_SLOT, VIDEO_SLOT]) {
            const session = new SoloSlotSession(machine, wallet, randomInt);
            for (let spins = 0; spins < 200 && session.canSpin; spins++) {
                expected += session.spin()!.payoutCents - 100;
                expect(session.balanceCents).toBe(expected);
            }
        }
        expect(wallet.loadCents(0)).toBe(expected);
    });

    it("keeps each machine's own stake and last spin", () => {
        const classic = new SoloSlotSession(CLASSIC_SLOT, wallet, () => 1);
        classic.chooseStake(10);
        classic.spin();
        expect(new SoloSlotSession(VIDEO_SLOT, wallet, () => 0)).toMatchObject({ stakeChips: 1, lastSpin: null });
    });

    it("refuses a spin the player cannot afford, and saves nothing", () => {
        store.set(FUNDS_KEY, "4.99");
        const session = new SoloSlotSession(CLASSIC_SLOT, wallet, () => 0);
        session.chooseStake(5);
        writes.length = 0;
        expect(session.canSpin).toBe(false);
        expect(session.isOutOfFunds).toBe(false);
        expect(session.spin()).toBeNull();
        expect(writes).toEqual([]);
    });

    it("is out of funds below the lowest stake, until they are reset", () => {
        store.set(FUNDS_KEY, "0.5");
        const session = new SoloSlotSession(CLASSIC_SLOT, wallet, () => 0);
        expect(session.isOutOfFunds).toBe(true);
        session.resetFunds();
        expect(session).toMatchObject({ balanceCents: 100_000, isOutOfFunds: false });
        expect(store.get(FUNDS_KEY)).toBe("1000");
    });

    it("builds any stake from chips, as far as the machine and the funds go", () => {
        const session = new SoloSlotSession(CLASSIC_SLOT, wallet, () => 0);
        const press = (chips: number): number => {
            const next = session.stakeWith(chips);
            if (next !== null) {
                session.chooseStake(next);
            }
            return session.stakeChips;
        };
        expect([5, 10, 1, -5, -25, -1].map(press)).toEqual([6, 16, 17, 12, 0, 0]);
        expect([100, 100, 100, 100, 100, 100].map(press)).toEqual([100, 200, 300, 400, 500, 500]);
        expect(session.stakeWith(1)).toBeNull();
        store.set(FUNDS_KEY, "32.5");
        const poor = new SoloSlotSession(VIDEO_SLOT, wallet, () => 0);
        expect(poor.stakeWith(100)).toBe(32);
    });
});
