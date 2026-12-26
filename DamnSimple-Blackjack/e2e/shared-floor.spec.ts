import { Browser, BrowserContext, expect, Page, test } from "@playwright/test";
import { PROTOCOL_VERSION } from "../src/multiplayer/Protocol";
import { clickGuiControl, waitForGameLoaded, waitForGuiControl } from "./helpers/BabylonGui";
import { floorMap, standBefore } from "./helpers/CasinoFloor";
import { LocalMultiplayerStack } from "./helpers/Harness";
import { PlayerSession } from "./helpers/PlayerSession";

const JOIN_TIMEOUT_MS = 60_000;
const SEATS = 6;

/** Seats a guest at the first Blackjack table from a bare page, which costs far less than a whole game. */
async function seatGuest(browser: Browser, clientUrl: string): Promise<BrowserContext> {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(`${clientUrl}/api/session`);
    await page.evaluate(async (protocolVersion) => {
        const headers = { "Content-Type": "application/json" };
        await fetch("/api/session", { method: "POST", headers, body: "{}" });
        const socket = new WebSocket(`ws://${location.host}/ws`);
        await new Promise<void>((resolve, reject) => {
            const send = (message: unknown) => socket.send(JSON.stringify(message));
            socket.onopen = () => send({ type: "hello", protocolVersion, floor: { room: null } });
            socket.onclose = () => reject(new Error("The server closed the socket."));
            socket.onmessage = ({ data }) => {
                const { type } = JSON.parse(String(data)) as { type: string };
                if (type === "floor_state") {
                    send({ type: "join_station", stationId: "blackjack-1", room: null });
                } else if (type === "welcome") {
                    resolve();
                }
            };
        });
    }, PROTOCOL_VERSION);
    return context;
}

const openTable = (page: Page, number: number, seated: number) =>
    floorMap(page).getByRole("button", {
        name: `Join an open table at Blackjack, Table ${number}, ${seated} of ${SEATS} seated`,
    });

test("the floor map counts the players at each table, and a full table offers another", async ({ browser }) => {
    test.setTimeout(180_000);
    const stack = await LocalMultiplayerStack.start({ maxSeats: SEATS });
    const guests: BrowserContext[] = [];
    let player: PlayerSession | null = null;
    try {
        player = await PlayerSession.create(browser, "A");
        await player.goto(stack.clientUrl);
        const { page } = player;
        await page.keyboard.press("m");
        await expect(openTable(page, 1, 0)).toBeVisible({ timeout: JOIN_TIMEOUT_MS });
        for (let seated = 1; seated <= SEATS; seated += 1) {
            guests.push(await seatGuest(browser, stack.clientUrl));
            // The map stays open and counts along.
            await expect(openTable(page, 1, seated)).toBeVisible();
        }
        await expect(openTable(page, 2, 0)).toBeVisible();

        await openTable(page, 1, SEATS).click();
        await waitForGuiControl(page, "yesButton", { timeoutMs: JOIN_TIMEOUT_MS });
        await clickGuiControl(page, "yesButton");
        const welcome = await player.waitForWelcome(1, JOIN_TIMEOUT_MS);
        await waitForGuiControl(page, "confirmBetButton", { timeoutMs: JOIN_TIMEOUT_MS });
        await page.keyboard.press("m");
        await expect(floorMap(page).locator("[aria-current]")).toContainText("Blackjack, Table 2");
        await expect(openTable(page, 2, 1)).toBeVisible();

        // Without its memory of the seat, the page starts at the entrance. The server still knows where they sit.
        await page.evaluate(() => sessionStorage.clear());
        await page.reload();
        await waitForGameLoaded(page);
        await standBefore(page);
        await clickGuiControl(page, "floorJoinOnlineButton", { timeoutMs: JOIN_TIMEOUT_MS });
        const back = await player.waitForWelcome(2, JOIN_TIMEOUT_MS);
        expect(back.tableId).toBe(welcome.tableId);
        await waitForGuiControl(page, "leaveButton", { timeoutMs: JOIN_TIMEOUT_MS });
        await page.keyboard.press("m");
        await expect(floorMap(page).locator("[aria-current]")).toContainText("Blackjack, Table 2");
        expect(player.wsUrls).toHaveLength(2);
        player.assertNoPageErrors();
    } finally {
        await player?.close();
        await Promise.all(guests.map((guest) => guest.close()));
        await stack.cleanup();
    }
});
