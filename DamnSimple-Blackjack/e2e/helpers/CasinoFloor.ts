import { Page, expect } from "@playwright/test";
import {
    clickGuiControl,
    GuiControlInfo,
    readGuiControl,
    waitForGameLoaded,
    waitForGuiControl,
    waitForGuiControlHidden,
} from "./BabylonGui";

/** Dealer hole, seat, dealer up, seat: a hard 16 against a 5, so the hand waits for the player. */
export const WAITING_HAND_SHOE = ["7h", "6s", "5d", "10c"];
const TABLE = "blackjack-1";

/** What a screen reader says first, to a player at the entrance. */
export const ENTRANCE_NEWS =
    "Elevator. Main Casino. Press E for the elevator. Play money only. No real gambling. Press M for the floor map.";
/** What it says to a player in front of a Blackjack table, with online play on. */
export const BLACKJACK_NEWS = /Blackjack\. .+ Press E to sit down, Q to join an open table or F for the rules\.$/;

export const DESKTOP = { width: 1440, height: 810 };
export const PHONE = { width: 844, height: 390 };
export const UI_SCALES = ["Small", "Normal", "Large", "ExtraLarge"];

export interface FloorWindow {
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
        layout: { stations: { id: string; kind: string; approach: { x: number; z: number }; heading: number }[] };
        dispose(): void;
    };
}

export interface SceneLike {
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

export const readWalker = (page: Page) =>
    page.evaluate(() => {
        const { position, heading, pitch, target } = (window as unknown as FloorWindow).casinoFloor!.walker;
        return { ...position, heading, pitch, isWalking: target !== null };
    });

/** Stands for a browser that never gives the mouse to a page, where players drag to look round and click to walk. */
export async function refuseMouseLook(page: Page): Promise<void> {
    await page.addInitScript(() => {
        Object.defineProperty(HTMLCanvasElement.prototype, "requestPointerLock", { value: undefined });
    });
}

/** Whether moving the mouse looks round. */
export const hasMouseLook = (page: Page) => page.evaluate(() => document.pointerLockElement !== null);

/** Opens the casino floor, by a link to one of its games if one is named. */
export async function openFloor(page: Page, clientUrl: string, game?: string): Promise<void> {
    await page.goto(`${clientUrl}/${game === undefined ? "" : `?game=${game}`}`);
    await waitForGameLoaded(page);
}

/** Opens the casino with the player already sitting at a solo Blackjack table, about to bet. */
export async function openSoloTable(page: Page, clientUrl: string): Promise<void> {
    await openFloor(page, clientUrl, "blackjack");
    await waitForGuiControl(page, "confirmBetButton", { timeoutMs: 60_000 });
}

/** Waits for the sign that a player in front of a table sees, whose Join Online shows if online play is on. */
export async function waitForTableSign(page: Page, hasJoinButton = true): Promise<void> {
    await waitForGuiControl(page, "floorSitDownButton", { timeoutMs: 60_000 });
    if (hasJoinButton) {
        await waitForGuiControl(page, "floorJoinOnlineButton");
    }
}

/** Stands the player in front of a table, back from it by some metres, and waits until they see it from there. */
export const standBefore = (page: Page, back = 0, table = TABLE) =>
    page.evaluate(
        async ([id, distance]) => {
            const { layout, walker } = (window as unknown as FloorWindow).casinoFloor!;
            const { approach, heading } = layout.stations.find((station) => station.id === id)!;
            walker.standAt({ x: approach.x, z: approach.z - distance }, heading);
            for (let frames = 0; frames < 2; frames++) {
                await new Promise((drawn) => requestAnimationFrame(drawn));
            }
            return approach;
        },
        [table, back] as const,
    );

/** Opens the casino with the player on their feet in front of a Blackjack table. */
export async function openBeforeTable(page: Page, clientUrl: string, hasJoinButton = true): Promise<void> {
    await openFloor(page, clientUrl);
    await standBefore(page);
    await waitForTableSign(page, hasJoinButton);
}

export const floorMap = (page: Page) => page.getByRole("dialog", { name: "Floor Map" });

/** Moves the keyboard on to a button of the map, as someone without a mouse would, and presses it. */
export async function pickByKeyboard(page: Page, name: string): Promise<void> {
    const wanted = floorMap(page).getByRole("button", { name, exact: false }).first();
    const isFocused = () => wanted.evaluate((button) => button === document.activeElement);
    for (let presses = 0; presses < 80 && !(await isFocused()); presses++) {
        await page.keyboard.press("Tab");
    }
    await expect(wanted).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(floorMap(page)).toHaveCount(0);
}

/** Picks a UI scale in Settings, and closes it again. */
export async function setUiScale(page: Page, scale: string): Promise<void> {
    await clickGuiControl(page, "settingsButton");
    await clickGuiControl(page, "displaySettingsTab");
    await clickGuiControl(page, `uiScale${scale}Button`);
    await clickGuiControl(page, "backButton");
    await waitForGuiControlHidden(page, "backButton");
}

export function overlap(a: GuiControlInfo, b: GuiControlInfo): boolean {
    return (
        Math.abs(a.centre!.x - b.centre!.x) < (a.size!.width + b.size!.width) / 2 &&
        Math.abs(a.centre!.y - b.centre!.y) < (a.size!.height + b.size!.height) / 2
    );
}

/** Checks that a game's buttons and the panels above it are on the screen, apart, and large enough to tap. */
export async function expectButtonsFit(
    page: Page,
    buttons: readonly string[],
    viewport: { width: number; height: number },
    panel = "fundsPanel",
): Promise<void> {
    const names = [...buttons, "floorMapButton", "settingsButton", panel];
    const found = await Promise.all(names.map((name) => readGuiControl(page, name)));
    found.forEach(({ centre, size }, index) => {
        const what = `${names[index]}, ${viewport.width} wide`;
        expect(Math.abs(centre!.x - viewport.width / 2) + size!.width / 2, what).toBeLessThanOrEqual(
            viewport.width / 2,
        );
        expect(centre!.y + size!.height / 2, what).toBeLessThanOrEqual(viewport.height);
        if (buttons.includes(names[index])) {
            expect(Math.round(size!.height), what).toBeGreaterThanOrEqual(43);
        }
        for (const other of found.slice(index + 1)) {
            expect(overlap(found[index], other), what).toBe(false);
        }
    });
}

export const activeCamera = (page: Page) =>
    page.evaluate(() => (window.engine!.scenes[0] as unknown as SceneLike).activeCamera.name);

export const countSceneParts = (page: Page) =>
    page.evaluate(() => {
        const scene = window.engine!.scenes[0] as unknown as SceneLike;
        const { meshes, transformNodes, materials, textures, lights, cameras } = scene;
        return [meshes, transformNodes, materials, textures, lights, cameras].map(({ length }) => length);
    });

/** Waits until the player is on their feet in front of the table, and nothing of the real one is left. */
export async function expectStandingAt(page: Page, approach: { x: number; z: number }, parts: number[]): Promise<void> {
    await waitForGuiControl(page, "floorSitDownButton");
    expect(await activeCamera(page)).toBe("floorCamera");
    expect(await readWalker(page)).toEqual({ ...approach, heading: 0, pitch: 0, isWalking: false });
    expect(await countSceneParts(page)).toEqual(parts);
}
