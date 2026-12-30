import { expect, Page } from "@playwright/test";
import type { FeltArea } from "../../src/scenes/components/FeltZoneLayout";
import { readGuiControl } from "./BabylonGui";
import { DESKTOP, expectButtonsFit, PHONE, setUiScale, UI_SCALES } from "./CasinoFloor";

const FELT_BUTTONS = [
    "chip5",
    "chip25",
    "chip100",
    "chip500",
    "betReadout",
    "clearButton",
    "playButton",
    "rulesButton",
    "leaveButton",
];

export const savedCents = (page: Page) =>
    page.evaluate(() => Math.round(Number(localStorage.getItem("damnSimpleBlackjack_funds") ?? "1000") * 100));

/**
 * Where points are on the screen, in CSS pixels.
 * @param nodeName The node that they are measured from, in scene units.
 */
export function onScreen(
    page: Page,
    nodeName: string,
    points: readonly { readonly x: number; readonly y: number; readonly z: number }[],
): Promise<{ x: number; y: number }[]> {
    return page.evaluate(
        ([name, wanted]) => {
            interface Matrix {
                readonly m: ArrayLike<number>;
            }
            const scene = window.engine!.scenes[0] as unknown as {
                getTransformNodeByName(name: string): { getWorldMatrix(): Matrix };
                getTransformMatrix(): Matrix;
            };
            const move = ([px, py, pz]: number[], { m }: Matrix): number[] => {
                const [tx, ty, tz, w] = [0, 1, 2, 3].map((i) => px * m[i] + py * m[4 + i] + pz * m[8 + i] + m[12 + i]);
                return [tx / w, ty / w, tz / w];
            };
            const node = scene.getTransformNodeByName(name);
            return wanted.map(({ x, y, z }) => {
                const [sx, sy] = move(move([x, y, z], node.getWorldMatrix()), scene.getTransformMatrix());
                return { x: ((sx + 1) / 2) * window.innerWidth, y: ((1 - sy) / 2) * window.innerHeight };
            });
        },
        [nodeName, points] as const,
    );
}

/**
 * Where a part of a felt is on the screen, and how large.
 * @param felt The node the table hangs from.
 */
export async function findOnFelt(page: Page, felt: string, { x, z, width, depth }: FeltArea) {
    const [from, to] = await onScreen(page, felt, [
        { x: x + width / 2, y: 0, z: z - depth / 2 },
        { x: x - width / 2, y: 0, z: z + depth / 2 },
    ]);
    return { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, width: to.x - from.x, height: to.y - from.y };
}

/** Checks the buttons and every betting spot on a computer and a phone, at each size a player can choose. */
export async function expectFeltFits(
    page: Page,
    felt: string,
    zones: readonly (FeltArea & { readonly id: string })[],
): Promise<void> {
    for (const viewport of [DESKTOP, PHONE]) {
        await page.setViewportSize(viewport);
        for (const scale of UI_SCALES) {
            await setUiScale(page, scale);
            await expectButtonsFit(page, FELT_BUTTONS, viewport);
            const top = Math.min(
                ...(await Promise.all(FELT_BUTTONS.map((name) => readGuiControl(page, name)))).map(
                    ({ centre, size }) => centre!.y - size!.height / 2,
                ),
            );
            for (const zone of zones) {
                const { x, y, width, height } = await findOnFelt(page, felt, zone);
                const what = `${zone.id} at ${scale}, ${viewport.width} wide`;
                expect(Math.min(width, height), what).toBeGreaterThanOrEqual(43);
                expect(Math.abs(x - viewport.width / 2) + width / 2, what).toBeLessThan(viewport.width / 2);
                expect(y + height / 2, what).toBeLessThanOrEqual(top);
            }
        }
    }
}
