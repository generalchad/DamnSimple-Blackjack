import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Locator, Page, expect, test } from "@playwright/test";
import { readCasinoMap } from "../src/casino/floor/CasinoMap";
import { buildFloorLayout, FloorLayout } from "../src/casino/floor/FloorLayout";
import { FloorWalker } from "../src/casino/floor/FloorWalker";
import { checkCasinoMap } from "../src/casino/floor/MapChecker";
import { LocalMultiplayerStack } from "./helpers/Harness";

const CASINO_MAP = readFileSync(join(__dirname, "../src/casino/floor/casino-map.json"), "utf8");
const TABLE = "blackjack-1";

interface EditorWindow {
    mapEditor?: {
        session: { map: { stations: { id: string; x: number; z: number }[] }; selection: { id: string } | null };
        view: { scene: { getMeshByName(name: string): unknown } };
    };
}

const editorText = (page: Page) => page.locator(".casino-editor footer");
/** A part of the map on the plan. */
const partOnPlan = (page: Page, part: object) => page.locator(`[data-part='${JSON.stringify(part)}']`);
const onPlan = (page: Page, id: string) => partOnPlan(page, { kind: "station", id });
const chosenName = (page: Page) => page.locator(".casino-editor .chosen");
const problems = (page: Page) => page.getByRole("region", { name: "Problems" });
const setting = (page: Page, name: string) => page.getByRole("spinbutton", { name });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** Where a station is in some map text. */
function placeIn(text: string, id = TABLE): { x: number; z: number } {
    const { stations } = JSON.parse(text) as { stations: { id: string; x: number; z: number }[] };
    const { x, z } = stations.find((station) => station.id === id)!;
    return { x, z };
}

const placeInEditor = (page: Page) =>
    page.evaluate((id) => {
        const { stations } = (window as unknown as EditorWindow).mapEditor!.session.map;
        const { x, z } = stations.find((station) => station.id === id)!;
        return { x, z };
    }, TABLE);

const chosen = (page: Page) =>
    page.evaluate(() => (window as unknown as EditorWindow).mapEditor!.session.selection?.id ?? null);

async function openEditor(page: Page, clientUrl: string): Promise<void> {
    await page.goto(`${clientUrl}/?editor=1`);
    await expect(page.locator("#loadingIndicator")).toBeHidden({ timeout: 60_000 });
}

async function dragBy(page: Page, target: Locator, right: number, down: number): Promise<void> {
    const box = (await target.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + right, y + down, { steps: 4 });
    await page.mouse.up();
}

/** Where a place on the map is on the screen. */
const onScreen = (page: Page, x: number, z: number) =>
    page.evaluate(
        ([east, north]) => {
            const { a, d, e, f } = document.querySelector<SVGGElement>(".casino-editor svg > g")!.getScreenCTM()!;
            return [a * east + e, d * north + f] as const;
        },
        [x, z] as const,
    );

async function clickPlan(page: Page, x: number, z: number): Promise<void> {
    await page.mouse.click(...(await onScreen(page, x, z)));
}

async function dragOnPlan(page: Page, from: [number, number], to: [number, number]): Promise<void> {
    await page.mouse.move(...(await onScreen(page, ...from)));
    await page.mouse.down();
    await page.mouse.move(...(await onScreen(page, ...to)), { steps: 4 });
    await page.mouse.up();
}

/** Walks a player from the entrance to a station. Returns how far from it they end up. */
function walkToStation(layout: FloorLayout, id: string): number {
    const { point, heading } = layout.stations
        .filter((station) => station.id === id)
        .map(({ approach, heading: facing }) => ({ point: approach, heading: facing }))[0];
    const walker = new FloorWalker(layout);
    walker.walkTo({ point, heading });
    for (let step = 0; walker.target !== null && step < 6000; step++) {
        walker.step(1 / 60, { forward: 0, sideways: 0, turn: 0, isRunning: false });
    }
    return Math.hypot(walker.position.x - point.x, walker.position.z - point.z);
}

/** Runs a test against a dev server whose editor saves to a copy of the casino. */
async function withEditor(page: Page, run: (stack: LocalMultiplayerStack) => Promise<void>): Promise<void> {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const stack = await LocalMultiplayerStack.start({
        startServer: false,
        multiplayerUrl: "",
        casinoMap: CASINO_MAP,
    });
    try {
        await openEditor(page, stack.clientUrl);
        await run(stack);
        expect(errors).toEqual([]);
    } finally {
        await stack.cleanup();
    }
}

test("a table moved on the plan can be undone, saved, and found again", async ({ page }) => {
    await withEditor(page, async ({ clientUrl, mapPath }) => {
        const before = placeIn(CASINO_MAP);
        await expect(button(page, "Save")).toBeDisabled();
        await dragBy(page, onPlan(page, TABLE).locator("path").first(), 0, 40);
        const after = await placeInEditor(page);
        expect(after.x).toBeCloseTo(before.x, 1);
        expect(after.z).toBeLessThan(before.z - 1);
        await expect(editorText(page)).toContainText("Unsaved changes");

        await button(page, "Undo").click();
        expect(await placeInEditor(page)).toEqual(before);
        await expect(button(page, "Save")).toBeDisabled();
        await page.keyboard.press("Control+y");
        expect(await placeInEditor(page)).toEqual(after);

        // Nothing is lost if the page closes before saving.
        expect(readFileSync(mapPath, "utf8")).toBe(CASINO_MAP);
        await openEditor(page, clientUrl);
        expect(await placeInEditor(page)).toEqual(after);
        await expect(editorText(page)).toContainText("from last time");

        await page.keyboard.press("Control+s");
        await expect(editorText(page)).toContainText("Everything is saved.");
        const saved = readFileSync(mapPath, "utf8");
        expect(placeIn(saved)).toEqual(after);
        // Only the table's own line is different, so a change is easy to review.
        const lines = CASINO_MAP.split("\n");
        expect(saved.split("\n").filter((line, index) => line !== lines[index])).toHaveLength(1);

        await openEditor(page, clientUrl);
        expect(await placeInEditor(page)).toEqual(after);
        await expect(button(page, "Undo")).toBeDisabled();
    });
});

test("both views share what is chosen, and it can be moved by key and in 3D", async ({ page }) => {
    await withEditor(page, async () => {
        const table = onPlan(page, TABLE);
        await table.focus();
        expect(await chosen(page)).toBe(TABLE);
        const before = await placeInEditor(page);
        await page.keyboard.press("ArrowDown");
        await page.keyboard.press("Shift+ArrowDown");
        expect((await placeInEditor(page)).z).toBeCloseTo(before.z - 1.1, 5);
        // A run of nudges is one step.
        await page.keyboard.press("Control+z");
        expect(await placeInEditor(page)).toEqual(before);

        await button(page, "Go to It").click();
        await expect
            .poll(() =>
                page.evaluate(
                    () => (window as unknown as EditorWindow).mapEditor!.view.scene.getMeshByName("chosen") !== null,
                ),
            )
            .toBe(true);
        await page.keyboard.press("Escape");
        await page.locator("#renderCanvas").press("Escape");
        expect(await chosen(page)).toBeNull();
        await expect(table).toHaveAttribute("aria-pressed", "false");

        const canvas = (await page.locator("#renderCanvas").boundingBox())!;
        await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height * 0.7);
        expect(await chosen(page)).toBe(TABLE);
        await expect(table).toHaveAttribute("aria-pressed", "true");

        const spot = [canvas.x + canvas.width / 2, canvas.y + canvas.height * 0.7] as const;
        await page.mouse.move(...spot);
        await page.mouse.down();
        await page.mouse.move(spot[0] + 80, spot[1], { steps: 4 });
        await page.keyboard.press("Escape");
        await page.mouse.up();
        expect(await placeInEditor(page)).toEqual(before);
        await dragBy(page, page.locator("#renderCanvas"), 80, 0);
        const after = await placeInEditor(page);
        expect(after.x).toBeGreaterThan(before.x);
        expect(after.z).toBeCloseTo(before.z, 1);
    });
});

test("saving asks before it replaces a file that someone else changed", async ({ page }) => {
    await withEditor(page, async ({ mapPath }) => {
        const line = `"id": "holdem-1", "kind": "holdem", "x": 4.5`;
        expect(CASINO_MAP).toContain(line);
        const theirs = CASINO_MAP.replace(line, line.replace("4.5", "4.6"));
        writeFileSync(mapPath, theirs);
        await onPlan(page, TABLE).press("ArrowDown");
        const mine = await placeInEditor(page);

        await button(page, "Save").click();
        await button(page, "Do Not Save").click();
        expect(readFileSync(mapPath, "utf8")).toBe(theirs);
        await expect(editorText(page)).toContainText("Unsaved changes");

        await button(page, "Save").click();
        await button(page, "Open Their Version").click();
        await expect(editorText(page)).toContainText("Everything is saved.");
        expect(await placeInEditor(page)).toEqual(placeIn(CASINO_MAP));

        await button(page, "Undo").click();
        expect(await placeInEditor(page)).toEqual(mine);
        writeFileSync(mapPath, CASINO_MAP);
        await button(page, "Save").click();
        await button(page, "Replace It With Mine").click();
        await expect(editorText(page)).toContainText("Everything is saved.");
        expect(placeIn(readFileSync(mapPath, "utf8"))).toEqual(mine);
    });
});

test("a new round room gets a doorway and a Blackjack table that a player can walk to", async ({ page }) => {
    await withEditor(page, async ({ mapPath }) => {
        await expect(problems(page)).toContainText("Nothing is wrong");
        // Space beside the dice lounge, whose east wall is at x = 20.
        await page.mouse.move(...(await onScreen(page, 0, 0)));
        await page.mouse.wheel(0, 300);

        await button(page, "Round Room").click();
        await dragOnPlan(page, [24, 0], [29, 0]);
        await expect(chosenName(page)).toHaveText("Room 1");
        await expect(problems(page)).toContainText("cannot be walked to");

        await button(page, "Doorway").click();
        await clickPlan(page, 20, 0);
        // One more room may be slow to draw, which the editor only points out.
        await expect(problems(page)).not.toContainText("to fix");

        await page.getByRole("combobox", { name: "Add a table or machine" }).selectOption("blackjack");
        await clickPlan(page, 25, 1);
        await expect(chosenName(page)).toContainText("Blackjack (blackjack-3)");
        await setting(page, "Facing").fill("90");
        await setting(page, "Facing").press("Enter");
        await expect(problems(page)).not.toContainText("to fix");

        await page.keyboard.press("Control+s");
        await expect(editorText(page)).toContainText("Everything is saved.");
        const saved = readCasinoMap(JSON.parse(readFileSync(mapPath, "utf8")));
        expect(checkCasinoMap(saved).filter(({ mustFix }) => mustFix)).toEqual([]);
        expect(saved.stations.at(-1)).toMatchObject({ kind: "blackjack", heading: 90 });
        expect(walkToStation(buildFloorLayout(saved), "blackjack-3")).toBeLessThan(0.05);
    });
});

test("a room's walls can be shaped by hand and by number, and each problem can be found", async ({ page }) => {
    await withEditor(page, async () => {
        const text = () =>
            page.evaluate(() => JSON.stringify((window as unknown as EditorWindow).mapEditor!.session.map));
        const before = await text();
        await clickPlan(page, 14, 5);
        await expect(chosenName(page)).toHaveText("Dice & Wheel Lounge");

        // Dragging a wall moves it, and Escape puts it back.
        const [x, y] = await onScreen(page, 20, 3);
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 60, y, { steps: 4 });
        expect(await text()).not.toBe(before);
        await page.keyboard.press("Escape");
        await page.mouse.up();
        expect(await text()).toBe(before);
        await dragOnPlan(page, [20, 3], [22, 3]);
        await expect(chosenName(page)).toHaveText(/^Side \d of Dice & Wheel Lounge$/);
        await expect(setting(page, "Length")).toHaveValue("12");

        await setting(page, "Bend").fill("2");
        await setting(page, "Bend").press("Enter");
        expect(await text()).toContain('"bend":2}');
        await expect(problems(page)).toContainText("Nothing is wrong");
        // A side bends to a half circle at most.
        await setting(page, "Bend").fill("99");
        await setting(page, "Bend").press("Enter");
        await expect(setting(page, "Bend")).toHaveValue("6");
        await setting(page, "Length").fill("0");
        await setting(page, "Length").press("Enter");
        await expect(editorText(page)).toContainText("does not work");
        await expect(setting(page, "Length")).toHaveValue("12");
        await button(page, "Straighten").click();
        await button(page, "Split").click();
        await expect(problems(page)).toContainText("Nothing is wrong");

        // Without its first doorway, nobody gets past the entrance.
        const eyes = page.locator(".casino-editor .eyes");
        const lookedFrom = await eyes.getAttribute("transform");
        await page.locator(".casino-editor .doorway").first().focus();
        const doorway = await chosenName(page).textContent();
        await page.keyboard.press("Delete");
        await expect(chosenName(page)).not.toHaveText(doorway!);
        const problem = problems(page).getByRole("button").first();
        await expect(problem).toContainText("cannot be walked to");
        await problem.click();
        await expect(eyes).not.toHaveAttribute("transform", lookedFrom!);
        await button(page, "Undo").click();
        await expect(problems(page)).toContainText("Nothing is wrong");
    });
});

test("a room's colours show at once in 3D, can be copied, and are still there after a save", async ({ page }) => {
    await withEditor(page, async ({ clientUrl, mapPath }) => {
        const lookIn = (text: string, id: string) => readCasinoMap(JSON.parse(text)).dressing.looks[id];
        const hasTexture = (name: string) =>
            page.evaluate(
                (wanted) =>
                    (
                        window as unknown as {
                            mapEditor: { view: { scene: { textures: { name: string }[] } } };
                        }
                    ).mapEditor.view.scene.textures.some((texture) => texture.name === wanted),
                name,
            );
        const choice = (name: string) => page.getByRole("combobox", { name });
        await clickPlan(page, 14, 5);
        await expect(chosenName(page)).toHaveText("Dice & Wheel Lounge");
        await expect(choice("Colour Scheme")).toHaveValue("Dice Blue");

        await choice("Colour Scheme").selectOption("Poker Rust");
        await choice("Wallpaper").selectOption("diamonds");
        await expect.poll(() => hasTexture("wallpaper-diamonds-#6A2418-#A04A2A")).toBe(true);
        await expect.poll(() => hasTexture("ceiling-googie-#280D08-#562716")).toBe(true);

        // By keyboard: open the sheet, take the first colour, and stay on the same room.
        const neon = page.getByRole("button", { name: /^Neon, / });
        await neon.press("Enter");
        const sheet = page.getByRole("group", { name: "Neon colours" });
        await expect(sheet).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(sheet).toBeHidden();
        await expect(chosenName(page)).toHaveText("Dice & Wheel Lounge");
        await neon.click();
        await sheet.getByRole("button", { name: "Sign Blue" }).click();
        await expect(neon).toHaveAccessibleName("Neon, #1E5BB8");
        await expect(choice("Colour Scheme")).toHaveValue("");
        await expect(problems(page)).toContainText("signs look unlit");
        await neon.click();
        await sheet.getByLabel("Any colour").fill("#ff00aa");
        await expect(neon).toHaveAccessibleName("Neon, #FF00AA");
        await expect(problems(page)).toContainText("Nothing is wrong");
        await page.keyboard.press("Escape");

        await clickPlan(page, 0, -4.5);
        await expect(chosenName(page)).not.toHaveText("Dice & Wheel Lounge");
        await choice("Copy Look From").selectOption({ label: "Dice & Wheel Lounge" });
        await expect(neon).toHaveAccessibleName("Neon, #FF00AA");
        await page.keyboard.press("Control+s");
        await expect(editorText(page)).toContainText("Everything is saved.");
        const saved = readFileSync(mapPath, "utf8");
        expect(lookIn(saved, "dice-lounge")).toMatchObject({ wallpaper: "diamonds", wall: "#6A2418", neon: "#FF00AA" });
        const copies = Object.values(readCasinoMap(JSON.parse(saved)).dressing.looks).filter(
            ({ neon: color }) => color === "#FF00AA",
        );
        expect(copies).toHaveLength(2);

        await openEditor(page, clientUrl);
        await clickPlan(page, 14, 5);
        await expect(choice("Wallpaper")).toHaveValue("diamonds");
        await expect.poll(() => hasTexture("wallpaper-diamonds-#6A2418-#A04A2A")).toBe(true);
    });
});
