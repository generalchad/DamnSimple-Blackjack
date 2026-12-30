import { expect, Page, test } from "@playwright/test";
import { join } from "node:path";
import { CASINO_LEVELS, elevatorDoor } from "../src/casino/floor/CasinoBuilding";
import { carCorners, placeToSee, pressPoint } from "../src/casino/floor/CarPanel";
import { readCasinoMap } from "../src/casino/floor/CasinoMap";
import { FloorPoint, headingVector } from "../src/casino/floor/FloorGeometry";
import { buildFloorLayout } from "../src/casino/floor/FloorLayout";
import { FIELD_OF_VIEW } from "../src/casino/floor/FloorView";
import { SCENE_UNITS_PER_METRE } from "../src/casino/floor/StationPlacement";
import landing from "../src/casino/floor/landing.json";
import { clickGuiControl, installGuiHooks, waitForGuiControl } from "./helpers/BabylonGui";
import { countSceneParts, floorMap, openFloor, PHONE } from "./helpers/CasinoFloor";
import { ProductionSite, buildProduction, makeScratchFolder, removeScratchFolder } from "./helpers/ProductionSite";

const EYE_HEIGHT = 1.6;

interface EngineWindow {
    readonly engine: {
        readonly scenes: readonly {
            readonly activeCamera: {
                readonly globalPosition: { readonly x: number; readonly z: number };
                getForwardRay(): { readonly direction: { readonly y: number } };
            };
        }[];
    };
}

interface Stance {
    readonly point: FloorPoint;
    readonly heading: number;
    readonly pitch: number;
}

/** Taps the button of a floor, as somebody sees it from a place in the car. */
async function tapButton(page: Page, eyes: Stance, button: ReturnType<typeof pressPoint>): Promise<void> {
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

/** Goes to another floor by the panel: a tap from the middle of the car walks up to it, and the next one presses. */
async function rideByPanel(page: Page, floor: number): Promise<void> {
    const layout = buildFloorLayout(readCasinoMap(landing));
    const panel = carCorners(elevatorDoor(layout))[1];
    const button = pressPoint(panel, CASINO_LEVELS.length, floor);
    const { position, heading } = layout.spawn;
    await tapButton(page, { point: position, heading, pitch: 0 }, button);
    const place = placeToSee(panel);
    await page.waitForFunction(
        ({ x, z, down }) => {
            const camera = (window as unknown as EngineWindow).engine.scenes[0].activeCamera;
            const eye = camera.globalPosition;
            const isThere = Math.hypot(eye.x - x, eye.z - z) < 0.05;
            return isThere && Math.abs(camera.getForwardRay().direction.y + down) < 0.005;
        },
        {
            x: place.point.x * SCENE_UNITS_PER_METRE,
            z: place.point.z * SCENE_UNITS_PER_METRE,
            down: Math.sin(place.pitch),
        },
    );
    await tapButton(page, place, button);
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
        await rideByPanel(page, 0);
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
