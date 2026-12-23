import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Locator, Page, expect, test } from "@playwright/test";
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
const onPlan = (page: Page, id: string) => page.locator(`[data-part][data-id="${id}"]`);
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

/** Runs a test against a dev server whose editor saves to a copy of the casino. */
async function withEditor(page: Page, run: (stack: LocalMultiplayerStack) => Promise<void>): Promise<void> {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    const stack = await LocalMultiplayerStack.start({
        startServer: false,
        multiplayerUrl: "",
        casinoMap: CASINO_MAP,
    });
    try {
        await openEditor(page, stack.clientUrl);
        await run(stack);
        expect(problems).toEqual([]);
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
