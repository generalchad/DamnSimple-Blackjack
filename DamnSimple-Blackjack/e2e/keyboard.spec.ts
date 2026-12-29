import { Page, expect, test } from "@playwright/test";
import {
    clickGuiControl,
    installGuiHooks,
    readGuiControl,
    waitForGuiControl,
    waitForGuiControlHidden,
} from "./helpers/BabylonGui";
import {
    BLACKJACK_NEWS,
    ENTRANCE_NEWS,
    floorMap,
    openFloor,
    pickByKeyboard,
    standBefore,
    WAITING_HAND_SHOE,
    waitForTableSign,
} from "./helpers/CasinoFloor";
import { LocalMultiplayerStack } from "./helpers/Harness";

let stack: LocalMultiplayerStack;

/** Opens the casino at the entrance. */
async function open(page: Page, online: boolean): Promise<void> {
    stack = await LocalMultiplayerStack.start(online ? { shoeCards: WAITING_HAND_SHOE } : { startServer: false });
    await installGuiHooks(page.context());
    await openFloor(page, stack.clientUrl);
}

async function openBeforeTable(page: Page, online: boolean): Promise<void> {
    await open(page, online);
    await standBefore(page);
    await waitForTableSign(page);
}

test.afterEach(() => stack.cleanup());

const announced = (page: Page) => page.locator("#gameStatus");

/** Declines insurance and stands until the round ends, whatever was dealt. */
async function standUntilRoundOver(page: Page): Promise<void> {
    const isOver = /You have .*Dealer has \d+\..*Funds \$/;
    await expect(async () => {
        // Declining does nothing after the round, but standing would then go on to the next bet.
        await page.keyboard.press("d");
        if (/^(Your Turn|Hand 1 is)/.test(await announced(page).innerText())) {
            await page.keyboard.press("s");
        }
        await expect(announced(page)).toHaveText(isOver, { timeout: 500 });
    }).toPass({ timeout: 60_000 });
}

test("a solo round plays from page load to Leave by keyboard alone", async ({ page }) => {
    await open(page, false);
    await expect(page.locator("#renderCanvas")).toBeFocused();
    await expect(announced(page)).toHaveText(ENTRANCE_NEWS);

    await page.keyboard.press("m");
    await expect(floorMap(page)).toBeVisible();
    await pickByKeyboard(page, "Blackjack, Table 1");
    await expect(announced(page)).toHaveText(/^Place your bet\. Bet \$\d+\. Funds \$1000\.$/, { timeout: 30_000 });
    await waitForGuiControl(page, "confirmBetButton");

    await page.keyboard.press("Backspace");
    await expect(announced(page)).toHaveText("Bet $0.");
    await page.keyboard.press("2");
    await expect(announced(page)).toHaveText("Bet $25.");
    await page.keyboard.press("1");
    await page.keyboard.press("Shift+Digit2");
    await expect(announced(page)).toHaveText("Bet $5.");
    await page.keyboard.press("1");
    await expect(announced(page)).toHaveText("Bet $10.");

    await page.keyboard.press("Enter");
    await waitForGuiControlHidden(page, "confirmBetButton");
    await standUntilRoundOver(page);

    await page.keyboard.press("s");
    await expect(announced(page)).toHaveText(/^Place your bet\./);
    await page.keyboard.press("q");
    await waitForTableSign(page);
    await expect(announced(page)).toHaveText(BLACKJACK_NEWS);
});

test("a click adds a chip, and a right-click or a long press takes one off", async ({ page }) => {
    await openBeforeTable(page, false);
    await page.keyboard.press("Enter");
    await expect(announced(page)).toHaveText(/^Place your bet\./);
    await waitForGuiControl(page, "confirmBetButton");
    await page.keyboard.press("Backspace");
    const { centre } = await waitForGuiControl(page, "chip25");
    await page.mouse.click(centre!.x, centre!.y);
    await expect(announced(page)).toHaveText("Bet $25.");
    await page.mouse.click(centre!.x, centre!.y);
    await expect(announced(page)).toHaveText("Bet $50.");
    await page.mouse.click(centre!.x, centre!.y, { button: "right" });
    await expect(announced(page)).toHaveText("Bet $25.");
    await page.mouse.down();
    await expect(announced(page)).toHaveText("Bet $0.");
    await page.mouse.up();
    // The release must not put the chip back.
    await page.waitForTimeout(300);
    expect((await readGuiControl(page, "currentBetText")).text).toBe("$0");
});

test("shortcuts leave browser chords, held keys, fields and dialogs alone", async ({ page }) => {
    await openBeforeTable(page, false);
    await page.keyboard.press("Control+Enter");
    await expect(announced(page)).toHaveText(BLACKJACK_NEWS);

    // The first press sits down. The repeats of a held key must not go on to place the bet.
    await page.keyboard.down("Enter");
    await expect(announced(page)).toHaveText(/^Place your bet\./);
    await waitForGuiControl(page, "confirmBetButton");
    for (let i = 0; i < 5; i++) {
        await page.keyboard.down("Enter");
    }
    await page.keyboard.up("Enter");
    await waitForGuiControl(page, "confirmBetButton");

    await page.keyboard.press("Backspace");
    await expect(announced(page)).toHaveText("Bet $0.");
    const debug = await page.waitForFunction(() => "debug" in window && window.debug);
    await debug.evaluate((manager) => (manager as { setFunds(): void }).setFunds());
    const prompt = page.getByRole("dialog", { name: "Set Value" });
    await prompt.getByRole("spinbutton").press("2");
    await prompt.getByRole("button", { name: "Cancel" }).focus();
    await page.keyboard.press("q");
    await page.keyboard.press("Escape");
    await expect(prompt).toHaveCount(0);
    expect((await readGuiControl(page, "currentBetText")).text).toBe("$0");
});

test("a confirmation takes Enter and Escape, then gives the keys back to the table", async ({ page }) => {
    await openBeforeTable(page, false);
    await clickGuiControl(page, "settingsButton");
    await clickGuiControl(page, "gameSettingsTab");
    await clickGuiControl(page, "resetFundsButton");
    await waitForGuiControl(page, "yesButton");
    await expect(announced(page)).toHaveText(/Press Enter to choose .*, or Escape to cancel\.$/);
    await page.keyboard.press("Escape");
    await waitForGuiControlHidden(page, "yesButton");

    await clickGuiControl(page, "resetFundsButton");
    await waitForGuiControl(page, "yesButton");
    await page.keyboard.press("Enter");
    await waitForGuiControlHidden(page, "yesButton");

    // Settings covers the table, so Enter must not sit the player down until Escape closes it.
    await page.keyboard.press("Enter");
    await waitForGuiControl(page, "backButton");
    await page.keyboard.press("Escape");
    await waitForGuiControlHidden(page, "backButton");
    await waitForTableSign(page);
    await page.keyboard.press("Enter");
    await expect(announced(page)).toHaveText(/^Place your bet\./);
});

test("a player who runs out of chips is sent to Reset Funds, and can then play a round", async ({ page }) => {
    await openBeforeTable(page, false);
    await page.keyboard.press("Enter");
    await expect(announced(page)).toHaveText(/^Place your bet\./);
    const debug = await page.waitForFunction(() => "debug" in window && window.debug);
    await debug.evaluate((manager) => (manager as { setFunds(amount: number): void }).setFunds(5.5));
    await expect(announced(page)).toHaveText("Out of chips. Use Reset Funds in Settings. Funds $5.50.");
    expect((await readGuiControl(page, "fundsText")).text).toBe("$5.50");
    expect((await readGuiControl(page, "betHint")).text).toBe("Out of chips. Use Reset Funds in Settings.");

    await clickGuiControl(page, "settingsButton");
    await clickGuiControl(page, "gameSettingsTab");
    await clickGuiControl(page, "resetFundsButton");
    await clickGuiControl(page, "yesButton");
    await clickGuiControl(page, "backButton");
    await waitForGuiControlHidden(page, "backButton");
    await expect(announced(page)).toHaveText(/^Place your bet\. .*Funds \$1000\.$/);
    expect((await readGuiControl(page, "betHint")).text).toMatch(/^Tap to add/);

    await page.keyboard.press("Backspace");
    await page.keyboard.press("2");
    await page.keyboard.press("Enter");
    await waitForGuiControlHidden(page, "confirmBetButton");
    await standUntilRoundOver(page);
});

test("an online hand plays and is left by keyboard, without reading out the countdown", async ({ page }) => {
    await openBeforeTable(page, true);
    await page.evaluate(() => {
        const region = document.getElementById("gameStatus")!;
        const spoken: string[] = [];
        Object.assign(window, { spoken });
        new MutationObserver(() => spoken.push(region.textContent ?? "")).observe(region, { childList: true });
    });
    await page.keyboard.press("j");
    await expect(announced(page)).toHaveText(/^Place your bet\. Bet \$\d+\. Funds \$1000\.$/, { timeout: 30_000 });

    // Several seconds of countdown go by.
    await page.waitForTimeout(4000);
    const spoken = await page.evaluate(() => (window as unknown as { spoken: string[] }).spoken);
    expect(spoken.filter((text) => text.startsWith("Place your bet"))).toHaveLength(1);
    expect(spoken.filter((text) => /\d+s\b/.test(text))).toEqual([]);

    await page.keyboard.press("Enter");
    await expect(announced(page)).toHaveText("Your Turn. You have 16. Dealer shows 5.", { timeout: 30_000 });

    await page.keyboard.press("q");
    await waitForGuiControl(page, "yesButton");
    await expect(announced(page)).toHaveText(/^Leave table\?/);
    await page.keyboard.press("s");
    await waitForGuiControl(page, "yesButton");
    await page.keyboard.press("Enter");
    await waitForTableSign(page);
    await expect(announced(page)).toHaveText(BLACKJACK_NEWS);
});
