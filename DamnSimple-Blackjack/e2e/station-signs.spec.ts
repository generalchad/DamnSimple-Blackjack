import { expect, Page, test } from "@playwright/test";
import { CASINO_LEVELS } from "../src/casino/floor/CasinoBuilding";
import { CASINO_FLOOR } from "../src/casino/floor/CasinoFloor";
import { STATION_KINDS, StationKindId } from "../src/casino/floor/StationKinds";
import { describeHouseRules } from "../src/game/rules/HouseRulesText";
import { DEFAULT_RULES_CONFIG } from "../src/game/rules/RulesConfig";
import { clickGuiControl, installGuiHooks, readGuiControl, waitForGuiControl } from "./helpers/BabylonGui";
import {
    DESKTOP,
    FloorWindow,
    openFloor,
    overlap,
    PHONE,
    readWalker,
    setUiScale,
    UI_SCALES,
} from "./helpers/CasinoFloor";
import { LocalMultiplayerStack } from "./helpers/Harness";

const KINDS = Object.keys(STATION_KINDS) as StationKindId[];
const BUTTONS = ["floorSitDownButton", "floorJoinOnlineButton", "floorRulesButton"];

interface TextNode {
    _currentMeasure: { width: number; height: number };
    computeExpectedHeight(): number;
}

const rulesOf = (page: Page, game: string) => page.getByRole("dialog", { name: `${game} Rules` });

/** Stands the player at a station of some kind, and waits for its sign. */
async function standAtKind(page: Page, kind: StationKindId): Promise<void> {
    await page.evaluate((wanted) => {
        const { layout, walker } = (window as unknown as FloorWindow).casinoFloor!;
        const { approach, heading } = layout.stations.find((station) => station.kind === wanted)!;
        walker.standAt(approach, heading);
    }, kind);
    await expect.poll(async () => (await readGuiControl(page, "stationName")).text).toBe(STATION_KINDS[kind].name);
    await waitForGuiControl(page, "stationDescription", { enabled: false });
}

/** The room that a sign's words need and have, in the same pixels. */
const measureDescription = (page: Page) =>
    page.evaluate(() => {
        type Panel = { getControlByName?(name: string): TextNode | null };
        const hud = window.engine!.scenes[0].textures.find((texture) => "rootContainer" in (texture as object));
        const words = (hud as Panel).getControlByName!("stationDescription")!;
        return { needed: words.computeExpectedHeight(), given: words._currentMeasure.height };
    });

let stack: LocalMultiplayerStack;
let problems: string[];

test.beforeEach(async ({ page }) => {
    test.setTimeout(180_000);
    problems = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await installGuiHooks(page.context());
    // Nothing answers there, but the signs offer an open table.
    stack = await LocalMultiplayerStack.start({ startServer: false, multiplayerUrl: "http://127.0.0.1:9" });
    await openFloor(page, stack.clientUrl);
});

test.afterEach(async () => {
    await stack.cleanup();
    expect(problems).toEqual([]);
});

test("a player reads a game's rules by keyboard and by tap", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await standAtKind(page, "blackjack");
    await expect(page.locator("#gameStatus")).toHaveText(
        /Press Enter to sit down, J to join an open table or R for the rules\.$/,
    );
    const rules = rulesOf(page, "Blackjack");
    await page.keyboard.press("r");
    for (const rule of describeHouseRules(DEFAULT_RULES_CONFIG)) {
        await expect(rules).toContainText(rule);
    }

    // The arrow keys scroll the rules, and nobody walks off meanwhile.
    const before = await readWalker(page);
    const scrolled = () => rules.getByRole("region").evaluate(({ scrollTop }) => scrollTop);
    expect(await scrolled()).toBe(0);
    await page.keyboard.press("End");
    await expect.poll(scrolled).toBeGreaterThan(0);
    await page.keyboard.press("ArrowUp");
    expect(await readWalker(page)).toEqual(before);
    await page.keyboard.press("r");
    await expect(rules).toHaveCount(0);

    await clickGuiControl(page, "floorRulesButton");
    await expect(rules).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(rules).toHaveCount(0);
    await clickGuiControl(page, "floorRulesButton");
    await rules.getByRole("button", { name: "Close the rules" }).click();
    await expect(rules).toHaveCount(0);
    await page.keyboard.down("s");
    await expect.poll(async () => (await readWalker(page)).z).not.toBe(before.z);
    await page.keyboard.up("s");
});

test("a game that is not ready says Coming Soon, and still has its rules", async ({ page }) => {
    await standAtKind(page, "sic-bo");
    await expect(page.locator("#gameStatus")).toHaveText(/Sic Bo\. Coming Soon\. .+ Press R for the rules\.$/);
    const barrier = await waitForGuiControl(page, "comingSoonBarrier", { enabled: false });
    expect(barrier.hitTestVisible).toBe(false);
    expect((await readGuiControl(page, "floorSitDownButton")).found).toBe(false);
    expect((await readGuiControl(page, "floorJoinOnlineButton")).found).toBe(false);
    await page.keyboard.press("Enter");
    await page.keyboard.press("j");
    expect((await readGuiControl(page, "stationName")).text).toBe("Sic Bo");
    await page.keyboard.press("r");
    await expect(rulesOf(page, "Sic Bo")).toBeVisible();
    await page.keyboard.press("r");

    await standAtKind(page, "concierge");
    await waitForGuiControl(page, "floorSitDownButton");
    expect((await readGuiControl(page, "comingSoonBarrier")).found).toBe(false);
    expect((await readGuiControl(page, "floorRulesButton")).found).toBe(false);
});

const FLOORS = [
    ["main floor", CASINO_FLOOR, undefined],
    // A link to a game leads to its floor.
    ["floor of The Alley", CASINO_LEVELS[1].layout, "carrom"],
] as const;

test("every game stands on a floor whose signs are checked here", () => {
    const seen = FLOORS.flatMap(([, { stations }]) => stations.map(({ kind }) => kind));
    expect([...new Set(seen)].sort()).toEqual([...KINDS].sort());
});

for (const [name, { stations }, game] of FLOORS) {
    test(`every sign on the ${name} fits its words`, async ({ page }) => {
        if (game !== undefined) {
            await openFloor(page, stack.clientUrl, game);
        }
        const kinds = KINDS.filter((kind) => stations.some((station) => station.kind === kind));
        for (const [viewport, scale] of [
            [DESKTOP, "Small"],
            [PHONE, "ExtraLarge"],
        ] as const) {
            await page.setViewportSize(viewport);
            await setUiScale(page, scale);
            for (const kind of kinds) {
                await standAtKind(page, kind);
                const { needed, given } = await measureDescription(page);
                expect(needed, `${kind} at ${scale}`).toBeLessThanOrEqual(given);
            }
        }
    });
}

test("a sign's buttons are clear and easy to tap", async ({ page }) => {
    await standAtKind(page, "blackjack");
    for (const viewport of [DESKTOP, PHONE]) {
        await page.setViewportSize(viewport);
        for (const scale of UI_SCALES) {
            const where = `${scale} at ${viewport.width}x${viewport.height}`;
            await setUiScale(page, scale);
            const sign = await waitForGuiControl(page, "stationSign", { enabled: false });
            for (const corner of ["settingsButton", "floorMapButton"]) {
                expect(overlap(sign, await waitForGuiControl(page, corner)), `${corner}, ${where}`).toBe(false);
            }
            const buttons = [];
            for (const name of BUTTONS) {
                buttons.push(await waitForGuiControl(page, name));
            }
            expect(overlap(buttons[0], buttons[1]) || overlap(buttons[1], buttons[2]), where).toBe(false);
            expect(Math.min(...buttons.map(({ size }) => size!.height)), where).toBeGreaterThanOrEqual(32);
        }
    }
});
