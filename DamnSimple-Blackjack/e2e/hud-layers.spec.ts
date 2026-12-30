import { Page, expect, test } from "@playwright/test";
import {
    clickGuiControl,
    installGuiHooks,
    readGuiControl,
    waitForGuiControl,
    waitForGuiControlHidden,
} from "./helpers/BabylonGui";
import { openBeforeTable, waitForTableSign, WAITING_HAND_SHOE } from "./helpers/CasinoFloor";
import { LocalMultiplayerStack } from "./helpers/Harness";

const countGuiTextures = (page: Page) =>
    page.evaluate(
        () =>
            (window.engine?.scenes ?? [])
                .flatMap((scene) => scene.textures as object[])
                .filter((texture) => "rootContainer" in texture).length,
    );

/** How much the floor has in the scene, to compare before and after a visit to a table. */
const countSceneContents = (page: Page) =>
    page.evaluate(() => {
        const { meshes, transformNodes, materials, textures, lights, cameras } = window.engine!.scenes[0];
        return [meshes, transformNodes, materials, textures, lights, cameras].map((list) => list!.length);
    });

test("tables, Settings and dialogs share one scene and one GUI texture, and a table leaves nothing behind", async ({
    page,
}) => {
    test.setTimeout(180_000);
    const stack = await LocalMultiplayerStack.start({ shoeCards: WAITING_HAND_SHOE });
    try {
        await installGuiHooks(page.context());
        await openBeforeTable(page, stack.clientUrl);
        expect(await countGuiTextures(page)).toBe(1);
        const scene = await page.evaluateHandle(() => window.engine?.scenes[0]);
        const isSameScene = () => scene.evaluate((first) => first === window.engine?.scenes[0]);
        const floorContents = await countSceneContents(page);

        await clickGuiControl(page, "floorJoinOnlineButton");
        await clickGuiControl(page, "confirmBetButton", { timeoutMs: 30_000 });
        const hit = await waitForGuiControl(page, "hitButton", { timeoutMs: 30_000 });
        expect(await countGuiTextures(page)).toBe(1);

        // Settings opens over the table, and still shows whose turn it is.
        await clickGuiControl(page, "settingsButton");
        await clickGuiControl(page, "displaySettingsTab");
        await clickGuiControl(page, "qualityHighButton");
        await expect
            .poll(async () => (await readGuiControl(page, "settingsTableStatusText")).text)
            .toMatch(/^Your Turn · \d+s$/);
        await clickGuiControl(page, "backButton");
        await waitForGuiControlHidden(page, "backButton");
        expect(await isSameScene()).toBe(true);
        expect(await countGuiTextures(page)).toBe(1);

        await clickGuiControl(page, "leaveButton");
        await waitForGuiControl(page, "yesButton");
        await page.mouse.click(hit.centre!.x, hit.centre!.y);
        await waitForGuiControlHidden(page, "yesButton");
        // A hit would have drawn a card and changed the score.
        await page.waitForTimeout(1000);
        expect((await readGuiControl(page, "playerScore")).text).toBe("16");

        await clickGuiControl(page, "leaveButton");
        await clickGuiControl(page, "yesButton");
        await waitForTableSign(page);
        expect(await isSameScene()).toBe(true);
        expect(await page.evaluate(() => window.engine?.scenes.length)).toBe(1);
        await expect.poll(() => countSceneContents(page)).toEqual(floorContents);
    } finally {
        await stack.cleanup();
    }
});
