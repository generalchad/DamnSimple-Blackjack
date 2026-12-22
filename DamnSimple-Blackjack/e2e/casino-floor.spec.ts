import { expect, test } from "@playwright/test";
import { LocalMultiplayerStack } from "./helpers/Harness";

/** Roughly one draw call each. A landscape phone has to keep up from the busiest spot on the floor. */
const MOST_MESHES_IN_VIEW = 130;

interface FloorWindow {
    casinoFloor?: { dispose(): void };
}

interface SceneLike {
    meshes: { name: string }[];
    transformNodes: unknown[];
    materials: { name: string }[];
    defaultMaterial: unknown;
    textures: { name: string }[];
    lights: unknown[];
    cameras: unknown[];
    activeCamera: { rotation: { y: number } } | null;
    getActiveMeshes(): { length: number };
}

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
        await page.goto(`${stack.clientUrl}/?floor=1`);
        await expect(page.locator("#loadingIndicator")).toBeHidden({ timeout: 60_000 });

        const busiest = await page.evaluate(async () => {
            const scene = window.engine!.scenes[0] as unknown as SceneLike;
            const views: number[] = [];
            for (let turn = 0; turn < 4; turn++) {
                scene.activeCamera!.rotation.y = (turn * Math.PI) / 2;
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
