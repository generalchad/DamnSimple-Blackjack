import { Page, expect, test } from "@playwright/test";
import { join } from "node:path";
import { ProductionSite, buildProduction, makeScratchFolder, removeScratchFolder } from "./helpers/ProductionSite";

let scratch: string;
let build: string;
let site: ProductionSite;

test.beforeAll(() => {
    test.setTimeout(180_000);
    scratch = makeScratchFolder();
    build = join(scratch, "build");
    buildProduction(build);
});

test.beforeEach(async () => {
    site = new ProductionSite(build);
    await site.start();
});

test.afterEach(() => site.stop());

test.afterAll(() => removeScratchFolder(scratch));

/** Waits for the table, which needs the game's own file and not only the page. */
async function waitForTable(page: Page): Promise<void> {
    await expect(page.locator("#loadingIndicator")).toBeHidden({ timeout: 60_000 });
}

async function playHand(page: Page): Promise<void> {
    await waitForTable(page);
    const announced = page.locator("#gameStatus");
    await expect(async () => {
        await page.keyboard.press("Enter");
        await expect(announced).toHaveText(/^Place your bet\./, { timeout: 2000 });
    }).toPass();
    await page.keyboard.press("1");
    await page.keyboard.press("Enter");
    await expect(announced).not.toHaveText(/^Place your bet\./);
}

/** The names of the saved files, once the service worker has every one of them. */
async function savedFiles(page: Page): Promise<string[]> {
    return page.evaluate(async () => {
        await navigator.serviceWorker.ready;
        const names = await caches.keys();
        const requests = await Promise.all(names.map(async (name) => (await caches.open(name)).keys()));
        return requests.flat().map((request) => new URL(request.url).pathname.slice(1));
    });
}

test("the game opens and plays with the site out of reach after one visit", async ({ page }) => {
    await page.goto(site.url);
    await expect.poll(() => savedFiles(page)).toContain(site.blackjackFile);
    await site.stop();

    await page.reload();
    await playHand(page);
});

test("a game file that fails to load is tried again", async ({ page }) => {
    site.blackjackFailures = 2;
    await page.goto(site.url);
    await playHand(page);
});

test("a game file that stays out of reach leaves a way to try again", async ({ page }) => {
    site.blackjackFailures = Infinity;
    await page.goto(site.url);
    const tryAgain = page.getByRole("button", { name: "Try Again" });
    await expect(tryAgain).toBeVisible({ timeout: 60_000 });
    await expect(page.locator("#loadingMessage")).toHaveText(/Check your connection/);

    site.blackjackFailures = 0;
    await tryAgain.click();
    await playHand(page);
});

test("an update replaces the saved files and the game still opens", async ({ page }) => {
    await page.goto(site.url);
    const oldFile = site.blackjackFile;
    await expect.poll(() => savedFiles(page)).toContain(oldFile);
    site.publishUpdate(join(scratch, "update"));

    await page.reload();
    await playHand(page);
    await expect.poll(() => savedFiles(page)).toContain(site.blackjackFile);
    await expect.poll(() => savedFiles(page)).not.toContain(oldFile);

    const downloads = site.requestsFor(site.blackjackFile);
    await page.reload();
    await waitForTable(page);
    expect(site.requestsFor(site.blackjackFile)).toBe(downloads);
});
