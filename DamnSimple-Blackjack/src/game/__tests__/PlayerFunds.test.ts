import { FundsStorage, PlayerFunds } from "../PlayerFunds";

class InMemoryFundsStorage implements FundsStorage {
    public storedFunds: number | null;
    public saveCalls: number[] = [];

    constructor(initialFunds: number | null = null) {
        this.storedFunds = initialFunds;
    }

    public loadFunds(defaultFunds: number): number {
        return this.storedFunds !== null ? this.storedFunds : defaultFunds;
    }

    public saveFunds(funds: number): void {
        this.storedFunds = funds;
        this.saveCalls.push(funds);
    }
}

describe("PlayerFunds", () => {
    beforeEach(() => {
        jest.spyOn(console, "log").mockImplementation(() => {});
        jest.spyOn(console, "warn").mockImplementation(() => {});
        jest.spyOn(console, "error").mockImplementation(() => {});
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it("initializes from storage.loadFunds(defaultFunds)", () => {
        const emptyStorage = new InMemoryFundsStorage();
        const defaultFunds = new PlayerFunds(emptyStorage, 500);
        expect(defaultFunds.getFunds()).toBe(500);

        const populatedStorage = new InMemoryFundsStorage(1250);
        const loadedFunds = new PlayerFunds(populatedStorage, 500);
        expect(loadedFunds.getFunds()).toBe(1250);
    });

    it("addFunds increases balance and persists via saveFunds, and ignores negative amounts", () => {
        const storage = new InMemoryFundsStorage();
        const playerFunds = new PlayerFunds(storage, 1000);

        playerFunds.addFunds(250);
        expect(playerFunds.getFunds()).toBe(1250);
        expect(storage.storedFunds).toBe(1250);
        expect(storage.saveCalls).toEqual([1250]);

        playerFunds.addFunds(-100);
        expect(playerFunds.getFunds()).toBe(1250);
        expect(storage.saveCalls).toEqual([1250]);
    });

    it("deductFunds deducts and returns true when sufficient, refuses and returns false when insufficient or negative", () => {
        const storage = new InMemoryFundsStorage();
        const playerFunds = new PlayerFunds(storage, 1000);

        expect(playerFunds.deductFunds(400)).toBe(true);
        expect(playerFunds.getFunds()).toBe(600);
        expect(storage.storedFunds).toBe(600);
        expect(storage.saveCalls).toEqual([600]);

        expect(playerFunds.deductFunds(700)).toBe(false);
        expect(playerFunds.getFunds()).toBe(600);
        expect(storage.saveCalls).toEqual([600]);

        expect(playerFunds.deductFunds(-50)).toBe(false);
        expect(playerFunds.getFunds()).toBe(600);
        expect(storage.saveCalls).toEqual([600]);
    });

    it("setFunds sets non-negative amounts and rejects negative amounts", () => {
        const storage = new InMemoryFundsStorage();
        const playerFunds = new PlayerFunds(storage, 1000);

        playerFunds.setFunds(2500);
        expect(playerFunds.getFunds()).toBe(2500);
        expect(storage.storedFunds).toBe(2500);
        expect(storage.saveCalls).toEqual([2500]);

        playerFunds.setFunds(0);
        expect(playerFunds.getFunds()).toBe(0);
        expect(storage.storedFunds).toBe(0);
        expect(storage.saveCalls).toEqual([2500, 0]);

        playerFunds.setFunds(-10);
        expect(playerFunds.getFunds()).toBe(0);
        expect(storage.saveCalls).toEqual([2500, 0]);
    });

    it.each([NaN, Infinity, -Infinity])("refuses %s in every operation", (amount) => {
        const storage = new InMemoryFundsStorage();
        const playerFunds = new PlayerFunds(storage, 1000);

        playerFunds.setFunds(amount);
        playerFunds.addFunds(amount);
        expect(playerFunds.deductFunds(amount)).toBe(false);

        expect(playerFunds.getFunds()).toBe(1000);
        expect(storage.saveCalls).toEqual([]);
    });

    it("starts from the default when storage holds something that is not an amount", () => {
        expect(new PlayerFunds(new InMemoryFundsStorage(NaN), 1000).getFunds()).toBe(1000);
    });

    it("resetFunds restores defaultFunds and persists", () => {
        const storage = new InMemoryFundsStorage(300);
        const playerFunds = new PlayerFunds(storage, 1000);
        expect(playerFunds.getFunds()).toBe(300);

        playerFunds.resetFunds();
        expect(playerFunds.getFunds()).toBe(1000);
        expect(storage.storedFunds).toBe(1000);
        expect(storage.saveCalls).toEqual([1000]);
    });
});
