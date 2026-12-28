import { expect, test } from "@playwright/test";
import { join } from "node:path";
import { CASINO_LEVELS } from "../src/casino/floor/CasinoBuilding";
import { clickGuiControl, installGuiHooks, waitForGuiControl } from "./helpers/BabylonGui";
import { countSceneParts, floorMap, openFloor, PHONE } from "./helpers/CasinoFloor";
import { ProductionSite, buildProduction, makeScratchFolder, removeScratchFolder } from "./helpers/ProductionSite";

test.use({ hasTouch: true, viewport: PHONE });

test("the elevator changes floors offline, recovers a failed ride and keeps a seat upstairs", async ({ page }) => {
    test.setTimeout(300_000);
    const scratch = makeScratchFolder();
    const build = join(scratch, "build");
    const site = new ProductionSite(build);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    try {
        buildProduction(build, "e2e/helpers/webpack.elevator.cjs");
        await site.start();
        await installGuiHooks(page.context());
        await openFloor(page, site.url);
        await page.evaluate(async () => navigator.serviceWorker.ready.then(() => true));
        await site.stop();
        await openFloor(page, site.url);
        const status = page.locator("#gameStatus");
        const panel = page.getByRole("dialog", { name: "Elevator" });
        const stop = (index: number) => panel.getByRole("button", { name: new RegExp(CASINO_LEVELS[index].name) });
        const arrived = (index: number) => expect(status).toContainText("Elevator. " + CASINO_LEVELS[index].name + ".");
        await arrived(0);
        const start = await countSceneParts(page);
        await clickGuiControl(page, "elevatorButton");
        await stop(1).tap();
        await arrived(1);
        expect((await countSceneParts(page))[0]).toBeLessThan(start[0]);
        await page.keyboard.press("e");
        await expect(stop(0)).toBeFocused();
        await page.keyboard.press("Enter");
        await arrived(0);
        expect(await countSceneParts(page)).toEqual(start);

        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.evaluate(() => {
            window.dispatchEvent(new Event("breakDoor"));
        });
        await page.keyboard.press("e");
        await stop(2).click();
        await expect(status).toContainText("still on Main Casino");
        expect(await countSceneParts(page)).toEqual(start);
        await page.keyboard.press("Enter");
        await arrived(2);
        for (let i = 3; i < CASINO_LEVELS.length; i++) {
            await page.keyboard.press("e");
            await stop(i).click();
            await arrived(i);
        }
        await page.keyboard.press("m");
        const upstairs = floorMap(page).getByRole("region", { name: /Casual Games/ });
        await upstairs.getByRole("button", { name: /Blackjack/ }).click();
        await waitForGuiControl(page, "confirmBetButton");
        await page.reload();
        await waitForGuiControl(page, "confirmBetButton", { timeoutMs: 60_000 });
        await page.keyboard.press("m");
        await expect(upstairs.locator("[aria-current]")).toHaveCount(1);
        await page.keyboard.press("m");
        await expect(floorMap(page)).toHaveCount(0);
        await page.keyboard.press("q");
        await waitForGuiControl(page, "floorSitDownButton");
        await openFloor(page, site.url, "test-table-1");
        await waitForGuiControl(page, "confirmBetButton");
        await page.keyboard.press("m");
        await expect(floorMap(page).getByRole("region", { name: /Macau/ }).locator("[aria-current]")).toHaveCount(1);
        expect(errors).toEqual([]);
    } finally {
        await site.stop();
        removeScratchFolder(scratch);
    }
});
