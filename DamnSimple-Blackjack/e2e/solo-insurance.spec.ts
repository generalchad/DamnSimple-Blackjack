import { Page, expect, test } from "@playwright/test";
import {
    clickGuiControl,
    installGuiHooks,
    placeBetViaChips,
    readGuiControl,
    waitForGuiControl,
    waitForGuiControlHidden,
    waitForWelcomeReady,
} from "./helpers/BabylonGui";
import { LocalMultiplayerStack } from "./helpers/Harness";

interface DebugShoe {
    blackjackGame: { getHandManager(): { deck: { cards: { getRank(): string }[] } } };
}

let stack: LocalMultiplayerStack;

test.afterEach(() => stack.cleanup());

const announced = (page: Page) => page.locator("#gameStatus");

/** Bets $10 on a hand dealt in this order: dealer hole card, player, dealer upcard, player. */
async function dealSoloHand(page: Page, ranks: string[]): Promise<void> {
    stack = await LocalMultiplayerStack.start({ startServer: false });
    await installGuiHooks(page.context());
    await page.goto(stack.clientUrl);
    await waitForWelcomeReady(page, true);
    await page.keyboard.press("Enter");
    await expect(announced(page)).toHaveText(/^Place your bet\./);

    const debug = await page.waitForFunction(() => "debug" in window && window.debug);
    await debug.evaluate((manager, wanted) => {
        const { cards } = (manager as DebugShoe).blackjackGame.getHandManager().deck;
        const next = wanted.map((rank) => {
            const index = cards.findIndex((card) => card.getRank() === rank);
            return cards.splice(index, 1)[0];
        });
        // The shoe deals from its end.
        cards.push(...next.reverse());
    }, ranks);

    await placeBetViaChips(page, 10);
    await expect(announced(page)).toHaveText(/^Insurance Available\./);
}

test("solo insurance, taken with a click, pays when the dealer has blackjack", async ({ page }) => {
    await dealSoloHand(page, ["10", "10", "A", "7"]);
    await waitForGuiControl(page, "declineInsuranceButton");
    await clickGuiControl(page, "insuranceButton");
    await waitForGuiControlHidden(page, "insuranceButton");
    await waitForGuiControlHidden(page, "declineInsuranceButton");
    expect((await readGuiControl(page, "insuranceBetText")).text).toBe("Insurance: $5");

    await clickGuiControl(page, "standButton");
    await expect(announced(page)).toHaveText(/Insurance Paid 2:1 \(\+10\)\. Funds \$1000\.$/);
});

test("solo insurance, declined with its key, leaves the hand to play on", async ({ page }) => {
    await dealSoloHand(page, ["7", "10", "A", "9"]);
    await waitForGuiControl(page, "insuranceButton");
    await page.keyboard.press("d");
    await waitForGuiControlHidden(page, "insuranceButton");
    await waitForGuiControlHidden(page, "declineInsuranceButton");

    await waitForGuiControl(page, "hitButton");
    await page.keyboard.press("s");
    await expect(announced(page)).toHaveText(/You have 19\. Dealer has 18\. Funds \$1010\.$/);
});
