import { Browser, expect, Page, test } from "@playwright/test";
import {
    clickGuiControl,
    installGuiHooks,
    readGuiControl,
    waitForGameLoaded,
    waitForGuiControl,
} from "./helpers/BabylonGui";
import { DESKTOP, PHONE, standBefore } from "./helpers/CasinoFloor";
import { findDice, flickMouse, readDice } from "./helpers/CrapsTable";
import { LocalMultiplayerStack } from "./helpers/Harness";

const TIMEOUT = { timeout: 60_000 };

const statusOf = (page: Page) => page.locator("#gameStatus");
const textOf = async (page: Page, name: string) => (await readGuiControl(page, name)).text;
/** Waits until a button or a panel says something. The table may take its time to get there. */
const expectText = (page: Page, name: string, text: string) =>
    expect.poll(() => textOf(page, name).catch(() => null), TIMEOUT).toBe(text);

async function openCasino(
    browser: Browser,
    url: string,
    isPhone: boolean,
    problems: string[],
    reducedMotion: "reduce" | "no-preference" = "reduce",
): Promise<Page> {
    const context = await browser.newContext(
        isPhone ? { viewport: PHONE, hasTouch: true, isMobile: true } : { viewport: DESKTOP },
    );
    await installGuiHooks(context);
    const page = await context.newPage();
    page.on("pageerror", (error) => problems.push(error.message));
    await page.emulateMedia({ reducedMotion });
    await page.goto(url);
    await waitForGameLoaded(page);
    await standBefore(page, 0, "craps-1");
    return page;
}

/** Bets on the chosen spot. The table takes no bets between two rounds, nor right after a roll. */
async function bet(page: Page, news: string | RegExp): Promise<void> {
    await expect(async () => {
        await page.keyboard.press("Space");
        await expect(statusOf(page)).toHaveText(news, { timeout: 1_500 });
    }).toPass(TIMEOUT);
}

async function joinTable(page: Page): Promise<void> {
    await clickGuiControl(page, "floorJoinOnlineButton", { timeoutMs: 60_000 });
    await waitForGuiControl(page, "leaveButton", { timeoutMs: 60_000 });
}

test("two players share a Craps table: a toss, a reload with a point, and bets that play on", async ({ browser }) => {
    test.setTimeout(300_000);
    const problems: string[] = [];
    const stack = await LocalMultiplayerStack.start({ dice: [2, 4, 3, 3, 4, 4, 2, 6] });
    try {
        const [ann, bob] = await Promise.all([
            openCasino(browser, stack.clientUrl, false, problems),
            openCasino(browser, stack.clientUrl, true, problems),
        ]);
        await joinTable(ann);
        await expect(statusOf(ann)).toHaveText(/^Craps\. Nobody else is here\. First roll\. Funds \$1000\./, TIMEOUT);
        await joinTable(bob);
        await expect(statusOf(bob)).toHaveText(/^Craps\. 1 other player here\. First roll\. Funds \$1000\./, TIMEOUT);

        // Ann throws by hand once Bob is ready, or once the time to bet is over.
        await bet(ann, "Pass Line. Bet $5. Total $5. Funds $995.");
        await bob.keyboard.press("ArrowRight");
        await bet(bob, "Don't Pass. Bet $5. Total $5. Funds $995.");
        await bob.keyboard.press("Enter");
        await expectText(ann, "playButton", "Roll");
        const dice = await findDice(ann);
        await ann.mouse.move(dice.x, dice.y);
        await ann.mouse.down();
        await flickMouse(ann, dice);
        await expect(statusOf(ann)).toHaveText(
            "You rolled 6. The point is 6. Funds $995. Tap the Pass Line to add Odds, or press Ready.",
            TIMEOUT,
        );
        await expect(statusOf(bob)).toHaveText(
            "Seat 1 rolled 6. The point is 6. Funds $995. Tap Don't Pass to add Odds, or press Ready.",
            TIMEOUT,
        );

        // A reload keeps the seat, the bet and the point. If it takes too long, the dice are thrown for her.
        await ann.reload();
        await waitForGuiControl(ann, "leaveButton", { timeoutMs: 60_000 });
        await expect(statusOf(ann)).toHaveText(
            /^Craps\. 1 other player here\. (The roll was|Seat|You rolled)/,
            TIMEOUT,
        );
        await expectText(ann, "fundsText", "$1005");
        await expectText(bob, "fundsText", "$995");

        // Ann leaves with a point on the table. Bob throws the dice that decide her bet.
        await bet(ann, "Pass Line. Bet $5. Total $5. Funds $1000.");
        await bet(bob, "Don't Pass. Bet $5. Total $5. Funds $990.");
        await bob.keyboard.press("Enter");
        await expectText(ann, "playButton", "Roll");
        await ann.keyboard.press("Enter");
        await expect(statusOf(ann)).toHaveText(/^You rolled 8\. The point is 8\. Funds \$1000\./, TIMEOUT);
        await clickGuiControl(ann, "leaveButton");
        await clickGuiControl(ann, "yesButton");
        await waitForGuiControl(ann, "floorJoinOnlineButton", { timeoutMs: 60_000 });
        await expectText(bob, "fundsText", "$990");
        await joinTable(ann);
        await expectText(ann, "fundsText", "$1010");
        expect(problems).toEqual([]);
    } finally {
        await Promise.all(browser.contexts().map((context) => context.close()));
        await stack.cleanup();
    }
});

test("two players see the same hand take the dice, and the same throw", async ({ browser }) => {
    test.setTimeout(300_000);
    const problems: string[] = [];
    const stack = await LocalMultiplayerStack.start({ dice: [2, 4] });
    try {
        const ann = await openCasino(browser, stack.clientUrl, false, problems, "no-preference");
        await joinTable(ann);
        const bob = await openCasino(browser, stack.clientUrl, false, problems, "no-preference");
        await joinTable(bob);
        await expect(statusOf(bob)).toHaveText(/^Craps\. 1 other player here\./, TIMEOUT);
        await bet(ann, "Pass Line. Bet $5. Total $5. Funds $995.");
        await bet(bob, "Pass Line. Bet $5. Total $5. Funds $995.");
        await bob.keyboard.press("Enter");
        await expectText(ann, "playButton", "Roll");

        // The dice are up in Ann's hand for both of them, well above the felt.
        const lowest = async (page: Page) => Math.min(...(await readDice(page)).map(({ y }) => y));
        const dice = await findDice(ann);
        await ann.mouse.move(dice.x, dice.y);
        await ann.mouse.down();
        await expect.poll(() => lowest(ann), TIMEOUT).toBeGreaterThan(1);
        await expect.poll(() => lowest(bob), TIMEOUT).toBeGreaterThan(1);
        await flickMouse(ann, dice);

        // They come to rest at the far end, in the same places on both screens.
        const landed = async (page: Page) => {
            const spots = await readDice(page);
            return spots.every(({ x, y }) => x > 4 && y < 0.12)
                ? spots.map(({ x, z }) => [Math.round(x * 100), Math.round(z * 100)])
                : null;
        };
        const seen: Record<string, unknown> = {};
        await Promise.all(
            Object.entries({ ann, bob }).map(([name, page]) =>
                expect
                    .poll(async () => (seen[name] ??= await landed(page)), { ...TIMEOUT, intervals: [100] })
                    .not.toBeNull(),
            ),
        );
        expect(seen.bob).toEqual(seen.ann);
        expect(problems).toEqual([]);
    } finally {
        await Promise.all(browser.contexts().map((context) => context.close()));
        await stack.cleanup();
    }
});
