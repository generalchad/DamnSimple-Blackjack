import { Page, expect, test } from "@playwright/test";
import { join } from "node:path";
import { CLASSIC_SLOT } from "../src/games/slots/rules/SlotMachines";
import { waitForGameLoaded } from "./helpers/BabylonGui";
import { ENTRANCE_NEWS, openFloor, pickByKeyboard } from "./helpers/CasinoFloor";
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

const announced = (page: Page) => page.locator("#gameStatus");

/** Goes to a table from the entrance, by the floor map. */
async function sitAtBlackjack(page: Page): Promise<void> {
    await waitForGameLoaded(page);
    await expect(announced(page)).toHaveText(ENTRANCE_NEWS);
    await page.keyboard.press("m");
    await pickByKeyboard(page, "Blackjack, Table 1");
}

async function playHand(page: Page): Promise<void> {
    await expect(announced(page)).toHaveText(/^Place your bet\./, { timeout: 60_000 });
    // Keys wait until the player has sat down, which this build gives no sign of.
    await expect(async () => {
        await page.keyboard.press("Backspace");
        await expect(announced(page)).toHaveText("Bet $0.", { timeout: 1000 });
    }).toPass({ timeout: 30_000 });
    await page.keyboard.press("1");
    await page.keyboard.press("1");
    await expect(announced(page)).toHaveText("Bet $10.");
    await page.keyboard.press("Enter");
    await expect(announced(page)).not.toHaveText(/^(Place your|Bet)/);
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

test("the casino and every game in it open with the site out of reach after one visit", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(site.url);
    const { gameFiles } = site;
    expect(gameFiles.length).toBeGreaterThan(3);
    await expect.poll(() => savedFiles(page)).toEqual(expect.arrayContaining(gameFiles));
    await site.stop();

    await openFloor(page, site.url, "concierge");
    await expect(announced(page)).toContainText("Enter to open cashier");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Get Solo Chips" })).toBeVisible();
    await page.keyboard.press("Escape");

    await openFloor(page, site.url, CLASSIC_SLOT.id);
    await expect(announced(page)).toHaveText(/Press Space to spin\.$/, { timeout: 60_000 });
    await page.keyboard.press("Space");
    await expect(announced(page)).toHaveText(/Funds \$[\d.]+\.$/, { timeout: 30_000 });

    await openFloor(page, site.url, "baccarat");
    await expect(announced(page)).toHaveText(/^Baccarat\. .*Choose a chip/, { timeout: 60_000 });

    await page.evaluate(() => sessionStorage.clear());
    await openFloor(page, site.url);
    await sitAtBlackjack(page);
    await playHand(page);
});

test("a file that fails to load is tried again", async ({ page }) => {
    Object.assign(site.failures, { "game-floor": 2, "game-blackjack": 2 });
    await page.goto(site.url);
    await sitAtBlackjack(page);
    await playHand(page);
});

test("a casino floor that stays out of reach leaves a way to try again", async ({ page }) => {
    site.failures["game-floor"] = Infinity;
    await page.goto(site.url);
    const tryAgain = page.getByRole("button", { name: "Try Again" });
    await expect(tryAgain).toBeVisible({ timeout: 60_000 });
    await expect(page.locator("#loadingMessage")).toHaveText(/Check your connection/);

    site.failures["game-floor"] = 0;
    await tryAgain.click();
    await waitForGameLoaded(page);
    await expect(announced(page)).toHaveText(ENTRANCE_NEWS);
});

test("a game that stays out of reach leaves the player on the floor, to try again", async ({ page }) => {
    // The service worker would fetch the file too, and use up the failures or save the file.
    await page.context().route("**/sw.js", (route) => route.abort());
    site.failures["game-blackjack"] = Infinity;
    await page.goto(site.url);
    await sitAtBlackjack(page);
    await expect(announced(page)).toHaveText(/^Not here yet .*Check your connection/, { timeout: 60_000 });

    site.failures["game-blackjack"] = 0;
    await page.keyboard.press("Enter");
    await playHand(page);
});

test("an update leaves an open page its own files, and the next visit runs the new version", async ({ page }) => {
    await page.goto(site.url);
    const oldFile = site.blackjackFile;
    await expect.poll(() => savedFiles(page)).toContain(oldFile);
    const oldDownloads = site.requestsFor(oldFile);
    site.publishUpdate(join(scratch, "update"));

    // This visit still runs the saved version, and the update arrives before the player sits down.
    await page.reload();
    await expect.poll(() => savedFiles(page)).toContain(site.blackjackFile);
    await sitAtBlackjack(page);
    await playHand(page);
    expect(site.requestsFor(oldFile)).toBe(oldDownloads);

    const downloads = site.requestsFor(site.blackjackFile);
    await page.reload();
    await waitForGameLoaded(page);
    await expect(announced(page)).toHaveText(/You have|Insurance|Place your bet/, { timeout: 60_000 });
    expect(site.requestsFor(site.blackjackFile)).toBe(downloads);

    site.publishUpdate(join(scratch, "second-update"));
    await page.reload();
    await expect.poll(() => savedFiles(page)).toContain(site.blackjackFile);
    await expect.poll(() => savedFiles(page)).not.toContain(oldFile);
});
