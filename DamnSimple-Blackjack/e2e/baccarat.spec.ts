import { expect, Page, test } from "@playwright/test";
import type { BaccaratBet } from "../src/games/baccarat/rules/BaccaratBets";
import { BACCARAT_ZONES } from "../src/scenes/baccarat/BaccaratLayout";
import { HOLD_MS } from "../src/ui/PressGesture";
import {
    clickGuiControl,
    installGuiHooks,
    readGuiControl,
    waitForGuiControl,
    waitForGuiControlHidden,
} from "./helpers/BabylonGui";
import {
    activeCamera,
    countSceneParts,
    DESKTOP,
    expectButtonsFit,
    openFloor,
    PHONE,
    setUiScale,
    UI_SCALES,
} from "./helpers/CasinoFloor";
import { LocalMultiplayerStack } from "./helpers/Harness";

const CONTROLS = [
    "chip5",
    "chip25",
    "chip100",
    "chip500",
    "betReadout",
    "clearButton",
    "dealButton",
    "baccaratRulesButton",
    "leaveButton",
];
/** Banker wins 7 to 6 against a pair of eights, and then Player's third card makes it a tie at 4. */
const COUPS = ["8h", "Kc", "8s", "7d", "2h", "Kd", "3c", "4s", "9h"];

let stack: LocalMultiplayerStack;

test.beforeEach(async ({ context }) => {
    await installGuiHooks(context);
    stack = await LocalMultiplayerStack.start({ startServer: false, multiplayerUrl: "" });
});

test.afterEach(() => stack.cleanup());

/** Leaves a table in the save with these cards next in its shoe. Call it before the page opens. */
const stackShoe = (page: Page) =>
    page.addInitScript((coups) => {
        if (localStorage.getItem("dsCasino_round_baccarat") === null) {
            const shoe = [...coups, ...Array.from({ length: 40 }, () => "Ks")];
            localStorage.setItem("dsCasino_round_baccarat", JSON.stringify({ shoe, winners: [], lastRound: null }));
        }
    }, COUPS);

const savedCents = (page: Page) =>
    page.evaluate(() => Math.round(Number(localStorage.getItem("damnSimpleBlackjack_funds") ?? "1000") * 100));

const textOf = async (page: Page, name: string) => (await readGuiControl(page, name)).text;

async function sitDown(page: Page): Promise<void> {
    await openFloor(page, stack.clientUrl, "baccarat");
    await waitForGuiControl(page, "leaveButton");
    expect(await activeCamera(page)).toBe("baccaratCamera");
}

/** Where a betting spot is on the screen, and how large. */
async function findSpot(page: Page, id: BaccaratBet) {
    const { x, z, width, depth } = BACCARAT_ZONES.find((zone) => zone.id === id)!;
    const corners = [
        [x + width / 2, z - depth / 2],
        [x - width / 2, z + depth / 2],
    ];
    const [from, to] = await page.evaluate((points) => {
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
        const felt = scene.getTransformNodeByName("baccaratFelt").getWorldMatrix();
        return points.map(([px, pz]) => {
            const [sx, sy] = move(move([px, 0, pz], felt), scene.getTransformMatrix());
            return { x: ((sx + 1) / 2) * window.innerWidth, y: ((1 - sy) / 2) * window.innerHeight };
        });
    }, corners);
    return { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, width: to.x - from.x, height: to.y - from.y };
}

test("a player bets, deals and hurries the cards, and a reload neither loses nor repeats a coup", async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await stackShoe(page);
    const status = page.locator("#gameStatus");
    await sitDown(page);
    await expect(status).toHaveText(/^Baccarat\. Funds \$1000\. Choose a chip/);

    await page.keyboard.press("ArrowRight");
    await expect(status).toHaveText("Banker. Pays 1 to 1, less 5%. No bet.");
    await page.keyboard.press("2");
    await page.keyboard.press("Space");
    await expect(status).toHaveText("Banker $25. Total $25.");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowUp");
    await expect(status).toHaveText("Player Pair. Pays 11 to 1. No bet.");
    await page.keyboard.press("1");
    await page.keyboard.press("Space");
    await expect(status).toHaveText("Player Pair $5. Total $30.");
    expect(await savedCents(page)).toBe(100_000);

    // The win is in the save before the first card moves, and on the screen after the last one turns.
    await page.keyboard.press("Enter");
    expect(await textOf(page, "dealButton")).toBe("Hurry");
    expect(await textOf(page, "fundsText")).toBe("$970");
    expect(await savedCents(page)).toBe(107_875);
    await page.keyboard.press("Enter");
    await expect(status).toHaveText("Banker wins, 7 to 6. You win $78.75! Funds $1078.75.", { timeout: 60_000 });
    expect(await textOf(page, "winText")).toBe("$78.75");
    expect(await savedCents(page)).toBe(107_875);

    // Reloading in the middle of a coup shows how it went, and does not play it again.
    await expect(async () => {
        await clickGuiControl(page, "dealButton");
        expect(await savedCents(page)).toBe(107_375);
    }).toPass();
    await page.reload();
    await waitForGuiControl(page, "leaveButton");
    await expect(status).toHaveText(/^Baccarat\. Tie, 4 all\. You lose \$5\. Funds \$1073\.75\./);
    expect(await savedCents(page)).toBe(107_375);
    expect(await textOf(page, "betText")).toBe("Bet $30");
    await clickGuiControl(page, "clearButton");
    await expect(status).toHaveText("Place your bets. Funds $1073.75.");
    expect(await textOf(page, "betText")).toBe("Bet $0");
    expect(problems).toEqual([]);
});

test("a tap on a spot adds the chosen chip, a hold or right-click takes it back, and leaving cleans up", async ({
    page,
}) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await stackShoe(page);
    const status = page.locator("#gameStatus");
    await sitDown(page);
    await clickGuiControl(page, "leaveButton");
    await waitForGuiControl(page, "floorSitDownButton");
    const parts = await countSceneParts(page);
    await page.keyboard.press("Enter");
    await waitForGuiControl(page, "leaveButton");

    for (const { id } of BACCARAT_ZONES) {
        const { x, y } = await findSpot(page, id);
        await page.mouse.click(x, y);
    }
    await expect(status).toHaveText("Banker $5. Total $25.");
    const player = await findSpot(page, "player");
    await clickGuiControl(page, "chip100");
    await expect(status).toHaveText("$100 chip.");
    await page.mouse.click(player.x, player.y);
    await expect(status).toHaveText("Player $105. Total $125.");
    await page.mouse.click(player.x, player.y, { button: "right" });
    await expect(status).toHaveText("Player $5. Total $25.");
    await page.mouse.move(player.x, player.y);
    await page.mouse.down();
    await page.waitForTimeout(HOLD_MS + 200);
    await expect(status).toHaveText("Player $0. Total $20.");
    await page.mouse.up();
    await expect(status).toHaveText("Player $0. Total $20.");

    // Between spots there is nothing to bet on.
    const { width } = player;
    await page.mouse.click(player.x - width / 2 - 4, player.y + player.height / 2 + 8);
    await expect(status).toHaveText("Player $0. Total $20.");

    // The rules open over the table and take its keys.
    await page.keyboard.press("r");
    await expect(page.getByRole("dialog", { name: "Baccarat Rules" })).toBeVisible();
    await page.keyboard.press("r");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Without motion the cards are simply there. Tie and Banker Pair lose, and the other two win.
    await clickGuiControl(page, "dealButton");
    await expect(status).toHaveText("Banker wins, 7 to 6. You win $49.75! Funds $1049.75.");
    // The first tap clears the table, and only the next one bets.
    await expect(async () => {
        await page.mouse.click(player.x, player.y);
        expect(await textOf(page, "betText")).toBe("Bet $0");
    }).toPass();
    await page.mouse.click(player.x, player.y);
    await expect(status).toHaveText("Player $100. Total $100.");

    await clickGuiControl(page, "leaveButton");
    await waitForGuiControlHidden(page, "dealButton");
    await waitForGuiControl(page, "floorSitDownButton");
    expect(await countSceneParts(page)).toEqual(parts);
    expect(await savedCents(page)).toBe(104_975);
});

test("the buttons and the betting spots fit every screen and are large enough to tap", async ({ page }) => {
    test.setTimeout(240_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize(DESKTOP);
    await sitDown(page);
    for (const viewport of [DESKTOP, PHONE]) {
        await page.setViewportSize(viewport);
        for (const scale of UI_SCALES) {
            await setUiScale(page, scale);
            await expectButtonsFit(page, CONTROLS, viewport);
            const top = Math.min(
                ...(await Promise.all(CONTROLS.map((name) => readGuiControl(page, name)))).map(
                    ({ centre, size }) => centre!.y - size!.height / 2,
                ),
            );
            for (const { id } of BACCARAT_ZONES) {
                const { x, y, width, height } = await findSpot(page, id);
                const what = `${id} at ${scale}, ${viewport.width} wide`;
                expect(Math.min(width, height), what).toBeGreaterThanOrEqual(43);
                expect(Math.abs(x - viewport.width / 2) + width / 2, what).toBeLessThan(viewport.width / 2);
                expect(y + height / 2, what).toBeLessThanOrEqual(top);
            }
        }
    }
});
