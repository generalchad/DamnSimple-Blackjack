import { expect, Page, test } from "@playwright/test";
import type { DieFace } from "../src/core/dice/Dice";
import type { CrapsSpot } from "../src/games/craps/BetSlip";
import { CRAPS_ZONES, LANE } from "../src/scenes/craps/CrapsLayout";
import { DICE_HOME } from "../src/scenes/craps/DiceToss";
import { clickGuiControl, installGuiHooks, readGuiControl, waitForGuiControl } from "./helpers/BabylonGui";
import { activeCamera, countSceneParts, DESKTOP, openFloor, PHONE } from "./helpers/CasinoFloor";
import { expectFeltFits, findOnFelt, savedCents } from "./helpers/Felt";
import { LocalMultiplayerStack } from "./helpers/Harness";
import { fixDraws, installRandomDraws } from "./helpers/RandomDraws";

type Roll = readonly [DieFace, DieFace];
interface Spot {
    readonly x: number;
    readonly y: number;
}

let stack: LocalMultiplayerStack;

test.beforeEach(async ({ context }) => {
    await installGuiHooks(context);
    stack = await LocalMultiplayerStack.start({ startServer: false, multiplayerUrl: "" });
});

test.afterEach(() => stack.cleanup());

const statusOf = (page: Page) => page.locator("#gameStatus");
const textOf = async (page: Page, name: string) => (await readGuiControl(page, name)).text;

async function sitDown(page: Page): Promise<void> {
    await installRandomDraws(page);
    await openFloor(page, stack.clientUrl, "craps");
    await waitForGuiControl(page, "leaveButton");
    expect(await activeCamera(page)).toBe("crapsCamera");
}

const findSpot = (page: Page, id: CrapsSpot) =>
    findOnFelt(
        page,
        "crapsFelt",
        CRAPS_ZONES.find((zone) => zone.id === id)!,
    );
const findDice = (page: Page) => findOnFelt(page, "crapsFelt", { ...DICE_HOME, width: 1, depth: 0.5 });

/** What a hand throws. Only the dice are drawn, because the hand decides how they fly. */
const fixToss = (page: Page, dice: Roll) =>
    fixDraws(
        page,
        dice.map((face) => face - 1),
    );
/** What Roll throws. It first draws a direction and a strength. */
const fixRoll = (page: Page, dice: Roll) => fixDraws(page, [2, 1, ...dice.map((face) => face - 1)]);

/** Moves on a line, as one quick flick. Waiting for each move would make it slow. */
const line = (from: Spot, to: Spot, steps = 5): Spot[] =>
    Array.from({ length: steps }, (_, step) => ({
        x: from.x + ((to.x - from.x) * (step + 1)) / steps,
        y: from.y + ((to.y - from.y) * (step + 1)) / steps,
    }));

test("a player rolls by key and by button, and a reload keeps the point and never repeats a roll", async ({ page }) => {
    test.setTimeout(150_000);
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const status = statusOf(page);
    await sitDown(page);
    await expect(status).toHaveText(/^Craps\. First roll\. Funds \$1000\. Choose a chip/);

    // A bet is paid for and saved as soon as it lies on the felt.
    await page.keyboard.press("Space");
    await expect(status).toHaveText("Pass Line. Bet $5. Total $5. Funds $995.");
    expect(await savedCents(page)).toBe(99_500);
    await fixRoll(page, [2, 4]);
    await page.keyboard.press("Enter");
    await expect(status).toHaveText(
        "You rolled 6. The point is 6. Funds $995. Tap the Pass Line to add Odds, or toss the dice.",
        { timeout: 60_000 },
    );

    await page.reload();
    await waitForGuiControl(page, "leaveButton");
    await expect(status).toHaveText(/^Craps\. You rolled 6\. The point is 6\. Your bets are \$5\. Funds \$995\./);
    await page.keyboard.press("Space");
    await expect(status).toHaveText("Pass Line. Bet $5, Odds $5. Total $10. Funds $990.");

    // The win is in the save before the dice fly, and on the screen once they can be read.
    await fixRoll(page, [3, 3]);
    await clickGuiControl(page, "playButton");
    expect(await textOf(page, "playButton")).toBe("Hurry");
    expect(await textOf(page, "fundsText")).toBe("$990");
    expect(await savedCents(page)).toBe(101_100);
    await page.reload();
    await waitForGuiControl(page, "leaveButton");
    await expect(status).toHaveText(
        /^Craps\. You rolled 6\. You made the point\. You win \$11! First roll\. Funds \$1011\./,
    );
    expect(await savedCents(page)).toBe(101_100);

    // A second press shows how the dice land, and does not roll again.
    await page.keyboard.press("Space");
    await expect(status).toHaveText("Pass Line. Bet $5. Total $5. Funds $1006.");
    await fixRoll(page, [1, 1]);
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await expect(status).toHaveText("You rolled 2. You lose $5. Funds $1006. Bet the Pass Line to start.");
    expect(await savedCents(page)).toBe(100_600);
    expect(problems).toEqual([]);
});

test("a player shakes and flicks the dice with a mouse, and only a flick throws them", async ({ page }) => {
    test.setTimeout(150_000);
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const status = statusOf(page);
    await sitDown(page);
    const dice = await findDice(page);

    const grab = async () => {
        await page.mouse.move(dice.x, dice.y);
        await page.mouse.down();
    };
    const shake = async () => {
        for (const step of [40, -40, 30, -30]) {
            await page.mouse.move(dice.x + step, dice.y + step / 4, { steps: 3 });
        }
    };

    await page.mouse.click(dice.x, dice.y);
    await expect(status).toHaveText("Make a bet first.");
    const field = await findSpot(page, "field");
    await page.mouse.click(field.x, field.y);
    await expect(status).toHaveText("Field. Bet $5. Total $5. Funds $995.");

    // Letting go without a flick puts the dice back, and so does anything that comes between.
    await grab();
    await shake();
    await page.waitForTimeout(300);
    await page.mouse.up();
    await grab();
    await shake();
    await page.keyboard.press("r");
    await expect(page.getByRole("dialog", { name: "Craps Rules" })).toBeVisible();
    await page.mouse.up();
    await page.keyboard.press("r");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await savedCents(page)).toBe(99_500);
    expect(await textOf(page, "playButton")).toBe("Roll");

    await fixToss(page, [1, 2]);
    await grab();
    await shake();
    const cdp = await page.context().newCDPSession(page);
    const mouse = (type: "mouseMoved" | "mouseReleased", { x, y }: Spot, buttons: number) =>
        cdp.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons, clickCount: 1 });
    const release = { x: dice.x + 20, y: dice.y - 260 };
    await Promise.all([
        ...line(dice, release).map((spot) => mouse("mouseMoved", spot, 1)),
        mouse("mouseReleased", release, 0),
    ]);
    await expect(status).toHaveText("You rolled 3. You win $5! Funds $1005. Bet the Pass Line to start.", {
        timeout: 60_000,
    });
    expect(await savedCents(page)).toBe(100_500);
    expect(problems).toEqual([]);
});

test("a finger throws the dice on a phone, and a second finger puts them back", async ({ browser }) => {
    const context = await browser.newContext({ viewport: PHONE, hasTouch: true, isMobile: true });
    await installGuiHooks(context);
    const page = await context.newPage();
    try {
        await page.emulateMedia({ reducedMotion: "reduce" });
        const status = statusOf(page);
        await sitDown(page);
        const pass = await findSpot(page, "pass");
        await page.touchscreen.tap(pass.x, pass.y);
        await expect(status).toHaveText("Pass Line. Bet $5. Total $5. Funds $995.");

        const cdp = await context.newCDPSession(page);
        const touch = (type: "touchStart" | "touchMove" | "touchEnd", fingers: readonly Spot[]) =>
            cdp.send("Input.dispatchTouchEvent", {
                type,
                touchPoints: fingers.map(({ x, y }, id) => ({ x, y, id })),
            });
        const dice = await findDice(page);
        const flick = line(dice, { x: dice.x, y: dice.y - 130 });

        await touch("touchStart", [dice]);
        await touch("touchStart", [dice, { x: dice.x - 40, y: dice.y - 40 }]);
        await Promise.all(flick.map((spot) => touch("touchMove", [spot, { x: spot.x - 40, y: spot.y - 40 }])));
        await touch("touchEnd", []);
        expect(await savedCents(page)).toBe(99_500);
        expect(await textOf(page, "betText")).toBe("Bet $5");

        // Without motion the dice are simply there.
        await fixToss(page, [5, 6]);
        await touch("touchStart", [dice]);
        await Promise.all([...flick.map((spot) => touch("touchMove", [spot])), touch("touchEnd", [])]);
        await expect(status).toHaveText("You rolled 11. You win $5! Funds $1005. Bet the Pass Line to start.");
        expect(await savedCents(page)).toBe(100_500);
    } finally {
        await context.close();
    }
});

test("a player picks the rules of their region, which wait for bets and last after a reload", async ({ page }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    const status = statusOf(page);
    await sitDown(page);
    await clickGuiControl(page, "leaveButton");
    await waitForGuiControl(page, "floorSitDownButton");
    const parts = await countSceneParts(page);
    await page.keyboard.press("Enter");
    await waitForGuiControl(page, "leaveButton");

    const dialog = page.getByRole("dialog", { name: "Craps Rules" });
    const version = dialog.getByRole("combobox", { name: "Version" });
    const field = dialog.getByRole("combobox", { name: "Field pays 3 to 1 on" });
    const reset = dialog.getByRole("button", { name: "Back to Standard Rules" });
    const chosen = (list: typeof version) => list.locator("option:checked");
    /** The game's keys wait until the dialog is gone. */
    const closeRules = async () => {
        await page.keyboard.press("Escape");
        await expect(dialog).toHaveCount(0);
    };

    // The choices come after the rules in words, so a button leads to them.
    await page.keyboard.press("r");
    await expect(dialog).toContainText("Rules in play: Las Vegas");
    await dialog.getByRole("button", { name: "Change the Rules" }).click();
    await expect(version).toBeInViewport();
    await expect(chosen(version)).toHaveText("Las Vegas");
    await expect(reset).toBeDisabled();
    await version.selectOption("Reno");
    await expect(chosen(field)).toHaveText("2");
    await expect(dialog).toContainText("It wins on a first roll of 3 or 12, comes back on 2");
    await version.selectOption("Britain");
    await field.selectOption("Neither, 2 and 12 pay 2 to 1");
    await expect(chosen(version)).toHaveText("Your own mix");
    await expect(dialog).toContainText("Rules in play: Your own mix");
    await closeRules();

    await page.reload();
    await waitForGuiControl(page, "leaveButton");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Space");
    await expect(status).toHaveText("Don't Pass. Bet $5. Total $5. Funds $995.");
    const fieldSpot = await findSpot(page, "field");
    await page.mouse.click(fieldSpot.x, fieldSpot.y);
    await expect(status).toHaveText("Field. Bet $5. Total $10. Funds $990.");

    // While a bet is undecided the rules can be read, but not changed.
    await page.keyboard.press("r");
    await expect(dialog).toContainText("You have bets on the table.");
    await expect(version).toBeDisabled();
    await expect(reset).toBeDisabled();
    await closeRules();

    // Under these rules a 2 returns Don't Pass, and pays the Field only 2 to 1.
    await fixRoll(page, [1, 1]);
    await page.keyboard.press("Enter");
    await expect(status).toHaveText("You rolled 2. You win $10! Funds $1010. Bet the Pass Line to start.");
    expect(await savedCents(page)).toBe(101_000);

    // The floor tells the rules of the table as it now is.
    await clickGuiControl(page, "leaveButton");
    await waitForGuiControl(page, "floorSitDownButton");
    expect(await countSceneParts(page)).toEqual(parts);
    await page.keyboard.press("r");
    await expect(dialog).toContainText("comes back on 2");
    await closeRules();
    await page.keyboard.press("Enter");
    await waitForGuiControl(page, "leaveButton");
    await page.keyboard.press("r");
    await reset.click();
    await expect(chosen(version)).toHaveText("Las Vegas");
});

test("the buttons and the betting spots fit every screen and are large enough to tap", async ({ page }) => {
    test.setTimeout(240_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize(DESKTOP);
    await sitDown(page);
    await expectFeltFits(page, "crapsFelt", CRAPS_ZONES);
    const lane = await findOnFelt(page, "crapsFelt", LANE);
    const funds = await readGuiControl(page, "fundsPanel");
    expect(lane.y - lane.height / 2).toBeGreaterThan(funds.centre!.y + funds.size!.height / 2);
});
