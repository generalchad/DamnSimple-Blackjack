import { Page, expect, test } from "@playwright/test";
import { CASINO_FLOOR } from "../src/casino/floor/CasinoFloor";
import { drawnInView, MOST_DRAWN } from "../src/casino/floor/FloorView";
import { clickGuiControl, installGuiHooks, readGuiControl, waitForGuiControl } from "./helpers/BabylonGui";
import { LocalMultiplayerStack } from "./helpers/Harness";

/** Dealer hole, seat, dealer up, seat: a hard 16 against a 5, so the hand waits for the player. */
const WAITING_HAND_SHOE = ["7h", "6s", "5d", "10c"];
const TABLE = "blackjack-1";

interface FloorWindow {
    /** Everything the screen reader text has said since the test began listening. */
    announced?: string[];
    casinoFloor?: {
        walker: {
            position: { x: number; z: number };
            heading: number;
            pitch: number;
            target: { x: number; z: number } | null;
            look(turn: number, tilt: number): void;
            standAt(point: { x: number; z: number }, heading: number): void;
        };
        layout: { stations: { id: string; approach: { x: number; z: number }; heading: number }[] };
        dispose(): void;
    };
}

interface SceneLike {
    meshes: { name: string }[];
    transformNodes: unknown[];
    materials: { name: string }[];
    defaultMaterial: unknown;
    textures: { name: string }[];
    lights: unknown[];
    cameras: unknown[];
    activeCamera: { name: string };
    getActiveMeshes(): { length: number };
}

const readWalker = (page: Page) =>
    page.evaluate(() => {
        const { position, heading, pitch, target } = (window as unknown as FloorWindow).casinoFloor!.walker;
        return { ...position, heading, pitch, isWalking: target !== null };
    });

async function openFloor(page: Page, clientUrl: string): Promise<void> {
    await page.goto(`${clientUrl}/?floor=1`);
    await expect(page.locator("#loadingIndicator")).toBeHidden({ timeout: 60_000 });
}

/** Stands the player in front of a table, back from it by some metres. */
const standBefore = (page: Page, back = 0) =>
    page.evaluate(
        ([id, distance]) => {
            const { layout, walker } = (window as unknown as FloorWindow).casinoFloor!;
            const { approach, heading } = layout.stations.find((station) => station.id === id)!;
            walker.standAt({ x: approach.x, z: approach.z - distance }, heading);
            return approach;
        },
        [TABLE, back] as const,
    );

const activeCamera = (page: Page) =>
    page.evaluate(() => (window.engine!.scenes[0] as unknown as SceneLike).activeCamera.name);

const countSceneParts = (page: Page) =>
    page.evaluate(() => {
        const scene = window.engine!.scenes[0] as unknown as SceneLike;
        const { meshes, transformNodes, materials, textures, lights, cameras } = scene;
        return [meshes, transformNodes, materials, textures, lights, cameras].map(({ length }) => length);
    });

/** Waits until the player is on their feet in front of the table, and nothing of the real one is left. */
async function expectStandingAt(page: Page, approach: { x: number; z: number }, parts: number[]): Promise<void> {
    await waitForGuiControl(page, "floorSitDownButton");
    expect(await activeCamera(page)).toBe("floorCamera");
    expect(await readWalker(page)).toEqual({ ...approach, heading: 0, pitch: 0, isWalking: false });
    expect(await countSceneParts(page)).toEqual(parts);
}

test("a player walks the floor by key and by tap, and looks round by dragging", async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const stack = await LocalMultiplayerStack.start({ startServer: false, multiplayerUrl: "" });
    try {
        await openFloor(page, stack.clientUrl);
        const room = page.locator("#gameStatus");
        await expect(room).toHaveText("Entrance. Press M for the floor map.");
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
        expect((await readWalker(page)).heading).toBe(looked.heading);

        // Face the way in again, look down a little, then tap the carpet ahead.
        const ahead = -looked.heading * height;
        await page.mouse.move(width / 2, height / 2);
        await page.mouse.down();
        await page.mouse.move(width / 2 - ahead, height / 2 - 150, { steps: 4 });
        await page.mouse.up();
        const before = await readWalker(page);
        await page.mouse.click(width / 2, height * 0.6);
        await expect.poll(async () => (await readWalker(page)).isWalking).toBe(true);
        await expect.poll(async () => (await readWalker(page)).isWalking, { timeout: 30_000 }).toBe(false);
        expect((await readWalker(page)).z).toBeGreaterThan(before.z + 0.5);

        // Holding a key walks on to the desk in the middle of the next room. A screen reader hears both.
        await page.keyboard.down("ArrowUp");
        await expect(room).toHaveText("Concierge. Opening soon.", { timeout: 30_000 });
        await page.keyboard.up("ArrowUp");
        expect(await page.evaluate(() => (window as unknown as FloorWindow).announced)).toEqual([
            "Concierge Rotunda.",
            "Concierge. Opening soon.",
        ]);
        expect(problems).toEqual([]);
    } finally {
        await stack.cleanup();
    }
});

test("the floor preview draws every room and leaves nothing behind", async ({ page }) => {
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
        await expect(page.locator("#gameStatus")).toHaveText(/Blackjack\. Press Enter to sit down\.$/);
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
        await page.reload();
        await expect(page.locator("#gameStatus")).toHaveText("Entrance. Press M for the floor map.", {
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

        await page.keyboard.press("j");
        await clickGuiControl(page, "confirmBetButton", { timeoutMs: 30_000 });
        const readScore = async () => (await readGuiControl(page, "playerScore")).text;
        await expect.poll(readScore, { timeout: 30_000 }).toBe("16");
        await page.reload();
        await expect.poll(readScore, { timeout: 60_000 }).toBe("16");
        expect(await activeCamera(page)).toBe("camera");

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
        // One table's lights, so the online table has gone.
        expect((await countSceneParts(page))[4]).toBe(lights + 2);
        await page.keyboard.press("q");
        await waitForGuiControl(page, "floorSitDownButton");
    } finally {
        await stack.cleanup();
    }
});
