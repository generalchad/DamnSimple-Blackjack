import { Page } from "@playwright/test";

interface DrawWindow {
    nextDraws: number[];
}

/** Makes the page's next random numbers these, such as where the reels stop. Later ones are left to chance. */
export async function fixDraws(page: Page, draws: readonly number[]): Promise<void> {
    await page.evaluate((next) => (window as unknown as DrawWindow).nextDraws.push(...next), draws);
}

/** Call this before the page opens. */
export async function installRandomDraws(page: Page): Promise<void> {
    await page.addInitScript(() => {
        const draws: number[] = [];
        (window as unknown as DrawWindow).nextDraws = draws;
        const real = crypto.getRandomValues.bind(crypto);
        crypto.getRandomValues = <T extends ArrayBufferView | null>(array: T): T => {
            if (array instanceof Uint32Array && array.length === 1 && draws.length > 0) {
                array[0] = draws.shift()!;
                return array;
            }
            return real(array as never) as T;
        };
    });
}
