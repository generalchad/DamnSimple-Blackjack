/** The wait before each new try, so a short loss of connection does not end in an error. */
export const RETRY_DELAYS_MS: readonly number[] = [500, 2000, 5000];

function sleep(ms: number): Promise<void> {
    return new Promise((done) => setTimeout(done, ms));
}

/** Runs `load` until it works, or throws its last error once every retry has failed. */
export async function loadWithRetries<T>(
    load: () => Promise<T>,
    wait: (ms: number) => Promise<void> = sleep,
): Promise<T> {
    for (const delay of RETRY_DELAYS_MS) {
        try {
            return await load();
        } catch {
            await wait(delay);
        }
    }
    return load();
}
