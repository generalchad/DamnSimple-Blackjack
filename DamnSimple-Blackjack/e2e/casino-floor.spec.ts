import { Page, expect, test } from "@playwright/test";
import { LocalMultiplayerStack } from "./helpers/Harness";

/** Roughly one draw call each. A landscape phone has to keep up from the busiest spot on the floor. */
const MOST_MESHES_IN_VIEW = 130;

interface FloorWindow {
    casinoFloor?: {
        walker: {
            position: { x: number; z: number };
            heading: number;
            pitch: number;
            target: { x: number; z: number } | null;
            look(turn: number, tilt: number): void;
        };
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

test("a player walks the floor by key and by tap, and looks round by dragging", async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const stack = await LocalMultiplayerStack.start({ startServer: false, multiplayerUrl: "" });
    try {
        await openFloor(page, stack.clientUrl);
        const room = page.locator("#gameStatus");
        await expect(room).toHaveText("Entrance");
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

        // Holding a key walks on into the next room, which a screen reader hears.
        await page.keyboard.down("ArrowUp");
        await expect(room).toHaveText("Concierge Rotunda", { timeout: 30_000 });
        await page.keyboard.up("ArrowUp");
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
        const busiest = await page.evaluate(async () => {
            const scene = window.engine!.scenes[0] as unknown as SceneLike;
            const floor = (window as unknown as FloorWindow).casinoFloor!;
            const views: number[] = [];
            for (let turn = 0; turn < 4; turn++) {
                floor.walker.look(Math.PI / 2, 0);
                for (let frame = 0; frame < 2; frame++) {
                    await new Promise(requestAnimationFrame);
                }
                views.push(scene.getActiveMeshes().length);
            }
            return Math.max(...views);
        });
        expect(busiest).toBeGreaterThan(20);
        expect(busiest).toBeLessThan(MOST_MESHES_IN_VIEW);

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
