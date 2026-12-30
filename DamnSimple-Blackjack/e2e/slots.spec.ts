import { expect, Page, test } from "@playwright/test";
import { CLASSIC_SLOT, SlotMachine, VIDEO_SLOT } from "../src/games/slots/rules/SlotMachines";
import { evaluateStops } from "../src/games/slots/rules/SlotSpin";
import { SCENE_UNITS_PER_METRE } from "../src/casino/floor/StationPlacement";
import type { Point } from "../src/scenes/figures/Space";
import { buttonTop, LEVER, leverTip, PUSH_BUTTON } from "../src/scenes/slots/CabinetLayout";
import { SLOT_CHIPS } from "../src/ui/BetChips";
import {
    clickGuiControl,
    installGuiHooks,
    readGuiControl,
    waitForGuiControl,
    waitForGuiControlHidden,
} from "./helpers/BabylonGui";
import {
    activeCamera,
    countSceneParts,
    DESKTOP,
    expectButtonsFit,
    openFloor,
    PHONE,
    setUiScale,
    UI_SCALES,
} from "./helpers/CasinoFloor";
import { LocalMultiplayerStack } from "./helpers/Harness";
import { onScreen } from "./helpers/Felt";
import { fixDraws, installRandomDraws } from "./helpers/RandomDraws";

const CONTROLS = ["clearStakeButton", "stakeReadout", "spinButton", "slotRulesButton", "leaveButton"];

/** Where some points of the machine are on the screen. They are in metres from the middle of its place on the floor. */
const onMachine = (page: Page, points: readonly Point[]) =>
    onScreen(
        page,
        "slotTouch",
        points.map(({ x, y, z }) => ({
            x: x * SCENE_UNITS_PER_METRE,
            y: y * SCENE_UNITS_PER_METRE,
            z: z * SCENE_UNITS_PER_METRE,
        })),
    );

const savedCents = (page: Page) =>
    page.evaluate(() => Math.round(Number(localStorage.getItem("damnSimpleBlackjack_funds") ?? "1000") * 100));

const spinLabel = async (page: Page) => (await readGuiControl(page, "spinButton")).text;

/** Opens the page beside a machine, and sits down at it. */
async function sitAt(page: Page, clientUrl: string, machine: SlotMachine): Promise<void> {
    await openFloor(page, clientUrl, machine.id);
    await waitForGuiControl(page, "spinButton");
    expect(await activeCamera(page)).toBe("slotCamera");
}

/** Two results to tell apart: one that pays part of a chip on the video machine, and one that pays nothing. */
const SPINS = [
    { machine: CLASSIC_SLOT, win: [31, 31, 31], loss: [0, 0, 1] },
    { machine: VIDEO_SLOT, win: [30, 31, 0, 31, 6], loss: [0, 9, 9, 9, 9] },
];

for (const { machine, win, loss } of SPINS) {
    test(`a player spins ${machine.name}, and a reload neither loses nor repeats a spin`, async ({ page, context }) => {
        const problems: string[] = [];
        page.on("pageerror", (error) => problems.push(error.message));
        await page.emulateMedia({ reducedMotion: "no-preference" });
        await installGuiHooks(context);
        await installRandomDraws(page);
        const stack = await LocalMultiplayerStack.start({ startServer: false, multiplayerUrl: "" });
        try {
            const status = page.locator("#gameStatus");
            await sitAt(page, stack.clientUrl, machine);
            await expect(status).toHaveText(`${machine.name}. Stake $1. Funds $1000. Press Space to spin.`);
            expect(await savedCents(page)).toBe(100_000);

            // The win is in the save as soon as the reels set off, and on the screen once they stop.
            const pays = evaluateStops(machine, 5, win).payoutCents;
            expect(pays).toBeGreaterThan(0);
            await page.keyboard.press("2");
            await expect(status).toHaveText("Stake $6.");
            await page.keyboard.press("-");
            await expect(status).toHaveText("Stake $5.");
            await fixDraws(page, win);
            await page.keyboard.press("Space");
            await expect.poll(() => spinLabel(page)).toBe("Stop");
            expect((await readGuiControl(page, "fundsText")).text).toBe("$995");
            const afterWin = 100_000 - 500 + pays;
            expect(await savedCents(page)).toBe(afterWin);

            // Reloading in the middle of the spin shows how it went, and does not play it again.
            await page.reload();
            await waitForGuiControl(page, "spinButton");
            expect(await savedCents(page)).toBe(afterWin);
            await expect(status).toHaveText(new RegExp(`^${machine.name}\\. Stake \\$5\\.`));
            const amount = (cents: number) => `$${cents % 100 === 0 ? cents / 100 : (cents / 100).toFixed(2)}`;
            expect((await readGuiControl(page, "winText")).text).toBe(amount(pays));
            expect((await readGuiControl(page, "fundsText")).text).toBe(amount(afterWin));

            // A losing spin takes the stake and nothing else.
            expect(evaluateStops(machine, 5, loss).payoutCents).toBe(0);
            await fixDraws(page, loss);
            await clickGuiControl(page, "spinButton");
            await expect(status).toHaveText(`No win. Spin again. Funds ${amount(afterWin - 500)}.`, {
                timeout: 30_000,
            });
            expect(await savedCents(page)).toBe(afterWin - 500);
            expect(await spinLabel(page)).toBe("Spin");

            // A second press only stops the reels. It must not pay for another spin.
            await fixDraws(page, loss);
            await page.keyboard.press("Space");
            await expect.poll(() => spinLabel(page)).toBe("Stop");
            await page.keyboard.press("Space");
            await expect(status).toHaveText(`No win. Spin again. Funds ${amount(afterWin - 1000)}.`, {
                timeout: 30_000,
            });
            expect(await savedCents(page)).toBe(afterWin - 1000);
            expect(problems).toEqual([]);
        } finally {
            await stack.cleanup();
        }
    });
}

test("a player bets with the machine's own buttons and pulls its handle", async ({ page, context }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await installGuiHooks(context);
    await installRandomDraws(page);
    const stack = await LocalMultiplayerStack.start({ startServer: false, multiplayerUrl: "" });
    try {
        const status = page.locator("#gameStatus");
        await sitAt(page, stack.clientUrl, CLASSIC_SLOT);
        const press = async (button: number, mouse: "left" | "right" = "left"): Promise<void> => {
            const [{ x, y }] = await onMachine(page, [buttonTop(button)]);
            await page.mouse.click(x, y, { button: mouse });
        };
        const chip = (value: number): number => SLOT_CHIPS.findIndex((denomination) => denomination.value === value);
        await press(chip(10));
        await expect(status).toHaveText("Stake $11.");
        await press(chip(1), "right");
        await expect(status).toHaveText("Stake $10.");
        await press(chip(25));
        await expect(status).toHaveText("Stake $35.");
        await press(SLOT_CHIPS.length);
        await expect(status).toHaveText("Stake $0.");
        expect((await readGuiControl(page, "spinButton")).enabled).toBe(false);
        await press(chip(5));
        await expect(status).toHaveText("Stake $5.");

        // Half a pull does nothing. All the way down lets the wheels go, once.
        await fixDraws(page, [0, 0, 1]);
        const [knob] = await onMachine(page, [leverTip(0)]);
        const whole = 0.3 * Math.min(DESKTOP.width, DESKTOP.height);
        const pull = async (share: number): Promise<void> => {
            await page.mouse.move(knob.x, knob.y);
            await page.mouse.down();
            await page.mouse.move(knob.x, knob.y + whole * share, { steps: 6 });
            await page.waitForTimeout(400);
            await page.mouse.up();
        };
        await pull(0.5);
        await page.waitForTimeout(1500);
        expect(await savedCents(page)).toBe(100_000);
        await pull(1.1);
        await expect.poll(() => savedCents(page)).toBe(99_500);
        await expect(status).toHaveText("No win. Spin again. Funds $995.", { timeout: 30_000 });
        expect(await savedCents(page)).toBe(99_500);
    } finally {
        await stack.cleanup();
    }
});

test("a player goes from slots to Blackjack and back with one purse, and leaves nothing behind", async ({
    page,
    context,
}) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await installGuiHooks(context);
    await installRandomDraws(page);
    const stack = await LocalMultiplayerStack.start({ startServer: false, multiplayerUrl: "" });
    try {
        const status = page.locator("#gameStatus");
        await sitAt(page, stack.clientUrl, CLASSIC_SLOT);
        await page.keyboard.press("q");
        await waitForGuiControl(page, "floorSitDownButton");
        await clickGuiControl(page, "settingsButton");
        await clickGuiControl(page, "gameSettingsTab");
        await clickGuiControl(page, "currency€Button");
        await clickGuiControl(page, "backButton");
        await waitForGuiControlHidden(page, "backButton");
        const parts = await countSceneParts(page);

        await page.keyboard.press("Enter");
        await waitForGuiControl(page, "spinButton");
        await expect(status).toHaveText("Lucky Atom. Stake €1. Funds €1000. Press Space to spin.");
        // The rules open over the machine and take its keys.
        await page.keyboard.press("r");
        await expect(page.getByRole("dialog", { name: "Lucky Atom Rules" })).toBeVisible();
        await page.keyboard.press("r");
        await expect(page.getByRole("dialog")).toHaveCount(0);

        // Without motion the reels are simply there.
        await fixDraws(page, [0, 0, 1]);
        await page.keyboard.press("Enter");
        await expect(status).toHaveText("No win. Spin again. Funds €999.");

        await clickGuiControl(page, "leaveButton");
        await waitForGuiControl(page, "floorSitDownButton");
        expect(await countSceneParts(page)).toEqual(parts);

        await page.keyboard.press("m");
        const map = page.getByRole("dialog", { name: "Floor Map" });
        await expect(map.getByRole("button", { name: /^Starlight, Machine 1 ?Sit down/ })).toBeVisible();
        await map.getByRole("button", { name: /^Blackjack, Table 1/ }).click();
        await waitForGuiControlHidden(page, "spinButton");
        await waitForGuiControl(page, "fundsText", { enabled: false });
        expect((await readGuiControl(page, "fundsText")).text).toBe("€999");
    } finally {
        await stack.cleanup();
    }
});

test("the buttons under a machine stay on the screen, apart, and large enough to tap", async ({ page, context }) => {
    test.setTimeout(240_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await installGuiHooks(context);
    const stack = await LocalMultiplayerStack.start({ startServer: false, multiplayerUrl: "" });
    try {
        await page.setViewportSize(DESKTOP);
        await sitAt(page, stack.clientUrl, VIDEO_SLOT);
        for (const viewport of [DESKTOP, PHONE]) {
            await page.setViewportSize(viewport);
            for (const scale of UI_SCALES) {
                await setUiScale(page, scale);
                await expectButtonsFit(page, CONTROLS, viewport);
                const buttons = Array.from({ length: PUSH_BUTTON.count }, (_, button) => buttonTop(button));
                const [hub, ...tops] = await onMachine(page, [LEVER.hub, ...buttons]);
                const { centre, size } = await readGuiControl(page, "spinButton");
                expect(hub.x, `the handle at ${scale}`).toBeLessThan(viewport.width);
                tops.forEach(({ x, y }, button) => {
                    const what = `button ${button} at ${scale}, ${viewport.width} wide`;
                    expect(y, what).toBeLessThan(centre!.y - size!.height / 2);
                    if (button > 0) {
                        expect(x - tops[button - 1].x, what).toBeGreaterThanOrEqual(36);
                    }
                });
            }
        }
    } finally {
        await stack.cleanup();
    }
});

test("a machine whose code does not load says so, and opens once the connection is back", async ({ page, context }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await installGuiHooks(context);
    const stack = await LocalMultiplayerStack.start({ startServer: false, multiplayerUrl: "" });
    try {
        await page.route(/game-slots/, (route) => route.abort());
        await openFloor(page, stack.clientUrl, CLASSIC_SLOT.id);
        await expect(page.locator("#gameStatus")).toHaveText("Opening Lucky Atom.");
        await waitForGuiControl(page, "yesButton", { timeoutMs: 30_000 });
        await page.unroute(/game-slots/);
        await clickGuiControl(page, "yesButton");
        await waitForGuiControl(page, "spinButton", { timeoutMs: 30_000 });
    } finally {
        await stack.cleanup();
    }
});
