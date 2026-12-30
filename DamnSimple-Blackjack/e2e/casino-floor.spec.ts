import { expect, test } from "@playwright/test";
import { CASINO_FLOOR } from "../src/casino/floor/CasinoFloor";
import { STATION_KINDS } from "../src/casino/floor/StationKinds";
import { drawnInView, MOST_DRAWN } from "../src/casino/floor/FloorView";
import { clickGuiControl, installGuiHooks, readGuiControl, waitForGuiControl } from "./helpers/BabylonGui";
import {
    activeCamera,
    countSceneParts,
    ENTRANCE_NEWS,
    expectStandingAt,
    floorMap,
    FloorWindow,
    hasMouseLook,
    openFloor,
    readWalker,
    refuseMouseLook,
    SceneLike,
    standBefore,
    WAITING_HAND_SHOE,
} from "./helpers/CasinoFloor";
import { LocalMultiplayerStack } from "./helpers/Harness";

const CONCIERGE = `Concierge. ${STATION_KINDS.concierge.description} Press E to open cashier.`;

test("the mouse looks round from the first step, a menu frees it, and a click walks to a table", async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const stack = await LocalMultiplayerStack.start({ startServer: false, multiplayerUrl: "" });
    try {
        await installGuiHooks(page.context());
        await openFloor(page, stack.clientUrl);
        const { width, height } = page.viewportSize()!;
        await page.mouse.move(width / 2, height / 2);
        // The head follows the cursor before any click or key, and goes on turning at the side of the view.
        const facing = await readWalker(page);
        await page.mouse.move(width / 2 + 80, height / 2 + 30, { steps: 4 });
        const followed = await readWalker(page);
        expect(followed.heading).toBeGreaterThan(facing.heading + 0.1);
        expect(followed.pitch).toBeGreaterThan(facing.pitch + 0.03);
        await page.mouse.move(8, height / 2, { steps: 8 });
        await expect.poll(async () => (await readWalker(page)).heading).toBeLessThan(facing.heading - 1.5);
        await page.mouse.move(width / 2, height / 2);
        expect(await hasMouseLook(page)).toBe(false);
        await standBefore(page, 1.5);

        const start = await readWalker(page);
        await page.keyboard.down("Shift");
        await page.keyboard.down("w");
        await expect.poll(() => hasMouseLook(page)).toBe(true);
        await expect.poll(async () => (await readWalker(page)).z).toBeGreaterThan(start.z + 0.5);
        await page.keyboard.up("w");
        await page.keyboard.up("Shift");
        await expect(page.locator(".key-prompts")).toContainText("Floor Map");

        // Moving right looks right, and moving down looks down, with no button held.
        const before = await readWalker(page);
        await page.mouse.move(width / 2 + 120, height / 2 + 60, { steps: 6 });
        const looked = await readWalker(page);
        expect(looked.heading).toBeGreaterThan(before.heading + 0.1);
        expect(looked.pitch).toBeGreaterThan(before.pitch + 0.05);

        await page.keyboard.press("m");
        await expect(floorMap(page)).toBeVisible();
        await expect.poll(() => hasMouseLook(page)).toBe(false);
        await expect(page.locator(".key-prompts")).toHaveCount(0);
        await page.keyboard.press("Escape");
        await expect(floorMap(page)).toBeHidden();
        await expect.poll(() => hasMouseLook(page)).toBe(true);

        // A click walks up to the table in the middle of the view, and the next one sits down at it.
        await standBefore(page, 1.5);
        await page.evaluate(() => (window as unknown as FloorWindow).casinoFloor!.walker.look(0, 0.35));
        await page.mouse.down();
        await page.mouse.up();
        await waitForGuiControl(page, "floorSitDownButton", { timeoutMs: 30_000 });
        await expect.poll(async () => (await readWalker(page)).isWalking, { timeout: 30_000 }).toBe(false);
        await page.mouse.down();
        await page.mouse.up();
        await waitForGuiControl(page, "confirmBetButton", { timeoutMs: 60_000 });
        expect(await hasMouseLook(page)).toBe(false);
        expect(problems).toEqual([]);
    } finally {
        await stack.cleanup();
    }
});

test("a mouse that says nothing once it is caught turns the head as a cursor, also on the move", async ({ page }) => {
    // Programs that share one mouse between computers place the cursor themselves.
    await page.addInitScript(() => {
        Object.defineProperty(MouseEvent.prototype, "movementX", { get: () => 0 });
        Object.defineProperty(MouseEvent.prototype, "movementY", { get: () => 0 });
    });
    const stack = await LocalMultiplayerStack.start({ startServer: false, multiplayerUrl: "" });
    try {
        await openFloor(page, stack.clientUrl);
        await standBefore(page, 3);
        const { width, height } = page.viewportSize()!;
        await page.mouse.move(width / 2, height / 2);
        await page.keyboard.down("w");
        await expect.poll(() => hasMouseLook(page)).toBe(true);
        await page.mouse.move(width / 2 + 40, height / 2, { steps: 20 });
        await expect.poll(() => hasMouseLook(page)).toBe(false);

        const before = await readWalker(page);
        await page.mouse.move(width / 2 + 160, height / 2, { steps: 12 });
        const after = await readWalker(page);
        expect(after.heading).toBeGreaterThan(before.heading + 0.1);
        await expect.poll(async () => (await readWalker(page)).z).not.toBe(after.z);
        await page.keyboard.up("w");
        // A click does not catch it again.
        await page.mouse.click(width / 2, height / 2);
        expect(await hasMouseLook(page)).toBe(false);
    } finally {
        await stack.cleanup();
    }
});

test("a player walks the floor by key and by tap, and looks round by dragging", async ({ page }) => {
    await refuseMouseLook(page);
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const stack = await LocalMultiplayerStack.start({ startServer: false, multiplayerUrl: "" });
    try {
        await openFloor(page, stack.clientUrl);
        const room = page.locator("#gameStatus");
        await expect(room).toHaveText(ENTRANCE_NEWS);
        await room.evaluate((status) => {
            const announced: string[] = [];
            (window as unknown as FloorWindow).announced = announced;
            new MutationObserver(() => announced.push(status.textContent ?? "")).observe(status, { childList: true });
        });
        const start = await readWalker(page);

        await page.keyboard.down("w");
        await expect.poll(async () => (await readWalker(page)).z).toBeGreaterThan(start.z + 0.5);
        await page.keyboard.up("w");
        await page.keyboard.down("ArrowRight");
        await expect.poll(async () => (await readWalker(page)).heading).toBeGreaterThan(0.2);
        await page.keyboard.up("ArrowRight");

        // The room follows the pointer, so dragging right looks back to the left, and dragging down looks up.
        const { width, height } = page.viewportSize()!;
        const turned = await readWalker(page);
        await page.mouse.move(width / 2, height / 2);
        await page.mouse.down();
        await page.mouse.move(width / 2 + 90, height / 2 + 40, { steps: 4 });
        await page.mouse.up();
        const looked = await readWalker(page);
        expect(looked.heading).toBeLessThan(turned.heading);
        expect(looked.pitch).toBeLessThan(0);
        expect(looked.isWalking).toBe(false);

        // Letting go of the left button first is not reported, and must not leave the drag going.
        await page.mouse.down();
        await page.mouse.down({ button: "right" });
        await page.mouse.up();
        await page.mouse.up({ button: "right" });
        await page.mouse.move(width / 2, height / 2, { steps: 2 });
        expect((await readWalker(page)).heading).toBeLessThan(looked.heading);

        // Face the way in again, look down a little, then tap the carpet ahead.
        await page.mouse.move(width / 2, height * 0.6);
        await page.evaluate(() => {
            const { walker } = (window as unknown as FloorWindow).casinoFloor!;
            walker.look(-walker.heading, 0.25 - walker.pitch);
        });
        const before = await readWalker(page);
        await page.mouse.click(width / 2, height * 0.6);
        await expect.poll(async () => (await readWalker(page)).isWalking).toBe(true);
        await expect.poll(async () => (await readWalker(page)).isWalking, { timeout: 30_000 }).toBe(false);
        expect((await readWalker(page)).z).toBeGreaterThan(before.z + 0.5);

        // Holding a key walks on to the desk in the middle of the next room. A screen reader hears both.
        await page.keyboard.down("ArrowUp");
        await expect(room).toHaveText(CONCIERGE, { timeout: 30_000 });
        await page.keyboard.up("ArrowUp");
        expect(await page.evaluate(() => (window as unknown as FloorWindow).announced)).toEqual([
            "Concierge Rotunda.",
            CONCIERGE,
        ]);
        expect(problems).toEqual([]);
    } finally {
        await stack.cleanup();
    }
});

test("the floor draws every room and leaves nothing behind", async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("console", (message) => {
        if (message.type() === "error") {
            problems.push(message.text());
        }
    });
    const stack = await LocalMultiplayerStack.start({ startServer: false, multiplayerUrl: "" });
    try {
        await openFloor(page, stack.clientUrl);
        const views = await page.evaluate(async () => {
            const scene = window.engine!.scenes[0] as unknown as SceneLike;
            const floor = (window as unknown as FloorWindow).casinoFloor!;
            const seen: { position: { x: number; z: number }; heading: number; drawn: number }[] = [];
            for (let turn = 0; turn < 8; turn++) {
                floor.walker.look(Math.PI / 4, 0);
                for (let frame = 0; frame < 2; frame++) {
                    await new Promise(requestAnimationFrame);
                }
                const { position, heading } = floor.walker;
                seen.push({ position, heading, drawn: scene.getActiveMeshes().length });
            }
            return seen;
        });
        const busiest = Math.max(...views.map(({ drawn }) => drawn));
        expect(busiest).toBeGreaterThan(20);
        expect(busiest).toBeLessThan(MOST_DRAWN);
        // The map checker trusts this estimate, so it must never be too low.
        for (const { position, heading, drawn } of views) {
            expect(drawnInView(CASINO_FLOOR, position, heading)).toBeGreaterThanOrEqual(drawn);
        }

        const left = await page.evaluate(() => {
            const scene = window.engine!.scenes[0] as unknown as SceneLike;
            (window as unknown as FloorWindow).casinoFloor!.dispose();
            const { meshes, transformNodes, materials, defaultMaterial, textures, lights, cameras } = scene;
            return {
                meshes: meshes.map(({ name }) => name),
                transformNodes: transformNodes.length,
                // Babylon keeps one fallback material for each scene.
                materials: materials.filter((material) => material !== defaultMaterial).map(({ name }) => name),
                // The HUD keeps its one texture.
                textures: textures.filter((texture) => !("rootContainer" in texture)).map(({ name }) => name),
                lights: lights.length,
                cameras: cameras.length,
            };
        });
        expect(left).toEqual({ meshes: [], transformNodes: 0, materials: [], textures: [], lights: 0, cameras: 0 });
        expect(problems).toEqual([]);
    } finally {
        await stack.cleanup();
    }
});

test("a player taps a table, sits down, finds their seat after a reload, and stands up", async ({ page }) => {
    // It loads the page four times.
    test.setTimeout(150_000);
    await refuseMouseLook(page);
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const stack = await LocalMultiplayerStack.start({ startServer: false, multiplayerUrl: "" });
    try {
        await installGuiHooks(page.context());
        await openFloor(page, stack.clientUrl);
        const approach = await standBefore(page, 1.5);
        const { width, height } = page.viewportSize()!;
        await page.mouse.click(width / 2, height * 0.8);
        await waitForGuiControl(page, "floorSitDownButton", { timeoutMs: 30_000 });
        await expect(page.locator("#gameStatus")).toHaveText(
            /Blackjack\. .+ Press E to sit down or F for the rules\.$/,
        );
        expect((await readGuiControl(page, "floorJoinOnlineButton")).found).toBe(false);
        const parts = await countSceneParts(page);

        await clickGuiControl(page, "floorSitDownButton");
        await waitForGuiControl(page, "confirmBetButton", { timeoutMs: 30_000 });
        expect(await activeCamera(page)).toBe("camera");
        // Taps at the table are for the table, not for walking.
        await page.mouse.click(width * 0.3, height * 0.6);
        expect((await readWalker(page)).isWalking).toBe(false);

        await page.reload();
        await waitForGuiControl(page, "confirmBetButton", { timeoutMs: 60_000 });
        expect(await activeCamera(page)).toBe("camera");

        // A new tab does not know the seat, but the round under way still needs its player.
        await page.evaluate(() => sessionStorage.clear());
        await page.reload();
        await waitForGuiControl(page, "confirmBetButton", { timeoutMs: 60_000 });

        await page.keyboard.press("q");
        await expectStandingAt(page, approach, parts);
        // This visit began at the table, so the notice would show here. The table's sign stands in its place.
        expect((await readGuiControl(page, "playMoneyNotice")).visible).toBe(false);
        await page.reload();
        await expect(page.locator("#gameStatus")).toHaveText(ENTRANCE_NEWS, {
            timeout: 60_000,
        });
        expect(problems).toEqual([]);
    } finally {
        await stack.cleanup();
    }
});

test("a player joins an open table from the floor, keeps their hand through a reload, and leaves", async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.emulateMedia({ reducedMotion: "reduce" });
    const stack = await LocalMultiplayerStack.start({ shoeCards: WAITING_HAND_SHOE });
    try {
        await installGuiHooks(page.context());
        await openFloor(page, stack.clientUrl);
        const approach = await standBefore(page);
        await waitForGuiControl(page, "floorJoinOnlineButton");
        const parts = await countSceneParts(page);

        await page.keyboard.press("q");
        await clickGuiControl(page, "confirmBetButton", { timeoutMs: 30_000 });
        const readScore = async () => (await readGuiControl(page, "playerScore")).text;
        await expect.poll(readScore, { timeout: 30_000 }).toBe("16");
        await page.reload();
        await expect.poll(readScore, { timeout: 60_000 }).toBe("16");
        // The server can send the hand before the table has drawn its first frame.
        await expect.poll(() => activeCamera(page)).toBe("camera");

        await page.keyboard.press("q");
        // Leaving in the middle of a hand asks first.
        await clickGuiControl(page, "yesButton");
        await expectStandingAt(page, approach, parts);
        expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
        expect(problems).toEqual([]);
    } finally {
        await stack.cleanup();
    }
});

test("a player whose online table cannot be reached plays solo without getting up", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const stack = await LocalMultiplayerStack.start({ startServer: false, multiplayerUrl: "http://127.0.0.1:9" });
    try {
        await installGuiHooks(page.context());
        await openFloor(page, stack.clientUrl);
        await standBefore(page);
        await waitForGuiControl(page, "floorJoinOnlineButton");
        const lights = (await countSceneParts(page))[4];
        await page.keyboard.press("j");
        await clickGuiControl(page, "playSoloButton", { timeoutMs: 30_000 });
        await waitForGuiControl(page, "confirmBetButton", { timeoutMs: 30_000 });
        expect(await activeCamera(page)).toBe("camera");
        // One table's lights and the one over its players, so the online table has gone.
        expect((await countSceneParts(page))[4]).toBe(lights + 3);
        await page.keyboard.press("q");
        await waitForGuiControl(page, "floorSitDownButton");
    } finally {
        await stack.cleanup();
    }
});
