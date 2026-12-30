import { expect, test, type Page } from "@playwright/test";
import { Suit } from "../src/game/Card";
import { GameResult } from "../src/game/GameState";
import type { PublicCardDto, PublicSeatView, TableEvent } from "../src/multiplayer/Protocol";
import {
    clickGuiControl,
    placeBetViaChips,
    readCameraPosition,
    readGuiControl,
    readTableStatus,
    waitForGameLoaded,
    waitForGuiControl,
    type GuiControlInfo,
} from "./helpers/BabylonGui";
import { waitForTableSign } from "./helpers/CasinoFloor";
import { LocalMultiplayerStack } from "./helpers/Harness";
import { computeSeatStakeAndPayout, PlayerSession } from "./helpers/PlayerSession";

// Two pages draw the casino without a graphics card, and each has to bet within the real betting time.
test.use({ viewport: { width: 960, height: 540 } });

const RECOVERY_SHOE = ["10c", "10h", "7d", "9s"] as const;
const SOLO_FUNDS_STORAGE_KEY = "damnSimpleBlackjack_funds";
const SEEDED_SOLO_FUNDS = "777";
const BET_CHIPS = 25;
const BET_CENTS = BET_CHIPS * 100;
const OPENING_BALANCE_CENTS = 100_000;
const POST_BET_BALANCE_CENTS = OPENING_BALANCE_CENTS - BET_CENTS;
const RECOVERED_BALANCE_CENTS = 102_500;
const ROUND_AND_SETTLEMENT_DEADLINE_MS = 60_000;
const POLL_INTERVAL_MS = 50;
const JOIN_TIMEOUT_MS = 30_000;
const UI_TIMEOUT_MS = 10_000;
const OFFLINE_TIMEOUT_MS = 30_000;
const STATE_TIMEOUT_MS = 5_000;
const TURN_TIMEOUT_MS = 15_000;
const SOLO_ROUND_TIMEOUT_MS = 60_000;
const PREVIEW_BADGE_TIMEOUT_MS = 20_000;
const PREVIEW_BADGE_PREFIX = "seatHudBadge_";
const PREVIEW_MAX_BADGES = 7;
const PREVIEW_SEAT_COUNTS = [7, 6] as const;
const PREVIEW_VIEWPORTS = [
    { width: 1440, height: 810 },
    { width: 844, height: 390 },
] as const;
const SOLO_GAME_OVER_STATUSES = new Set([
    "Bust - All Hands!",
    "Bust!",
    "Blackjack!",
    "You Win!",
    "Push!",
    "Dealer Wins",
    "Round Over",
]);

type RoundSettledEvent = Extract<TableEvent, { type: "round_settled" }>;

const SUIT_CODES: Record<Suit, string> = {
    [Suit.Clubs]: "c",
    [Suit.Diamonds]: "d",
    [Suit.Hearts]: "h",
    [Suit.Spades]: "s",
};

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
        setTimeout(resolve, ms);
    });
}

function errorText(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

function remainingMs(deadline: number): number {
    return Math.max(1, deadline - Date.now());
}

async function withState<T>(player: PlayerSession, action: string, run: () => Promise<T>): Promise<T> {
    try {
        return await run();
    } catch (error) {
        throw new Error(`Player ${player.name}: ${action} failed: ${errorText(error)}\n${player.describeState()}`);
    }
}

async function clickControl(player: PlayerSession, controlName: string, timeoutMs: number): Promise<void> {
    await withState(player, `click ${controlName}`, () => clickGuiControl(player.page, controlName, { timeoutMs }));
}

async function waitForGuiText(
    page: Page,
    controlName: string,
    predicate: (text: string) => boolean,
    description: string,
    timeoutMs: number,
): Promise<string> {
    const deadline = Date.now() + timeoutMs;
    let lastText = "";
    for (;;) {
        const info = await readGuiControl(page, controlName);
        if (info.found && info.visible) {
            lastText = info.text;
            if (predicate(info.text)) {
                return info.text;
            }
        }
        if (Date.now() >= deadline) {
            throw new Error(
                `GUI control "${controlName}" did not show ${description} within ${timeoutMs} ms; last text: "${lastText}".`,
            );
        }
        await sleep(POLL_INTERVAL_MS);
    }
}

function faceUpCardCodes(cards: readonly PublicCardDto[]): string[] {
    return cards.map((card) => {
        if (card.kind !== "faceUp") {
            throw new Error(`Expected a face-up card, found hidden card ${card.id}.`);
        }
        return `${card.rank}${SUIT_CODES[card.suit]}`;
    });
}

function cardSummary(card: PublicCardDto): { kind: PublicCardDto["kind"]; rank: string | null; suit: string | null } {
    return card.kind === "faceUp"
        ? { kind: card.kind, rank: card.rank, suit: card.suit }
        : { kind: card.kind, rank: null, suit: null };
}

function settlementSeatSummary(seat: PublicSeatView) {
    return {
        seatId: seat.seatId,
        betChips: seat.betChips,
        insuranceCents: seat.insuranceCents,
        insuranceDecision: seat.insuranceDecision,
        insurancePayoutCents: seat.insurancePayoutCents,
        hands: seat.hands
            .map((hand) => ({
                handId: hand.handId,
                betChips: hand.betChips,
                result: hand.result,
                isResolved: hand.isResolved,
                isBlackjack: hand.isBlackjack,
                payoutCents: hand.payoutCents,
            }))
            .sort((left, right) => left.handId.localeCompare(right.handId)),
    };
}

function requireSeat(event: RoundSettledEvent, seatId: string): PublicSeatView {
    const seat = event.seats.find((candidate) => candidate.seatId === seatId);
    if (seat === undefined) {
        throw new Error(`round_settled for ${event.roundId} did not include seat ${seatId}.`);
    }
    return seat;
}

async function placeBetAndWaitForDebit(player: PlayerSession, expectedBalanceCents: number): Promise<void> {
    const ackIndexBefore = player.acks.length - 1;
    await withState(player, `place a ${BET_CHIPS}-chip bet`, () => placeBetViaChips(player.page, BET_CHIPS));
    const ack = await withState(player, "wait for bet action_ack", () =>
        player.waitForAck(ackIndexBefore, STATE_TIMEOUT_MS),
    );
    expect(ack.type).toBe("action_ack");
    expect(ack.requestId.length).toBeGreaterThan(0);
    await withState(player, "wait for balance after bet", () =>
        player.waitForPrivateState(
            (state) => state.balanceCents === expectedBalanceCents,
            `balance ${expectedBalanceCents} after bet`,
            STATE_TIMEOUT_MS,
        ),
    );
}

async function readRecoveryCodeFromDialog(page: Page, dialogTitle: string): Promise<string> {
    const dialog = page.locator(`[role="dialog"][aria-label="${dialogTitle}"]`);
    await expect(dialog).toBeVisible({ timeout: UI_TIMEOUT_MS });
    const codeBlock = dialog.locator('[aria-label="Recovery code"]');
    await expect(codeBlock).toBeVisible({ timeout: UI_TIMEOUT_MS });
    return ((await codeBlock.textContent()) ?? "").trim();
}

async function clickHtmlDialogButton(page: Page, dialogTitle: string, buttonName: string): Promise<void> {
    const dialog = page.locator(`[role="dialog"][aria-label="${dialogTitle}"]`);
    await dialog.getByRole("button", { name: buttonName, exact: true }).click();
}

function isClickable(info: GuiControlInfo): boolean {
    return (
        info.found && info.visible && info.enabled && info.hitTestVisible && info.alpha >= 0.9 && info.centre !== null
    );
}

/** Plays a hand for a player who has just sat down at a solo table. */
async function playSoloHand(page: Page): Promise<string> {
    await waitForGuiControl(page, "betPanel", { enabled: false, timeoutMs: UI_TIMEOUT_MS });
    await waitForGuiControl(page, "confirmBetButton", { timeoutMs: UI_TIMEOUT_MS });
    await clickGuiControl(page, "confirmBetButton", { timeoutMs: UI_TIMEOUT_MS });

    const deadline = Date.now() + SOLO_ROUND_TIMEOUT_MS;
    for (;;) {
        const statusInfo = await readTableStatus(page);
        const statusText = statusInfo.found && statusInfo.visible ? statusInfo.text : "";
        const standLabel = (await readGuiControl(page, "standButtonActionText")).text;
        if (SOLO_GAME_OVER_STATUSES.has(statusText)) {
            return statusText;
        }
        const declineInsurance = await readGuiControl(page, "declineInsuranceButton");
        if (isClickable(declineInsurance)) {
            await clickGuiControl(page, "declineInsuranceButton", {
                timeoutMs: Math.min(UI_TIMEOUT_MS, remainingMs(deadline)),
            });
            await sleep(POLL_INTERVAL_MS);
            continue;
        }
        const stand = await readGuiControl(page, "standButton");
        // During GameOver, Solo reuses standButton as "Change Bet".
        if (isClickable(stand) && standLabel === "Stand") {
            await clickGuiControl(page, "standButton", {
                timeoutMs: Math.min(UI_TIMEOUT_MS, remainingMs(deadline)),
            });
            await sleep(POLL_INTERVAL_MS);
            continue;
        }
        if (Date.now() >= deadline) {
            throw new Error(
                `Solo round did not reach GameOver within ${SOLO_ROUND_TIMEOUT_MS} ms; last status: "${statusText}".`,
            );
        }
        await sleep(POLL_INTERVAL_MS);
    }
}

async function countVisiblePreviewBadges(page: Page): Promise<number> {
    let count = 0;
    for (let index = 0; index < PREVIEW_MAX_BADGES; index += 1) {
        const badge = await readGuiControl(page, `${PREVIEW_BADGE_PREFIX}${index}`);
        if (badge.found && badge.visible && badge.centre !== null) {
            count += 1;
        }
    }
    return count;
}

async function waitForPreviewBadges(page: Page, seatCount: 6 | 7, timeoutMs: number): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        const count = await countVisiblePreviewBadges(page);
        if (count === seatCount) {
            return;
        }
        if (Date.now() >= deadline) {
            throw new Error(`Preview expected ${seatCount} visible seat badges within ${timeoutMs} ms; saw ${count}.`);
        }
        await sleep(POLL_INTERVAL_MS);
    }
}

function sessionResponseBody(player: PlayerSession): Record<string, unknown> {
    const call = player.apiCalls.find(
        (entry) => entry.pathname === "/api/session" && entry.method === "POST" && entry.status === 200,
    );
    if (call === undefined) {
        throw new Error(`${player.name}: no successful POST /api/session response was recorded.`);
    }
    const body = call.body;
    if (body === null || typeof body !== "object" || Array.isArray(body)) {
        throw new Error(`${player.name}: POST /api/session returned an unexpected body.`);
    }
    return body as Record<string, unknown>;
}

test("recovery code generated in A restores the guest from Solo Settings in a fresh profile", async ({ browser }) => {
    test.setTimeout(180_000);
    const stack = await LocalMultiplayerStack.start({ shoeCards: RECOVERY_SHOE });
    const players: PlayerSession[] = [];
    try {
        // A can lose its seat to missed betting windows while C loads, even before redemption disconnects A.
        const playerC = await PlayerSession.create(browser, "C");
        players.push(playerC);
        const seedFunds = await playerC.page.addInitScript(
            ({ key, funds }) => window.localStorage.setItem(key, funds),
            { key: SOLO_FUNDS_STORAGE_KEY, funds: SEEDED_SOLO_FUNDS },
        );
        await playerC.goto(stack.clientUrl);
        await seedFunds.dispose();
        await clickControl(playerC, "settingsButton", UI_TIMEOUT_MS);
        await clickControl(playerC, "onlineSettingsTab", UI_TIMEOUT_MS);
        const soloGetCode = await withState(playerC, "wait for disabled getRecoveryCodeButton", () =>
            waitForGuiControl(playerC.page, "getRecoveryCodeButton", {
                enabled: false,
                minAlpha: 0,
                timeoutMs: UI_TIMEOUT_MS,
            }),
        );
        expect(soloGetCode.found).toBe(true);
        expect(soloGetCode.visible).toBe(true);
        expect(soloGetCode.enabled).toBe(false);
        const soloRedeemButton = await withState(playerC, "wait for redeemRecoveryCodeButton", () =>
            waitForGuiControl(playerC.page, "redeemRecoveryCodeButton", { timeoutMs: UI_TIMEOUT_MS }),
        );
        expect(soloRedeemButton.enabled).toBe(true);
        await clickControl(playerC, "redeemRecoveryCodeButton", UI_TIMEOUT_MS);
        const redeemDialog = playerC.page.locator('[role="dialog"][aria-label="Redeem Recovery Code"]');
        await expect(redeemDialog).toBeVisible({ timeout: UI_TIMEOUT_MS });

        const playerA = await PlayerSession.create(browser, "A");
        players.push(playerA);
        await playerA.goto(stack.clientUrl);
        await withState(playerA, "join online", () => playerA.joinOnline(JOIN_TIMEOUT_MS));

        const welcomeA = await withState(playerA, "wait for welcome", () =>
            playerA.waitForWelcome(1, STATE_TIMEOUT_MS),
        );
        const joinedA = await withState(playerA, "wait for private state after join", () =>
            playerA.waitForPrivateState(() => true, "state after join", STATE_TIMEOUT_MS),
        );
        expect(joinedA.guestId).toBe(welcomeA.guestId);
        expect(joinedA.balanceCents).toBe(OPENING_BALANCE_CENTS);
        const originalGuestId = joinedA.guestId;
        const originalSeatId = joinedA.seatId;

        const bettingA = await withState(playerA, "wait for opening Betting window", () =>
            playerA.waitForSnapshot(
                (snapshot) => snapshot.phase === "Betting" && snapshot.roundId.length > 0,
                "opening Betting window",
                STATE_TIMEOUT_MS,
            ),
        );
        const roundId = bettingA.roundId;
        await placeBetAndWaitForDebit(playerA, POST_BET_BALANCE_CENTS);

        await withState(playerA, "wait for standButton", () =>
            waitForGuiControl(playerA.page, "standButton", { timeoutMs: TURN_TIMEOUT_MS }),
        );
        await clickControl(playerA, "standButton", UI_TIMEOUT_MS);

        const settledA = await withState(playerA, `wait for round_settled ${roundId}`, () =>
            playerA.waitForRoundSettled(roundId, ROUND_AND_SETTLEMENT_DEADLINE_MS),
        );
        expect(settledA.roundId).toBe(roundId);
        expect(faceUpCardCodes(settledA.dealer.cards)).toEqual(["10c", "7d"]);
        const settledSeatA = requireSeat(settledA, originalSeatId);
        expect(settledSeatA.hands).toHaveLength(1);
        expect(settledSeatA.hands[0]?.result).toBe(GameResult.PlayerWins);
        expect(settledSeatA.hands[0]?.payoutCents).toBe(5000);
        const settledBalanceA = await withState(playerA, "wait for recovered balance before recovery", () =>
            playerA.waitForPrivateState(
                (state) => state.balanceCents === RECOVERED_BALANCE_CENTS,
                `balance ${RECOVERED_BALANCE_CENTS} after settlement`,
                STATE_TIMEOUT_MS,
            ),
        );
        expect(settledBalanceA.balanceCents).toBe(RECOVERED_BALANCE_CENTS);

        await clickControl(playerA, "settingsButton", UI_TIMEOUT_MS);
        await clickControl(playerA, "onlineSettingsTab", UI_TIMEOUT_MS);
        const getCodeButton = await withState(playerA, "wait for getRecoveryCodeButton", () =>
            waitForGuiControl(playerA.page, "getRecoveryCodeButton", { timeoutMs: UI_TIMEOUT_MS }),
        );
        expect(getCodeButton.enabled).toBe(true);
        await clickControl(playerA, "getRecoveryCodeButton", UI_TIMEOUT_MS);
        const originalRecoveryCode = await readRecoveryCodeFromDialog(playerA.page, "Recovery Code");
        expect(originalRecoveryCode.length).toBeGreaterThan(0);
        await clickHtmlDialogButton(playerA.page, "Recovery Code", "Done");
        await clickControl(playerA, "backButton", UI_TIMEOUT_MS);
        const returnedToTable = await withState(playerA, "wait for online table after Settings", () =>
            waitForGuiControl(playerA.page, "leaveButton", { timeoutMs: UI_TIMEOUT_MS }),
        );
        expect(returnedToTable.found && returnedToTable.visible && returnedToTable.enabled).toBe(true);

        await redeemDialog.locator('input[aria-label="Recovery code"]').fill(originalRecoveryCode);
        await redeemDialog.getByRole("button", { name: "Redeem", exact: true }).click();

        await withState(playerA, "wait for session_replaced", () => playerA.waitForSessionReplaced(OFFLINE_TIMEOUT_MS));
        const replacedMessage = await waitForGuiText(
            playerA.page,
            "onlineConnectionMessage",
            (text) => text.includes("Session Moved to Another Tab"),
            "Session Moved to Another Tab",
            UI_TIMEOUT_MS,
        );
        expect(replacedMessage).toContain("Session Moved to Another Tab");

        const rotatedRecoveryCode = await readRecoveryCodeFromDialog(playerC.page, "New Recovery Code");
        expect(rotatedRecoveryCode.length).toBeGreaterThan(0);
        expect(rotatedRecoveryCode === originalRecoveryCode).toBe(false);
        await clickHtmlDialogButton(playerC.page, "New Recovery Code", "Done");
        await clickControl(playerC, "backButton", UI_TIMEOUT_MS);
        await waitForTableSign(playerC.page);

        await withState(playerC, "join online after recovery redeem", () => playerC.joinOnline(JOIN_TIMEOUT_MS));
        const welcomeC = await withState(playerC, "wait for welcome after recovery join", () =>
            playerC.waitForWelcome(1, STATE_TIMEOUT_MS),
        );
        const stateC = await withState(playerC, "wait for private state after recovery join", () =>
            playerC.waitForPrivateState(() => true, "state after recovery join", STATE_TIMEOUT_MS),
        );
        expect(welcomeC.guestId).toBe(originalGuestId);
        expect(stateC.guestId).toBe(originalGuestId);
        expect(stateC.seatId).toBe(originalSeatId);
        expect(stateC.balanceCents).toBe(RECOVERED_BALANCE_CENTS);

        const snapshotC = await withState(playerC, "wait for snapshot after recovery join", () =>
            playerC.waitForSnapshot(
                (snapshot) => snapshot.seats.length >= 1,
                "snapshot after recovery join",
                STATE_TIMEOUT_MS,
            ),
        );
        expect(snapshotC.seats).toHaveLength(1);
        expect(snapshotC.seats[0]?.status).toBe("occupied");

        const remainingSoloFunds = await playerC.page.evaluate(
            (storageKey) => window.localStorage.getItem(storageKey),
            SOLO_FUNDS_STORAGE_KEY,
        );
        expect(remainingSoloFunds).toBe(SEEDED_SOLO_FUNDS);

        for (const player of players) {
            player.assertNoHiddenCardLeaks();
            player.assertNoPageErrors();
        }
    } finally {
        await Promise.all(players.map((player) => player.close()));
        await stack.cleanup();
    }
});

test("solo play works while the multiplayer service is down", async ({ browser }) => {
    test.setTimeout(180_000);
    const stack = await LocalMultiplayerStack.start({ startServer: false, multiplayerUrl: "/" });
    const players: PlayerSession[] = [];
    try {
        const playerA = await PlayerSession.create(browser, "A");
        players.push(playerA);
        await playerA.goto(stack.clientUrl);
        await clickControl(playerA, "floorJoinOnlineButton", UI_TIMEOUT_MS);
        await waitForGuiText(
            playerA.page,
            "onlineConnectionMessage",
            (text) => text.includes("Offline"),
            "Offline banner",
            OFFLINE_TIMEOUT_MS,
        );
        await withState(playerA, "wait for playSoloButton", () =>
            waitForGuiControl(playerA.page, "playSoloButton", { timeoutMs: OFFLINE_TIMEOUT_MS }),
        );
        await clickControl(playerA, "playSoloButton", UI_TIMEOUT_MS);

        const gameOverStatus = await playSoloHand(playerA.page);
        expect(SOLO_GAME_OVER_STATUSES.has(gameOverStatus)).toBe(true);
        expect(playerA.pageErrors, `${playerA.name} page errors.\n${playerA.describeState()}`).toEqual([]);
        playerA.assertNoPageErrors();
    } finally {
        await Promise.all(players.map((player) => player.close()));
        await stack.cleanup();
    }
});

test("online mode disabled hides Join and contacts neither the game API nor the game socket", async ({ browser }) => {
    test.setTimeout(150_000);
    const stack = await LocalMultiplayerStack.start({ startServer: false, multiplayerUrl: "" });
    const players: PlayerSession[] = [];
    try {
        const playerA = await PlayerSession.create(browser, "A");
        players.push(playerA);
        await playerA.goto(stack.clientUrl, { expectJoinButton: false });
        const joinButton = await readGuiControl(playerA.page, "floorJoinOnlineButton");
        expect(joinButton.found).toBe(false);
        await clickControl(playerA, "floorSitDownButton", UI_TIMEOUT_MS);

        const gameOverStatus = await playSoloHand(playerA.page);
        expect(SOLO_GAME_OVER_STATUSES.has(gameOverStatus)).toBe(true);
        expect(playerA.apiRequests).toEqual([]);
        expect(playerA.wsConnectCount).toBe(0);
        expect(playerA.pageErrors, `${playerA.name} page errors.\n${playerA.describeState()}`).toEqual([]);
        playerA.assertNoPageErrors();
    } finally {
        await Promise.all(players.map((player) => player.close()));
        await stack.cleanup();
    }
});

test("multi-seat preview renders seven and six seat badges at desktop and phone viewports", async ({ browser }) => {
    test.setTimeout(180_000);
    const stack = await LocalMultiplayerStack.start({ startServer: false, multiplayerUrl: "" });
    const players: PlayerSession[] = [];
    try {
        const player = await PlayerSession.create(browser, "preview");
        players.push(player);
        for (const viewport of PREVIEW_VIEWPORTS) {
            await player.page.setViewportSize({ width: viewport.width, height: viewport.height });
            for (const seatCount of PREVIEW_SEAT_COUNTS) {
                const seat = seatCount === 7 ? 1 : seatCount;
                await player.page.goto(
                    `${stack.clientUrl}/?game=blackjack&previewSeats=${seatCount}&previewSeat=${seat}`,
                );
                await waitForGameLoaded(player.page);
                await waitForGuiControl(player.page, "multiSeatPreviewCloseBtn");
                expect((await readGuiControl(player.page, "confirmBetButton")).visible).toBe(false);
                expect((await readGuiControl(player.page, `seatHudYouText_${seat - 1}`)).visible).toBe(true);
                const side = seat === 1 ? -1 : 1;
                await expect
                    .poll(async () => ((await readCameraPosition(player.page))?.x ?? 0) * side)
                    .toBeGreaterThan(1);
                await waitForPreviewBadges(player.page, seatCount, PREVIEW_BADGE_TIMEOUT_MS);
                const unexpectedBadge = await readGuiControl(player.page, `${PREVIEW_BADGE_PREFIX}${seatCount}`);
                expect(unexpectedBadge.found).toBe(false);
                for (let index = 0; index < seatCount; index += 1) {
                    const label = await readGuiControl(player.page, `seatHudSeatLabel_${index}`);
                    expect(label.found && label.visible).toBe(true);
                    expect(label.text).toBe(`Seat ${index + 1}`);
                }
                await clickGuiControl(player.page, "multiSeatPreviewCloseBtn");
                await waitForGuiControl(player.page, "confirmBetButton");
                await expect
                    .poll(async () => Math.abs((await readCameraPosition(player.page))?.x ?? 1))
                    .toBeLessThan(0.005);
                expect(
                    player.pageErrors,
                    `${viewport.width}x${viewport.height} ${seatCount}-seat preview page errors`,
                ).toEqual([]);
            }
        }
        expect(player.apiRequests).toEqual([]);
        expect(player.wsConnectCount).toBe(0);
        player.assertNoPageErrors();
    } finally {
        await Promise.all(players.map((player) => player.close()));
        await stack.cleanup();
    }
});

test("two isolated players complete a round at a six-seat table", async ({ browser }) => {
    test.setTimeout(180_000);
    const stack = await LocalMultiplayerStack.start({ maxSeats: 6 });
    const players: PlayerSession[] = [];
    try {
        const playerA = await PlayerSession.create(browser, "A");
        players.push(playerA);
        const playerB = await PlayerSession.create(browser, "B");
        players.push(playerB);
        await playerA.goto(stack.clientUrl);
        await playerB.goto(stack.clientUrl);
        await withState(playerA, "join online", () => playerA.joinOnline(JOIN_TIMEOUT_MS));
        await withState(playerB, "join online", () => playerB.joinOnline(JOIN_TIMEOUT_MS));

        const welcomeA = await withState(playerA, "wait for welcome", () =>
            playerA.waitForWelcome(1, STATE_TIMEOUT_MS),
        );
        const welcomeB = await withState(playerB, "wait for welcome", () =>
            playerB.waitForWelcome(1, STATE_TIMEOUT_MS),
        );
        const joinedA = await withState(playerA, "wait for private state after join", () =>
            playerA.waitForPrivateState(() => true, "state after join", STATE_TIMEOUT_MS),
        );
        const joinedB = await withState(playerB, "wait for private state after join", () =>
            playerB.waitForPrivateState(() => true, "state after join", STATE_TIMEOUT_MS),
        );
        expect(welcomeA.guestId).not.toBe(welcomeB.guestId);
        expect(joinedA.guestId).toBe(welcomeA.guestId);
        expect(joinedB.guestId).toBe(welcomeB.guestId);
        expect(joinedA.seatIndex).not.toBe(joinedB.seatIndex);
        expect(joinedA.seatId).not.toBe(joinedB.seatId);
        expect(joinedA.balanceCents).toBe(OPENING_BALANCE_CENTS);
        expect(joinedB.balanceCents).toBe(OPENING_BALANCE_CENTS);

        for (const player of players) {
            expect(sessionResponseBody(player).maxSeats).toBe(6);
            expect(player.latestSnapshot, `${player.name} snapshot after join`).not.toBeNull();
            expect(player.latestSnapshot?.maxSeats).toBe(6);
            expect(player.latestSnapshot?.seats.length).toBeLessThanOrEqual(6);
        }

        const bettingA = await withState(playerA, "wait for Betting window with both seats", () =>
            playerA.waitForSnapshot(
                (snapshot) => snapshot.phase === "Betting" && snapshot.seats.length === 2,
                "Betting window with both seats",
                STATE_TIMEOUT_MS,
            ),
        );
        const bettingB = await withState(playerB, "wait for Betting window with both seats", () =>
            playerB.waitForSnapshot(
                (snapshot) => snapshot.phase === "Betting" && snapshot.seats.length === 2,
                "Betting window with both seats",
                STATE_TIMEOUT_MS,
            ),
        );
        expect(bettingA.roundId).toBe(bettingB.roundId);
        expect(bettingA.maxSeats).toBe(6);
        expect(bettingB.maxSeats).toBe(6);
        expect(bettingA.seats.length).toBeLessThanOrEqual(6);
        expect(bettingB.seats.length).toBeLessThanOrEqual(6);
        const roundId = bettingA.roundId;

        await placeBetAndWaitForDebit(playerA, POST_BET_BALANCE_CENTS);
        expect(playerB.latestPhase).toBe("Betting");
        expect(playerB.latestRoundId).toBe(roundId);
        await placeBetAndWaitForDebit(playerB, POST_BET_BALANCE_CENTS);

        const settlementDeadline = Date.now() + ROUND_AND_SETTLEMENT_DEADLINE_MS;
        let settledA: RoundSettledEvent | null = null;
        let settledB: RoundSettledEvent | null = null;
        while (Date.now() < settlementDeadline) {
            settledA = playerA.settledRounds.find((event) => event.roundId === roundId) ?? null;
            settledB = playerB.settledRounds.find((event) => event.roundId === roundId) ?? null;
            if (settledA !== null && settledB !== null) {
                break;
            }

            const phaseA = playerA.latestPhase;
            const phaseB = playerB.latestPhase;

            if (phaseA === "Insurance" && phaseB === "Insurance") {
                let declined = false;
                for (const player of players) {
                    const privateState = player.latestPrivateState;
                    if (privateState?.legalActions.canDeclineInsurance !== true) {
                        continue;
                    }
                    const lastAckIndex = player.acks.length - 1;
                    await clickControl(
                        player,
                        "declineInsuranceButton",
                        Math.min(UI_TIMEOUT_MS, remainingMs(settlementDeadline)),
                    );
                    await player.waitForAck(lastAckIndex, remainingMs(settlementDeadline));
                    await player.waitForPrivateState(
                        (state) => state.legalActions.canDeclineInsurance === false,
                        "insurance decline applied",
                        remainingMs(settlementDeadline),
                    );
                    declined = true;
                    break;
                }
                if (declined) {
                    continue;
                }
            }

            if (phaseA === "PlayerTurns" && phaseB === "PlayerTurns") {
                const actingSeatIndex = playerA.latestActingSeatIndex;
                if (actingSeatIndex !== null && playerB.latestActingSeatIndex === actingSeatIndex) {
                    const actingPlayer = players.find((player) => {
                        const state = player.latestPrivateState;
                        return (
                            state !== null &&
                            state.seatIndex === actingSeatIndex &&
                            state.legalActions.canStand === true
                        );
                    });
                    if (actingPlayer !== undefined) {
                        const nonActing = actingPlayer === playerA ? playerB : playerA;
                        await withState(actingPlayer, "wait for standButton", () =>
                            waitForGuiControl(actingPlayer.page, "standButton", {
                                timeoutMs: Math.min(UI_TIMEOUT_MS, remainingMs(settlementDeadline)),
                            }),
                        );
                        const nonActingStand = await readGuiControl(nonActing.page, "standButton");
                        expect(
                            nonActingStand.enabled,
                            `${nonActing.name} is not acting; standButton must not be enabled.\n${nonActing.describeState()}`,
                        ).toBe(false);
                        const lastAckIndex = actingPlayer.acks.length - 1;
                        await clickControl(
                            actingPlayer,
                            "standButton",
                            Math.min(UI_TIMEOUT_MS, remainingMs(settlementDeadline)),
                        );
                        await actingPlayer.waitForAck(lastAckIndex, remainingMs(settlementDeadline));
                        await actingPlayer.waitForPrivateState(
                            (state) => state.legalActions.canStand === false,
                            "stand applied",
                            remainingMs(settlementDeadline),
                        );
                        continue;
                    }
                }
            }

            await sleep(POLL_INTERVAL_MS);
        }

        const finalA = settledA;
        const finalB = settledB;
        if (finalA === null || finalB === null) {
            throw new Error(
                `Round ${roundId} was not settled on both players within ${ROUND_AND_SETTLEMENT_DEADLINE_MS} ms.\n` +
                    `${playerA.describeState()}\n${playerB.describeState()}`,
            );
        }

        for (const player of players) {
            player.assertNoHiddenCardLeaks();
            player.assertNoPageErrors();
            player.assertNoSequenceErrors();
            expect(player.actionErrors, `${player.name} had action errors.\n${player.describeState()}`).toEqual([]);
        }

        expect(finalA.roundId).toBe(finalB.roundId);
        expect(finalA.roundId).toBe(roundId);
        expect(finalA.roundNumber).toBe(finalB.roundNumber);
        expect(finalA.dealer.cards.map(cardSummary)).toEqual(finalB.dealer.cards.map(cardSummary));
        const sortedSeats = (event: RoundSettledEvent) =>
            event.seats.map(settlementSeatSummary).sort((left, right) => left.seatId.localeCompare(right.seatId));
        const seatsA = sortedSeats(finalA);
        const seatsB = sortedSeats(finalB);
        expect(seatsA).toEqual(seatsB);
        expect(seatsA.map((seat) => seat.seatId)).toEqual([joinedA.seatId, joinedB.seatId].sort());

        const settledSeatA = requireSeat(finalA, joinedA.seatId);
        const settledSeatB = requireSeat(finalB, joinedB.seatId);
        const stakeAndPayoutA = computeSeatStakeAndPayout(settledSeatA);
        const stakeAndPayoutB = computeSeatStakeAndPayout(settledSeatB);
        expect(stakeAndPayoutA.stakeCents).toBe(BET_CENTS);
        expect(stakeAndPayoutB.stakeCents).toBe(BET_CENTS);
        const expectedFinalA = joinedA.balanceCents - stakeAndPayoutA.stakeCents + stakeAndPayoutA.payoutCents;
        const expectedFinalB = joinedB.balanceCents - stakeAndPayoutB.stakeCents + stakeAndPayoutB.payoutCents;
        const finalStateA = await withState(playerA, `wait for final balance ${expectedFinalA}`, () =>
            playerA.waitForPrivateState(
                (state) => state.balanceCents === expectedFinalA,
                `final balance ${expectedFinalA} for ${joinedA.seatId}`,
                STATE_TIMEOUT_MS,
            ),
        );
        const finalStateB = await withState(playerB, `wait for final balance ${expectedFinalB}`, () =>
            playerB.waitForPrivateState(
                (state) => state.balanceCents === expectedFinalB,
                `final balance ${expectedFinalB} for ${joinedB.seatId}`,
                STATE_TIMEOUT_MS,
            ),
        );
        expect(finalStateA.balanceCents).toBe(expectedFinalA);
        expect(finalStateB.balanceCents).toBe(expectedFinalB);
        expect(finalStateA.balanceCents).toBe(
            joinedA.balanceCents - stakeAndPayoutA.stakeCents + stakeAndPayoutA.payoutCents,
        );
        expect(finalStateB.balanceCents).toBe(
            joinedB.balanceCents - stakeAndPayoutB.stakeCents + stakeAndPayoutB.payoutCents,
        );
    } finally {
        await Promise.all(players.map((player) => player.close()));
        await stack.cleanup();
    }
});
