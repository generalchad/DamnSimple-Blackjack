import { expect, Page, test } from "@playwright/test";
import { join } from "node:path";
import { CASINO_LEVELS, elevatorDoor } from "../src/casino/floor/CasinoBuilding";
import { carCorners, placeToSee, pressPoint } from "../src/casino/floor/CarPanel";
import { readCasinoMap } from "../src/casino/floor/CasinoMap";
import { headingVector } from "../src/casino/floor/FloorGeometry";
import { buildFloorLayout } from "../src/casino/floor/FloorLayout";
import { FIELD_OF_VIEW } from "../src/casino/floor/FloorView";
import landing from "../src/casino/floor/landing.json";
import { clickGuiControl, installGuiHooks, waitForGuiControl } from "./helpers/BabylonGui";
import { countSceneParts, floorMap, FloorWindow, openFloor, PHONE } from "./helpers/CasinoFloor";
import { ProductionSite, buildProduction, makeScratchFolder, removeScratchFolder } from "./helpers/ProductionSite";

const EYE_HEIGHT = 1.6;

/** Stands the player before the buttons of a new floor's elevator, and taps the one of another floor. */
async function tapFloorButton(page: Page, floor: number): Promise<void> {
    const panel = carCorners(elevatorDoor(buildFloorLayout(readCasinoMap(landing))))[1];
    const eyes = placeToSee(panel);
    await page.evaluate(({ point, heading, pitch }) => {
        const { walker } = (window as unknown as FloorWindow).casinoFloor!;
        walker.standAt(point, heading);
        walker.look(0, pitch);
    }, eyes);
    const button = pressPoint(panel, CASINO_LEVELS.length, floor);
    const ahead = headingVector(eyes.heading);
    const [x, z, rise] = [button.x - eyes.point.x, button.z - eyes.point.z, button.y - EYE_HEIGHT];
    const [forward, right] = [x * ahead.x + z * ahead.z, x * ahead.z - z * ahead.x];
    const [sin, cos] = [Math.sin(eyes.pitch), Math.cos(eyes.pitch)];
    const scale = PHONE.height / 2 / Math.tan(FIELD_OF_VIEW / 2) / (forward * cos - rise * sin);
    await page.touchscreen.tap(
        PHONE.width / 2 + right * scale,
        PHONE.height / 2 - (forward * sin + rise * cos) * scale,
    );
}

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
        await page.keyboard.press("Escape");
        await expect(panel).toHaveCount(0);
        await tapFloorButton(page, 0);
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
