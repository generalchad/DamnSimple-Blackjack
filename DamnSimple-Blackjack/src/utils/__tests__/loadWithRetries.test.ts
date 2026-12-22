import { RETRY_DELAYS_MS, loadWithRetries } from "../loadWithRetries";

describe("loadWithRetries", () => {
    const setUp = (failures: number) => {
        const waits: number[] = [];
        let tries = 0;
        const load = (): Promise<string> =>
            ++tries <= failures ? Promise.reject(new Error(`try ${tries}`)) : Promise.resolve("loaded");
        const wait = (ms: number): Promise<void> => {
            waits.push(ms);
            return Promise.resolve();
        };
        return { result: loadWithRetries(load, wait), waits, tries: () => tries };
    };

    it("does not wait when the first try works", async () => {
        const { result, waits, tries } = setUp(0);
        await expect(result).resolves.toBe("loaded");
        expect(waits).toEqual([]);
        expect(tries()).toBe(1);
    });

    it("tries again after each wait until one works", async () => {
        const { result, waits } = setUp(RETRY_DELAYS_MS.length);
        await expect(result).resolves.toBe("loaded");
        expect(waits).toEqual(RETRY_DELAYS_MS);
    });

    it("gives up with the last error", async () => {
        const { result, tries } = setUp(Infinity);
        await expect(result).rejects.toThrow(`try ${RETRY_DELAYS_MS.length + 1}`);
        expect(tries()).toBe(RETRY_DELAYS_MS.length + 1);
    });
});
