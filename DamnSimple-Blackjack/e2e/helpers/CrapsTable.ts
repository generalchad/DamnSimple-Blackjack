import { Page } from "@playwright/test";
import type { CrapsSpot } from "../../src/games/craps/BetSlip";
import { CRAPS_ZONES, DICE_BOX } from "../../src/scenes/craps/CrapsLayout";
import { findOnFelt } from "./Felt";

export interface Spot {
    readonly x: number;
    readonly y: number;
}

export const findSpot = (page: Page, id: CrapsSpot) =>
    findOnFelt(
        page,
        "crapsFelt",
        CRAPS_ZONES.find((zone) => zone.id === id)!,
    );

/** Where the dice wait for the player who stands before their box. */
export const findDice = (page: Page) => findOnFelt(page, "crapsFelt", DICE_BOX);

/** Where the two dice are over the felt, in scene units. */
export const readDice = (page: Page): Promise<{ x: number; y: number; z: number }[]> =>
    page.evaluate(() => {
        const scene = window.engine!.scenes[0] as unknown as {
            getMeshByName(name: string): { position: { x: number; y: number; z: number } };
        };
        return ["die0", "die1"].map((name) => {
            const { x, y, z } = scene.getMeshByName(name).position;
            return { x, y, z };
        });
    });

/** Moves on a line, as one quick flick. Waiting for each move would make it slow. */
export const line = (from: Spot, to: Spot, steps = 5): Spot[] =>
    Array.from({ length: steps }, (_, step) => ({
        x: from.x + ((to.x - from.x) * (step + 1)) / steps,
        y: from.y + ((to.y - from.y) * (step + 1)) / steps,
    }));

/** Moves a pressed mouse quickly away from the player and lets go. */
export async function flickMouse(page: Page, from: Spot): Promise<void> {
    const cdp = await page.context().newCDPSession(page);
    const mouse = (type: "mouseMoved" | "mouseReleased", { x, y }: Spot, buttons: number) =>
        cdp.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons, clickCount: 1 });
    const release = { x: from.x + 20, y: from.y - 260 };
    await Promise.all([
        ...line(from, release).map((spot) => mouse("mouseMoved", spot, 1)),
        mouse("mouseReleased", release, 0),
    ]);
}
