import { Browser, expect, Page, test } from "@playwright/test";
import {
    clickGuiControl,
    installGuiHooks,
    readGuiControl,
    waitForGameLoaded,
    waitForGuiControl,
} from "./helpers/BabylonGui";
import { DESKTOP, expectButtonsFit, openFloor, PHONE } from "./helpers/CasinoFloor";
import { LocalMultiplayerStack } from "./helpers/Harness";

const TIMEOUT = { timeout: 90_000 };
const BUTTONS = ["mainButton", "playersButton", "rulesButton", "leaveButton"];

const statusOf = (page: Page) => page.locator("#gameStatus");
const expectNews = (page: Page, news: string | RegExp) => expect(statusOf(page)).toHaveText(news, TIMEOUT);
const expectMain = (page: Page, label: string | RegExp) =>
    expect.poll(async () => (await readGuiControl(page, "mainButton")).text, TIMEOUT).toMatch(label);

/** What the big button says, one press after another, until the player has made their move. */
const POOL_STEPS = ["To the Ball", "Lean In", /^Shoot \d+%$/];

async function pressThrough(page: Page, steps: readonly (string | RegExp)[]): Promise<void> {
    for (const label of steps) {
        await expectMain(page, label);
        await page.keyboard.press("Enter");
    }
}

async function openPage(browser: Browser, viewport: typeof PHONE, problems: string[]): Promise<Page> {
    const context = await browser.newContext({ viewport });
    await installGuiHooks(context);
    const page = await context.newPage();
    page.on("pageerror", (error) => problems.push(error.message));
    // Moves are then shown at once, so that nobody waits for balls to stop.
    await page.emulateMedia({ reducedMotion: "reduce" });
    return page;
}

/** Sits down alone first, because leaving that table is the short way to stand in front of it. */
async function joinOnline(page: Page, url: string, game: string): Promise<void> {
    await openFloor(page, url, game);
    await waitForGuiControl(page, "leaveButton", { timeoutMs: 60_000 });
    await page.keyboard.press("q");
    await clickGuiControl(page, "floorJoinOnlineButton", { timeoutMs: 60_000 });
    await waitForGuiControl(page, "playersButton", { timeoutMs: 60_000 });
}

test("pool, darts and crokinole are played against the computer", async ({ browser }) => {
    test.setTimeout(300_000);
    const problems: string[] = [];
    const stack = await LocalMultiplayerStack.start({ multiplayerUrl: "", startServer: false });
    try {
        const page = await openPage(browser, PHONE, problems);
        for (const [game, turn, steps] of [
            ["pool", /Your (break|turn)|Free shot/, POOL_STEPS],
            ["darts", /Your turn/, ["To the Line", "Throw"]],
            ["crokinole", /Your turn, \d discs? left/, ["Shoot"]],
        ] as const) {
            await openFloor(page, stack.clientUrl, game);
            await expectNews(page, "Press Play to start");
            await expectButtonsFit(page, BUTTONS, PHONE, "playersPanel");
            await page.keyboard.press("Enter");
            await expectNews(page, turn);
            const before = await statusOf(page).innerText();
            await pressThrough(page, steps);
            await expect(statusOf(page)).not.toHaveText(before, TIMEOUT);
        }
        // The computer has played by now, and the board is ready for the player again.
        await expectNews(page, /Your turn, \d discs? left/);
        // The match is still there after a reload.
        const score = await statusOf(page).innerText();
        expect(score).not.toBe("Press Play to start");
        await page.reload();
        await waitForGameLoaded(page);
        await expectMain(page, "Shoot");
        expect(problems).toEqual([]);
    } finally {
        await stack.cleanup();
    }
});

test("two players share a pool table, and one of them reloads on their turn", async ({ browser }) => {
    test.setTimeout(300_000);
    const problems: string[] = [];
    const stack = await LocalMultiplayerStack.start();
    try {
        const ann = await openPage(browser, DESKTOP, problems);
        const bob = await openPage(browser, PHONE, problems);
        await joinOnline(ann, stack.clientUrl, "pool");
        await expectNews(ann, "Wait for a player, or add the computer");
        await joinOnline(bob, stack.clientUrl, "pool");
        await expectNews(ann, "Press Ready when you are");
        await ann.keyboard.press("Enter");
        await expectNews(ann, "Waiting for the others");
        await bob.keyboard.press("Enter");
        await expectNews(ann, /Your break|to play/);

        const isAnns = (await statusOf(ann).innerText()) === "Your break";
        const [breaker, other] = isAnns ? [ann, bob] : [bob, ann];
        await expectNews(breaker, "Your break");
        await expectNews(other, /^Seat \d to play$/);
        await pressThrough(breaker, POOL_STEPS);
        await expectNews(other, /^(.+\. )?(Your turn|Your break|Seat \d to play)$/);

        await breaker.reload();
        await waitForGuiControl(breaker, "playersButton", { timeoutMs: 60_000 });
        await expectNews(breaker, /Your turn|Your break|Shoot again|Seat \d to play/);
        const isStillOn = /Your|Shoot again/.test(await statusOf(breaker).innerText());
        const next = isStillOn ? breaker : other;
        await pressThrough(next, POOL_STEPS);
        await expectNews(isStillOn ? other : breaker, /Your turn|Shoot again|Seat \d to play/);

        // Leaving on purpose gives the match away at once, unlike a lost connection.
        await other.keyboard.press("q");
        await expect(statusOf(other)).toContainText("Leave the match?", TIMEOUT);
        await other.keyboard.press("Enter");
        await expectNews(breaker, "You win. The others left");
        expect(problems).toEqual([]);
    } finally {
        await stack.cleanup();
    }
});
