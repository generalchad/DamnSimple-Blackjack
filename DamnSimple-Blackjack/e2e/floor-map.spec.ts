import { createRequire } from "node:module";
import { Page, expect, test } from "@playwright/test";
import { PLAY_MONEY_NOTICE } from "../src/Constants";
import {
    clickGuiControl,
    GuiControlInfo,
    installGuiHooks,
    readGuiControl,
    waitForGuiControl,
    waitForGuiControlHidden,
} from "./helpers/BabylonGui";
import {
    activeCamera,
    countSceneParts,
    DESKTOP,
    ENTRANCE_NEWS,
    floorMap,
    openFloor,
    overlap,
    PHONE,
    pickByKeyboard,
    setUiScale,
    UI_SCALES,
    WAITING_HAND_SHOE,
} from "./helpers/CasinoFloor";
import { LocalMultiplayerStack } from "./helpers/Harness";

const SLOW = { timeoutMs: 30_000 };
/** The buttons at the top of the screen, which grow on a phone to stay easy to tap. */
const TOP_BUTTONS = ["floorMapButton", "settingsButton"];
/** Whatever shares the screen with them, on the floor or at a table. */
const NEIGHBOURS = [
    ...TOP_BUTTONS,
    "playMoneyNotice",
    "stationSign",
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

const announced = (page: Page) => page.locator("#gameStatus");

/** Presses `M`, and taps where the button stands between hands. Neither may open the map. */
async function expectMapWaits(page: Page, buttonCentre: { x: number; y: number }): Promise<void> {
    await waitForGuiControlHidden(page, "floorMapButton");
    await page.keyboard.press("m");
    await page.mouse.click(buttonCentre.x, buttonCentre.y);
    await page.waitForTimeout(300);
    await expect(floorMap(page)).toHaveCount(0);
}

/** Checks the top buttons at each UI scale on a desktop and a phone. `beside` must be on screen, or it proves nothing. */
async function expectButtonsClear(page: Page, beside: readonly string[]): Promise<void> {
    for (const viewport of [DESKTOP, PHONE]) {
        await page.setViewportSize(viewport);
        for (const scale of UI_SCALES) {
            const where = `${scale} at ${viewport.width}x${viewport.height}`;
            await setUiScale(page, scale);
            await waitForGuiControl(page, "floorMapButton");
            const shown = new Map<string, GuiControlInfo>();
            for (const name of NEIGHBOURS) {
                const info = await readGuiControl(page, name);
                if (info.visible && info.alpha > 0 && info.centre !== null) {
                    shown.set(name, info);
                }
            }
            expect([...shown.keys()], where).toEqual(expect.arrayContaining([...beside]));
            for (const name of TOP_BUTTONS) {
                const button = shown.get(name)!;
                const covered = [...shown].filter(([other, info]) => other !== name && overlap(button, info));
                expect(
                    covered.map(([other]) => other),
                    `${name}, ${where}`,
                ).toEqual([]);
                expect(button.size!.height, `${name}, ${where}`).toBeGreaterThanOrEqual(32);
            }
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
    await expect(announced(page)).toHaveText(ENTRANCE_NEWS);
    const parts = await countSceneParts(page);
    await page.keyboard.press("e");
    const panel = page.getByRole("dialog", { name: "Elevator" });
    await expect(panel.getByRole("button", { name: /Main Casino.*You are here/ })).toBeDisabled();
    const closed = panel.getByRole("button", { name: /Coming Soon/ });
    await expect(panel.getByRole("button", { name: /Casual Games/ })).toBeEnabled();
    await expect(closed.first()).toBeDisabled();
    await page.keyboard.press("e");
    await expect(panel).toHaveCount(0);

    await page.keyboard.press("m");
    await expect(floorMap(page).getByRole("button", { name: /^Join/ })).toHaveCount(0);
    await pickByKeyboard(page, "Concierge");
    await expect(announced(page)).toHaveText(/Concierge\. Stop at the Cashier/);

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
    await expect(announced(page)).toHaveText(/Concierge\. Stop at the Cashier/);
    expect(await activeCamera(page)).toBe("floorCamera");
    expect(await countSceneParts(page)).toEqual(parts);
});

test("the Cashier refills only a low solo wallet, lists rules and stays offline", async ({ page }) => {
    stack = await LocalMultiplayerStack.start({ startServer: false, multiplayerUrl: "" });
    const calls: string[] = [];
    page.on("request", (req) => {
        if (req.url().includes("/api/")) calls.push(req.url());
    });
    await openFloor(page, stack.clientUrl, "concierge");
    await waitForGuiControl(page, "floorSitDownButton");
    const key = "damnSimpleBlackjack_funds";
    const desk = page.getByRole("dialog", { name: "Cashier & Concierge" });
    const refill = desk.getByRole("button", { name: "Get Solo Chips" });
    for (const funds of ["999.99", "0", "1500"]) {
        await page.evaluate(([key, value]) => localStorage.setItem(key, value), [key, funds]);
        await page.keyboard.press("Enter");
        await expect(desk).toBeVisible();
        if (funds !== "1500") {
            await refill.click();
            await expect(desk.getByRole("status")).toContainText("Refilled");
        }
        await expect(refill).toBeDisabled();
        expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBe(funds === "1500" ? "1500" : "1000");
        await desk.getByText("Baccarat", { exact: true }).click();
        await expect(desk.getByRole("listitem").filter({ hasText: "Player, Banker or Tie" })).toBeVisible();
        await expect(desk.getByText("Get Online Chips")).toHaveCount(0);
        await page.keyboard.press("Escape");
        await expect(desk).toHaveCount(0);
    }
    expect(calls).toEqual([]);
});

test("the Chip Runner credits the seat once and the Cashier honours the same two-minute limit", async ({ page }) => {
    stack = await LocalMultiplayerStack.start();
    await openFloor(page, stack.clientUrl);
    // Use the browser cookie and only this test's temporary database. No server test endpoint.
    const guestId = await page.evaluate(async () => {
        const response = await fetch("/api/session", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{}",
        });
        return (await response.json()).guestId as string;
    });
    // The browser project's Node types predate node:sqlite. The server requires Node 22.15+.
    const { DatabaseSync } = createRequire(__filename)("node:sqlite");
    const db = new DatabaseSync(stack.dbPath);
    // The server writes to it at the same moments. Without this, a write that meets one of its own fails at once.
    db.exec("PRAGMA busy_timeout = 5000");
    try {
        const balance = db.prepare("UPDATE guests SET balance_cents = ? WHERE guest_id = ?");
        expect(balance.run(9999, guestId).changes).toBe(1);
        await page.keyboard.press("m");
        await floorMap(page).getByRole("button", { name: "Join an open table at Blackjack, Table 1" }).click();
        await waitForGuiControl(page, "chipRunnerButton", SLOW);
        const grant = page.waitForResponse("**/api/concierge/grant");
        await clickGuiControl(page, "chipRunnerButton");
        expect((await grant).status()).toBe(200);
        await waitForGuiControlHidden(page, "chipRunnerButton");
        await waitForGuiControl(page, "confirmBetButton", SLOW);
        expect(db.prepare("SELECT balance_cents FROM guests WHERE guest_id = ?").get(guestId)).toEqual({
            balance_cents: 100000,
        });
        await page.keyboard.press("m");
        await pickByKeyboard(page, "Concierge");
        const desk = page.getByRole("dialog", { name: "Cashier & Concierge" });
        await expect(desk.getByRole("timer")).toContainText("Seat reserved");
        balance.run(0, guestId);
        const retry = page.waitForResponse("**/api/concierge/grant");
        await desk.getByRole("button", { name: "Get Online Chips" }).click();
        const denied = await retry;
        expect(denied.status()).toBe(429);
        await expect(desk).toContainText("Try again at");
        const entries = db
            .prepare(
                "SELECT delta_cents, created_at FROM ledger_entries WHERE guest_id = ? AND kind = 'concierge_grant'",
            )
            .all(guestId);
        expect(entries).toHaveLength(1);
        expect(entries[0].delta_cents).toBe(90001);
        expect((await denied.json()).cooldownEndsAtMs).toBe(entries[0].created_at + 120000);
    } finally {
        db.close();
    }
});

test("the Cashier issues and redeems an online recovery ticket without sitting down", async ({ page }) => {
    stack = await LocalMultiplayerStack.start();
    await openFloor(page, stack.clientUrl, "concierge");
    await waitForGuiControl(page, "floorSitDownButton");
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Get Recovery Code" }).click();
    const ticket = page.locator('[aria-label="Recovery code"]');
    const original = await ticket.textContent();
    expect(Boolean(original)).toBe(true);
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Redeem Recovery Code" }).click();
    await page.locator('input[aria-label="Recovery code"]').fill(original!);
    await page.getByRole("button", { name: "Redeem", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "New Recovery Code" })).toBeVisible();
    expect((await ticket.textContent()) === original).toBe(false);
    expect((await stack.healthz()).activeTables).toBe(0);
});

test("a link leads to its game once, and the map and links wait for a hand to end", async ({ page }) => {
    stack = await LocalMultiplayerStack.start({ startServer: false, multiplayerUrl: "" });
    await openFloor(page, stack.clientUrl, "whist");
    await expect(announced(page)).toHaveText(ENTRANCE_NEWS);
    await openFloor(page, stack.clientUrl, "sic-bo");
    await expect(announced(page)).toHaveText(/Sic Bo\. Coming Soon\./);
    expect(await activeCamera(page)).toBe("floorCamera");
    expect(new URL(page.url()).search).toBe("");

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

    await openFloor(page, stack.clientUrl, "sic-bo");
    await waitForGuiControl(page, "standButton", SLOW);
    expect(await activeCamera(page)).toBe("camera");

    await clickGuiControl(page, "standButton");
    await waitForGuiControl(page, "floorMapButton", SLOW);
    await openFloor(page, stack.clientUrl, "sic-bo");
    await expect(announced(page)).toHaveText(/Sic Bo\. Coming Soon\./);
    expect(await activeCamera(page)).toBe("floorCamera");
});

test("the map waits for settlement, then holds the seat at the Cashier", async ({ page }) => {
    stack = await LocalMultiplayerStack.start({ shoeCards: WAITING_HAND_SHOE });
    await openFloor(page, stack.clientUrl);
    const parts = await countSceneParts(page);
    await clickGuiControl(page, "floorMapButton");
    await expect(
        floorMap(page).getByRole("button", { name: /^Join an open table at (?!Blackjack|Craps|Pool|Darts|Crokinole)/ }),
    ).toHaveCount(0);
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
    await openFloor(page, stack.clientUrl, "sic-bo");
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
    const desk = page.getByRole("dialog", { name: "Cashier & Concierge" });
    await expect(desk.getByRole("timer")).toContainText("Seat reserved");
    expect(await countSceneParts(page)).toEqual(parts);
    await desk.getByRole("button", { name: "Return to Table" }).click();
    await waitForGuiControl(page, "confirmBetButton", SLOW);
    expect(await activeCamera(page)).toBe("camera");
});

test("the top buttons cover nothing on the floor or at a solo table", async ({ page }) => {
    stack = await LocalMultiplayerStack.start({ startServer: false, multiplayerUrl: "" });
    await openFloor(page, stack.clientUrl);
    const notice = PLAY_MONEY_NOTICE.join(" ");
    await expect(page.locator("#loadingNotice")).toHaveText(notice);
    expect((await readGuiControl(page, "playMoneyText")).text).toBe(notice);
    await expectButtonsClear(page, [...TOP_BUTTONS, "playMoneyNotice"]);
    await page.keyboard.press("m");
    await pickByKeyboard(page, "Concierge");
    await waitForGuiControlHidden(page, "playMoneyNotice");
    await expectButtonsClear(page, [...TOP_BUTTONS, "stationSign"]);

    await page.keyboard.press("m");
    await pickByKeyboard(page, "Blackjack, Table 1");
    await waitForGuiControl(page, "confirmBetButton", SLOW);
    await expectButtonsClear(page, [...TOP_BUTTONS, "fundsPanel", "betPanel"]);

    const debug = await page.waitForFunction(() => "debug" in window && window.debug);
    await debug.evaluate((manager) => (manager as { setDeckToTwos(): void }).setDeckToTwos());
    await clickGuiControl(page, "confirmBetButton");
    await clickGuiControl(page, "standButton", SLOW);
    await waitForGuiControl(page, "floorMapButton", SLOW);
    await expectButtonsClear(page, [...TOP_BUTTONS, "fundsPanel", "dealerScorePill"]);
});

test("the top buttons cover nothing at an open table", async ({ page }) => {
    stack = await LocalMultiplayerStack.start({ shoeCards: WAITING_HAND_SHOE });
    await openFloor(page, stack.clientUrl);
    await page.keyboard.press("m");
    await floorMap(page).getByRole("button", { name: "Join an open table at Blackjack, Table 1" }).click();
    await waitForGuiControl(page, "confirmBetButton", SLOW);
    await expectButtonsClear(page, [...TOP_BUTTONS, "onlineStatusStrip"]);
});
