import { expect, test } from "@playwright/test";
import { describeHouseRules } from "../src/game/rules/HouseRulesText";
import { DEFAULT_RULES_CONFIG } from "../src/game/rules/RulesConfig";
import { WELCOME_SIGN } from "../src/ui/WelcomeSignLayout";
import {
    clickGuiControl,
    installGuiHooks,
    readGuiControl,
    waitForGuiControl,
    waitForGuiControlHidden,
    waitForWelcomeReady,
} from "./helpers/BabylonGui";
import { LocalMultiplayerStack } from "./helpers/Harness";

test("marquee dialogs fit short screens and keep the one-time code in view", async ({ page }) => {
    const stack = await LocalMultiplayerStack.start({ startServer: false });
    try {
        await installGuiHooks(page.context());
        await page.emulateMedia({ reducedMotion: "reduce" });
        // No live credentials or running seat timer while the viewport changes.
        await page.route("**/api/recovery/redeem", (route) =>
            route.fulfill({
                json: { guestId: "example", balanceCents: 100_000, newRecoveryCode: Array(13).fill("TEST").join("-") },
            }),
        );
        await page.goto(stack.clientUrl);
        await waitForWelcomeReady(page, true);

        const debug = await page.waitForFunction(() => "debug" in window && window.debug);
        await debug.evaluate((manager) => (manager as { setFunds(): void }).setFunds());
        const prompt = page.getByRole("dialog", { name: "Set Value" });
        await expect(prompt.locator(".marquee-frame")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(prompt).toHaveCount(0);

        await clickGuiControl(page, "settingsButton");
        await clickGuiControl(page, "gameSettingsTab");
        await clickGuiControl(page, "resetFundsButton");
        await waitForGuiControl(page, "confirmDialogMarquee", { enabled: false });
        await clickGuiControl(page, "noButton");
        await waitForGuiControlHidden(page, "confirmDialogMarquee");

        await clickGuiControl(page, "onlineSettingsTab");
        await clickGuiControl(page, "redeemRecoveryCodeButton");
        const redeem = page.getByRole("dialog", { name: "Redeem Recovery Code" });
        await page.setViewportSize({ width: 568, height: 320 });
        await expect(redeem).toBeInViewport({ ratio: 1 });
        await redeem.getByRole("textbox").fill("example");
        await redeem.getByRole("button", { name: "Redeem", exact: true }).click();

        const result = page.getByRole("dialog", { name: "New Recovery Code" });
        const lights = result.locator(".marquee-lit");
        await expect(lights).toHaveCount(WELCOME_SIGN.marquee.phases);
        for (const layer of await lights.all()) {
            await expect(layer).toHaveCSS("animation-name", "none");
            await expect(layer).toHaveCSS("opacity", "1");
        }
        await expect(result.locator('[aria-label="Recovery code"]')).toBeInViewport({ ratio: 1 });
        await page.setViewportSize({ width: 320, height: 568 });
        await expect(result).toBeInViewport({ ratio: 1 });
        await result.getByRole("button", { name: "Done" }).click();
        await expect(result).toHaveCount(0);
    } finally {
        await stack.cleanup();
    }
});

test("the house rules fit their Settings tab, and a screen reader hears them", async ({ page }) => {
    const rules = describeHouseRules(DEFAULT_RULES_CONFIG);
    const stack = await LocalMultiplayerStack.start({ startServer: false });
    try {
        await installGuiHooks(page.context());
        await page.goto(stack.clientUrl);
        await waitForWelcomeReady(page, true);
        await clickGuiControl(page, "settingsButton");
        for (const [scale, width, height] of [
            ["Normal", 1440, 810],
            ["ExtraLarge", 844, 390],
            ["Small", 844, 390],
        ] as const) {
            await page.setViewportSize({ width, height });
            await clickGuiControl(page, "displaySettingsTab");
            await clickGuiControl(page, `uiScale${scale}Button`);
            await clickGuiControl(page, "rulesSettingsTab");
            await expect(page.locator("#gameStatus")).toHaveText(rules.join(" "));
            // This waits for a drawn frame, so the lines have their final places by then.
            const back = await waitForGuiControl(page, "backButton");
            for (const [index, rule] of rules.entries()) {
                const line = await readGuiControl(page, `houseRule${index}`);
                expect(line.text).toBe(rule);
                const bottom = line.centre!.y + line.size!.height / 2;
                expect(bottom, `${rule} at ${scale}`).toBeLessThan(back.centre!.y - back.size!.height / 2);
            }
        }
    } finally {
        await stack.cleanup();
    }
});
