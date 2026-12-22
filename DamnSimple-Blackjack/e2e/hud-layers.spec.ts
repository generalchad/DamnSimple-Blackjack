import { Page, expect, test } from "@playwright/test";
import {
    clickGuiControl,
    installGuiHooks,
    readGuiControl,
    waitForGuiControl,
    waitForGuiControlHidden,
    waitForWelcomeReady,
} from "./helpers/BabylonGui";
import { LocalMultiplayerStack } from "./helpers/Harness";

/** Dealer hole, seat, dealer up, seat: a hard 16 against a 5, so the hand waits for the player. */
const WAITING_HAND_SHOE = ["7h", "6s", "5d", "10c"];

const countGuiTextures = (page: Page) =>
    page.evaluate(
        () =>
            (window.engine?.scenes ?? [])
                .flatMap((scene) => scene.textures as object[])
                .filter((texture) => "rootContainer" in texture).length,
    );

test("panels, Settings and dialogs share one GUI texture over a table that stays put", async ({ page }) => {
    const stack = await LocalMultiplayerStack.start({ shoeCards: WAITING_HAND_SHOE });
    try {
        await installGuiHooks(page.context());
        await page.goto(stack.clientUrl);
        await waitForWelcomeReady(page, true);
        expect(await countGuiTextures(page)).toBe(1);

        await clickGuiControl(page, "joinOnlineButton");
        await clickGuiControl(page, "confirmBetButton", { timeoutMs: 30_000 });
        const hit = await waitForGuiControl(page, "hitButton", { timeoutMs: 30_000 });
        expect(await countGuiTextures(page)).toBe(1);

        // Settings opens over the same scene, which it used to replace, and still shows whose turn it is.
        const table = await page.evaluateHandle(() => window.engine?.scenes[0]);
        await clickGuiControl(page, "settingsButton");
        await clickGuiControl(page, "qualityHighButton");
        await expect
            .poll(async () => (await readGuiControl(page, "settingsTableStatusText")).text)
            .toMatch(/^Your Turn · \d+s$/);
        await clickGuiControl(page, "backButton");
        await waitForGuiControlHidden(page, "backButton");
        expect(await table.evaluate((scene) => scene === window.engine?.scenes[0])).toBe(true);
        expect(await countGuiTextures(page)).toBe(1);

        await clickGuiControl(page, "leaveButton");
        await waitForGuiControl(page, "yesButton");
        await page.mouse.click(hit.centre!.x, hit.centre!.y);
        await waitForGuiControlHidden(page, "yesButton");
        // A hit would have drawn a card and changed the score.
        await page.waitForTimeout(1000);
        expect((await readGuiControl(page, "playerScore")).text).toBe("16");
    } finally {
        await stack.cleanup();
    }
});
