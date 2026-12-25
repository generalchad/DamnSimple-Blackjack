import { Page } from "@playwright/test";

interface DrawWindow {
    slotDraws: number[];
}

/** Makes the next spins land on these stops, a reel at a time. Later spins are left to chance. */
export async function dealStops(page: Page, stops: readonly number[]): Promise<void> {
    await page.evaluate((next) => (window as unknown as DrawWindow).slotDraws.push(...next), stops);
}

/** Call this before the page opens. */
export async function installSlotDraws(page: Page): Promise<void> {
    await page.addInitScript(() => {
        const draws: number[] = [];
        (window as unknown as DrawWindow).slotDraws = draws;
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
