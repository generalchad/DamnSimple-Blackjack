import { Page, expect, test } from "@playwright/test";
import {
    clickGuiControl,
    GuiControlInfo,
    installGuiHooks,
    readGuiControl,
    waitForGuiControl,
    waitForGuiControlHidden,
} from "./helpers/BabylonGui";
import { activeCamera, countSceneParts, openFloor, WAITING_HAND_SHOE } from "./helpers/CasinoFloor";
import { LocalMultiplayerStack } from "./helpers/Harness";

const SLOW = { timeoutMs: 30_000 };
const DESKTOP = { width: 1440, height: 810 };
const PHONE = { width: 844, height: 390 };
const SCALES = ["Small", "Normal", "Large", "ExtraLarge"];
/** Whatever shares the screen with the floor map button, on the floor or at a table. */
const NEIGHBOURS = [
    "settingsButton",
    "stationCard",
    "dealerScorePill",
    "playerScorePill",
    "onlineStatusStrip",
    "onlineHand",
    "fundsPanel",
    "betPanel",
    "hitButton",
    "standButton",
    "leaveButton",
];

const floorMap = (page: Page) => page.getByRole("dialog", { name: "Floor Map" });
const announced = (page: Page) => page.locator("#gameStatus");

/** Moves the keyboard on to a button of the map, as someone without a mouse would, and presses it. */
async function pickByKeyboard(page: Page, name: string): Promise<void> {
    const wanted = floorMap(page).getByRole("button", { name, exact: false }).first();
    const isFocused = () => wanted.evaluate((button) => button === document.activeElement);
    for (let presses = 0; presses < 80 && !(await isFocused()); presses++) {
        await page.keyboard.press("Tab");
    }
    await expect(wanted).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(floorMap(page)).toHaveCount(0);
}

/** Presses `M`, and taps where the button stands between hands. Neither may open the map. */
async function expectMapWaits(page: Page, buttonCentre: { x: number; y: number }): Promise<void> {
    await waitForGuiControlHidden(page, "floorMapButton");
    await page.keyboard.press("m");
    await page.mouse.click(buttonCentre.x, buttonCentre.y);
    await page.waitForTimeout(300);
    await expect(floorMap(page)).toHaveCount(0);
}

function overlap(a: GuiControlInfo, b: GuiControlInfo): boolean {
    return (
        Math.abs(a.centre!.x - b.centre!.x) < (a.size!.width + b.size!.width) / 2 &&
        Math.abs(a.centre!.y - b.centre!.y) < (a.size!.height + b.size!.height) / 2
    );
}

/** Checks the button at each UI scale on a desktop and a phone. `beside` must be on screen, or it proves nothing. */
async function expectButtonClear(page: Page, beside: readonly string[]): Promise<void> {
    for (const viewport of [DESKTOP, PHONE]) {
        await page.setViewportSize(viewport);
        for (const scale of SCALES) {
            const where = `${scale} at ${viewport.width}x${viewport.height}`;
            await clickGuiControl(page, "settingsButton");
            await clickGuiControl(page, `uiScale${scale}Button`);
            await clickGuiControl(page, "backButton");
            await waitForGuiControlHidden(page, "backButton");
            const button = await waitForGuiControl(page, "floorMapButton");
            const shown = new Map<string, GuiControlInfo>();
            for (const name of NEIGHBOURS) {
                const info = await readGuiControl(page, name);
                if (info.visible && info.alpha > 0 && info.centre !== null) {
                    shown.set(name, info);
                }
            }
            expect([...shown.keys()], where).toEqual(expect.arrayContaining([...beside]));
            const covered = [...shown].filter(([, info]) => overlap(button, info)).map(([name]) => name);
            expect(covered, where).toEqual([]);
            expect(button.size!.height, where).toBeGreaterThanOrEqual(32);
        }
    }
    await page.setViewportSize(DESKTOP);
}

let stack: LocalMultiplayerStack;
let problems: string[];

test.beforeEach(async ({ page }) => {
    // Drawing in software is slow, and these visit several tables or screens each.
    test.setTimeout(180_000);
    problems = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await installGuiHooks(page.context());
});

test.afterEach(async () => {
    await stack.cleanup();
    expect(problems).toEqual([]);
});

test("a player goes to the Concierge, to a table and back by keyboard alone", async ({ page }) => {
    stack = await LocalMultiplayerStack.start({ startServer: false, multiplayerUrl: "" });
    await openFloor(page, stack.clientUrl);
    await expect(announced(page)).toHaveText("Entrance. Press M for the floor map.");
    const parts = await countSceneParts(page);

    await page.keyboard.press("m");
    await expect(floorMap(page).getByRole("button", { name: /^Join/ })).toHaveCount(0);
    await pickByKeyboard(page, "Concierge");
    await expect(announced(page)).toHaveText(/Concierge\. Opening soon\.$/);

    await page.keyboard.press("m");
    await expect(floorMap(page).locator("[aria-current]")).toContainText("Concierge");
    await expect(floorMap(page).locator("[aria-current]")).toBeFocused();
    await pickByKeyboard(page, "Blackjack, Table 2");
    await waitForGuiControl(page, "confirmBetButton", SLOW);
    expect(await activeCamera(page)).toBe("camera");

    // The key that opens the map closes it too, and so does Escape. The table is still there.
    for (const key of ["m", "Escape"]) {
        await page.keyboard.press("m");
        await expect(floorMap(page).locator("[aria-current]")).toContainText("Blackjack, Table 2");
        await page.keyboard.press(key);
        await expect(floorMap(page)).toHaveCount(0);
        await waitForGuiControl(page, "confirmBetButton");
    }

    await page.keyboard.press("m");
    await pickByKeyboard(page, "Concierge");
    await expect(announced(page)).toHaveText(/Concierge\. Opening soon\.$/);
    expect(await activeCamera(page)).toBe("floorCamera");
    expect(await countSceneParts(page)).toEqual(parts);
});

test("a link leads to its game once, and the map and links wait for a hand to end", async ({ page }) => {
    stack = await LocalMultiplayerStack.start({ startServer: false, multiplayerUrl: "" });
    await openFloor(page, stack.clientUrl, "whist");
    await expect(announced(page)).toHaveText("Entrance. Press M for the floor map.");
    await openFloor(page, stack.clientUrl, "baccarat");
    await expect(announced(page)).toHaveText(/Baccarat\. Opening soon\.$/);
    expect(await activeCamera(page)).toBe("floorCamera");
    expect(new URL(page.url()).search).toBe("?floor=1");

    await openFloor(page, stack.clientUrl, "blackjack");
    await waitForGuiControl(page, "confirmBetButton", SLOW);
    expect(await activeCamera(page)).toBe("camera");
    const button = await waitForGuiControl(page, "floorMapButton");

    // A pair of twos never ends the hand on the deal, so it waits for the player.
    const debug = await page.waitForFunction(() => "debug" in window && window.debug);
    await debug.evaluate((manager) => (manager as { setDeckToTwos(): void }).setDeckToTwos());
    await clickGuiControl(page, "confirmBetButton");
    await waitForGuiControl(page, "hitButton", SLOW);
    await expectMapWaits(page, button.centre!);

    await openFloor(page, stack.clientUrl, "baccarat");
    await waitForGuiControl(page, "standButton", SLOW);
    expect(await activeCamera(page)).toBe("camera");

    await clickGuiControl(page, "standButton");
    await waitForGuiControl(page, "floorMapButton", SLOW);
    await openFloor(page, stack.clientUrl, "baccarat");
    await expect(announced(page)).toHaveText(/Baccarat\. Opening soon\.$/);
    expect(await activeCamera(page)).toBe("floorCamera");
});

test("the map takes a player to an open table, closes when a hand starts, and gives up the seat", async ({ page }) => {
    stack = await LocalMultiplayerStack.start({ shoeCards: WAITING_HAND_SHOE });
    await openFloor(page, stack.clientUrl);
    const parts = await countSceneParts(page);
    await clickGuiControl(page, "floorMapButton");
    await floorMap(page).getByRole("button", { name: "Join an open table at Blackjack, Table 2" }).click();
    await waitForGuiControl(page, "confirmBetButton", SLOW);
    const button = await waitForGuiControl(page, "floorMapButton");

    await clickGuiControl(page, "floorMapButton");
    await expect(floorMap(page)).toBeVisible();
    // The open map takes every real tap, so the bet is placed from inside the page.
    await page.evaluate(() => {
        type Panel = {
            getControlByName?(name: string): { onPointerUpObservable: { notifyObservers(e: object): void } };
        };
        const hud = window.engine!.scenes[0].textures.find((texture) => "rootContainer" in (texture as object));
        (hud as Panel).getControlByName!("confirmBetButton").onPointerUpObservable.notifyObservers({});
    });
    await expect(floorMap(page)).toHaveCount(0, { timeout: 30_000 });
    await waitForGuiControl(page, "standButton", SLOW);
    await expectMapWaits(page, button.centre!);

    // The link waits: the seat and its bet come first.
    await openFloor(page, stack.clientUrl, "baccarat");
    await clickGuiControl(page, "standButton", SLOW);

    // The player's own hand and its result stand where the button does, so only the key opens the map.
    await expect
        .poll(
            async () => {
                await page.keyboard.press("m");
                return floorMap(page).count();
            },
            { timeout: 30_000, intervals: [250] },
        )
        .toBe(1);
    expect((await readGuiControl(page, "onlineHand")).visible).toBe(true);
    expect((await readGuiControl(page, "floorMapButton")).visible).toBe(false);
    await page.keyboard.press("m");
    await waitForGuiControl(page, "floorMapButton", SLOW);
    expect((await readGuiControl(page, "onlineHand")).visible).toBe(false);

    await page.keyboard.press("m");
    await pickByKeyboard(page, "Concierge");
    await expect(announced(page)).toHaveText(/Concierge\. Opening soon\.$/);
    expect(await countSceneParts(page)).toEqual(parts);
    expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
});

test("the map button covers nothing on the floor or at a solo table", async ({ page }) => {
    stack = await LocalMultiplayerStack.start({ startServer: false, multiplayerUrl: "" });
    await openFloor(page, stack.clientUrl);
    await page.keyboard.press("m");
    await pickByKeyboard(page, "Concierge");
    await expectButtonClear(page, ["settingsButton", "stationCard"]);

    await page.keyboard.press("m");
    await pickByKeyboard(page, "Blackjack, Table 1");
    await waitForGuiControl(page, "confirmBetButton", SLOW);
    await expectButtonClear(page, ["settingsButton", "fundsPanel", "betPanel"]);

    const debug = await page.waitForFunction(() => "debug" in window && window.debug);
    await debug.evaluate((manager) => (manager as { setDeckToTwos(): void }).setDeckToTwos());
    await clickGuiControl(page, "confirmBetButton");
    await clickGuiControl(page, "standButton", SLOW);
    await waitForGuiControl(page, "floorMapButton", SLOW);
    await expectButtonClear(page, ["settingsButton", "fundsPanel", "dealerScorePill"]);
});

test("the map button covers nothing at an open table", async ({ page }) => {
    stack = await LocalMultiplayerStack.start({ shoeCards: WAITING_HAND_SHOE });
    await openFloor(page, stack.clientUrl);
    await page.keyboard.press("m");
    await floorMap(page).getByRole("button", { name: "Join an open table at Blackjack, Table 1" }).click();
    await waitForGuiControl(page, "confirmBetButton", SLOW);
    await expectButtonClear(page, ["settingsButton", "onlineStatusStrip"]);
});
