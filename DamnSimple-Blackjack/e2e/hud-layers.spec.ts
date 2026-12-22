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

test("all panels share one GUI texture, and a dialog keeps clicks from the buttons under it", async ({ page }) => {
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
