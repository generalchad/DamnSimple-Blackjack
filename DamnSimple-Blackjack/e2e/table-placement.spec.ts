import { Page, expect, test } from "@playwright/test";
import { clickGuiControl, installGuiHooks, readGuiControl } from "./helpers/BabylonGui";
import { openBeforeTable, WAITING_HAND_SHOE } from "./helpers/CasinoFloor";
import { LocalMultiplayerStack } from "./helpers/Harness";

const SEAT_BADGE = "seatHudBadge_0";

interface TransformLike {
    position: { set(x: number, y: number, z: number): void };
    rotation: { y: number };
}

interface MeshLike {
    name: string;
    uniqueId: number;
    isVisible: boolean;
    parent: { name: string; parent: MeshLike["parent"] } | null;
    isEnabled(): boolean;
    computeWorldMatrix(force: boolean): { m: ArrayLike<number> };
    getBoundingInfo(): { boundingBox: { minimum: { x: number; y: number; z: number } } };
}

interface SceneLike {
    meshes: MeshLike[];
    getTransformMatrix(): { m: ArrayLike<number> };
    getTransformNodeByName(name: string): TransformLike;
}

/** Where a corner of every drawn mesh of the table lands on the screen, from -1 to 1 each way. */
const readScreenPositions = (page: Page): Promise<Record<string, [number, number]>> =>
    page.evaluate(async () => {
        // The view only follows a moved table once a frame is drawn, and one is between two animation frames.
        for (let i = 0; i < 2; i++) {
            await new Promise(requestAnimationFrame);
        }
        const scene = window.engine!.scenes[0] as unknown as SceneLike;
        const transform = (m: ArrayLike<number>, [x, y, z]: number[]) =>
            [0, 1, 2, 3].map((i) => x * m[i] + y * m[4 + i] + z * m[8 + i] + m[12 + i]);
        const view = scene.getTransformMatrix().m;
        const isOfTable = (node: MeshLike["parent"]): boolean =>
            node !== null && (node.name === "stationRoot" || isOfTable(node.parent));
        return Object.fromEntries(
            scene.meshes
                .filter((mesh) => mesh.isEnabled() && mesh.isVisible && isOfTable(mesh.parent))
                .map((mesh) => {
                    const { x, y, z } = mesh.getBoundingInfo().boundingBox.minimum;
                    const [sx, sy, , w] = transform(view, transform(mesh.computeWorldMatrix(true).m, [x, y, z]));
                    return [`${mesh.name}#${mesh.uniqueId}`, [sx / w, sy / w] as [number, number]];
                }),
        );
    });

/** Waits until the cards have stopped moving. */
async function readRestingPositions(page: Page): Promise<Record<string, [number, number]>> {
    let last = await readScreenPositions(page);
    await expect
        .poll(
            async () => {
                const before = last;
                last = await readScreenPositions(page);
                return JSON.stringify(last) === JSON.stringify(before);
            },
            { intervals: [500], timeout: 20_000 },
        )
        .toBe(true);
    return last;
}

test("a table looks the same to its player wherever it stands", async ({ page }) => {
    const stack = await LocalMultiplayerStack.start({ shoeCards: WAITING_HAND_SHOE });
    try {
        await installGuiHooks(page.context());
        await openBeforeTable(page, stack.clientUrl);
        await clickGuiControl(page, "floorJoinOnlineButton");
        await clickGuiControl(page, "confirmBetButton", { timeoutMs: 30_000 });
        await expect.poll(async () => (await readGuiControl(page, "playerScore")).text, { timeout: 30_000 }).toBe("16");

        const home = await readRestingPositions(page);
        const homeBadge = (await readGuiControl(page, SEAT_BADGE)).centre!;
        expect(Object.keys(home).filter((name) => name.startsWith("card_"))).toHaveLength(4);

        await page.evaluate(() => {
            const scene = window.engine!.scenes[0] as unknown as SceneLike;
            const table = scene.getTransformNodeByName("stationRoot");
            table.position.set(-57.2, 4.42, 62.4);
            table.rotation.y = 2.3;
        });

        const moved = await readRestingPositions(page);
        const movedBadge = (await readGuiControl(page, SEAT_BADGE)).centre!;
        expect(Object.keys(moved)).toEqual(Object.keys(home));
        for (const [name, [x, y]] of Object.entries(home)) {
            expect(Math.hypot(moved[name][0] - x, moved[name][1] - y), name).toBeLessThan(1e-3);
        }
        expect(Math.hypot(movedBadge.x - homeBadge.x, movedBadge.y - homeBadge.y)).toBeLessThan(1);
    } finally {
        await stack.cleanup();
    }
});
