import { expect, test } from "@playwright/test";
import { Suit } from "../src/game/Card";
import { GameResult } from "../src/game/GameState";
import type {
    PublicCardDto,
    PublicHandView,
    PublicSeatView,
    PublicTableSnapshot,
    TableEvent,
} from "../src/multiplayer/Protocol";
import {
    clickGuiControl,
    placeBetViaChips,
    readGuiControl,
    readCameraPosition,
    waitForGuiControl,
    type GuiControlInfo,
} from "./helpers/BabylonGui";
import { LocalMultiplayerStack } from "./helpers/Harness";
import { computeSeatStakeAndPayout, PlayerSession } from "./helpers/PlayerSession";

const BET_CHIPS = 25;
const BET_HALF_CHIPS = BET_CHIPS * 2;
const INSURANCE_HALF_CHIPS = 25;
const OPENING_BALANCE_HALF_CHIPS = 2_000;
const A_ROUND_ONE_BALANCE_HALF_CHIPS = 2_075;
const B_ROUND_ONE_BALANCE_HALF_CHIPS = 2_100;
const FIXED_GAMEPLAY_SHOE = [
    "6c",
    "8h",
    "5c",
    "As",
    "8s",
    "6d",
    "3d",
    "9c",
    "5h",
    "4d",
    "10h",
    "9d",
    "10d",
    "7s",
    "6h",
] as const;
const ROUND_AND_SETTLEMENT_DEADLINE_MS = 60_000;
const JOIN_TIMEOUT_MS = 30_000;
const UI_TIMEOUT_MS = 10_000;
const STATE_TIMEOUT_MS = 5_000;
const TURN_TIMEOUT_MS = 15_000;
const NEXT_BETTING_TIMEOUT_MS = 20_000;

type RoundSettledEvent = Extract<TableEvent, { type: "round_settled" }>;

const SUIT_CODES: Record<Suit, string> = {
    [Suit.Clubs]: "c",
    [Suit.Diamonds]: "d",
    [Suit.Hearts]: "h",
    [Suit.Spades]: "s",
};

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

async function placeBet(player: PlayerSession, chips: number): Promise<void> {
    await withState(player, `place a ${chips}-chip bet`, () => placeBetViaChips(player.page, chips));
}

async function clickControl(player: PlayerSession, controlName: string, timeoutMs: number): Promise<void> {
    await withState(player, `click ${controlName}`, () => clickGuiControl(player.page, controlName, { timeoutMs }));
}

function faceUpCardCodes(cards: readonly PublicCardDto[]): string[] {
    return cards.map((card) => {
        if (card.kind !== "faceUp") {
            throw new Error(`Expected a face-up card, found hidden card ${card.id}.`);
        }
        return `${card.rank}${SUIT_CODES[card.suit]}`;
    });
}

function findSnapshotSeat(snapshot: PublicTableSnapshot, seatId: string): PublicSeatView | undefined {
    return snapshot.seats.find((seat) => seat.seatId === seatId);
}

function requireSnapshotSeat(snapshot: PublicTableSnapshot, seatId: string): PublicSeatView {
    const seat = findSnapshotSeat(snapshot, seatId);
    if (seat === undefined) {
        throw new Error(`Snapshot for round ${snapshot.roundId} did not include seat ${seatId}.`);
    }
    return seat;
}

function requireSettledSeat(event: RoundSettledEvent, seatId: string): PublicSeatView {
    const seat = event.seats.find((candidate) => candidate.seatId === seatId);
    if (seat === undefined) {
        throw new Error(`round_settled for ${event.roundId} did not include seat ${seatId}.`);
    }
    return seat;
}

function requireHand(seat: PublicSeatView, handId: string): PublicHandView {
    const hand = seat.hands.find((candidate) => candidate.handId === handId);
    if (hand === undefined) {
        throw new Error(`Seat ${seat.seatId} did not include hand ${handId}.`);
    }
    return hand;
}

async function waitForClickableControl(player: PlayerSession, controlName: string): Promise<GuiControlInfo> {
    return withState(player, `wait for ${controlName}`, () =>
        waitForGuiControl(player.page, controlName, { timeoutMs: UI_TIMEOUT_MS }),
    );
}

async function assertControlMatches(
    player: PlayerSession,
    controlName: string,
    expectedEnabled: boolean,
): Promise<void> {
    const context = `${player.name} ${controlName}.\n${player.describeState()}`;
    expect(expectedEnabled, `${context} Legal action should be available.`).toBe(true);
    const info = await waitForClickableControl(player, controlName);
    expect(info.found, context).toBe(true);
    expect(info.visible, context).toBe(true);
    expect(info.enabled, context).toBe(expectedEnabled);
}

async function clickAndWaitForAck(player: PlayerSession, controlName: string): Promise<void> {
    const ackIndexBefore = player.acks.length - 1;
    await clickControl(player, controlName, UI_TIMEOUT_MS);
    const ack = await withState(player, `wait for ${controlName} action_ack`, () =>
        player.waitForAck(ackIndexBefore, STATE_TIMEOUT_MS),
    );
    expect(ack.type).toBe("action_ack");
    expect(ack.requestId.length).toBeGreaterThan(0);
}

async function placeBetAndWaitForDebit(player: PlayerSession, expectedBalanceHalfChips: number): Promise<void> {
    const ackIndexBefore = player.acks.length - 1;
    await placeBet(player, BET_CHIPS);
    const ack = await withState(player, "wait for bet action_ack", () =>
        player.waitForAck(ackIndexBefore, STATE_TIMEOUT_MS),
    );
    expect(ack.type).toBe("action_ack");
    expect(ack.requestId.length).toBeGreaterThan(0);
    await withState(player, "wait for balance after bet", () =>
        player.waitForPrivateState(
            (state) => state.balanceHalfChips === expectedBalanceHalfChips,
            `balance ${expectedBalanceHalfChips} after bet`,
            STATE_TIMEOUT_MS,
        ),
    );
}

async function waitForSettlementOnBoth(
    playerA: PlayerSession,
    playerB: PlayerSession,
    roundId: string,
): Promise<{ settledA: RoundSettledEvent; settledB: RoundSettledEvent }> {
    const deadline = Date.now() + ROUND_AND_SETTLEMENT_DEADLINE_MS;
    const settledA = await withState(playerA, `wait for round_settled ${roundId}`, () =>
        playerA.waitForRoundSettled(roundId, remainingMs(deadline)),
    );
    const settledB = await withState(playerB, `wait for round_settled ${roundId}`, () =>
        playerB.waitForRoundSettled(roundId, remainingMs(deadline)),
    );
    return { settledA, settledB };
}

test("online round exercises insurance, split, double, hit, settings, pass, same bet and leave", async ({
    browser,
}) => {
    test.setTimeout(240_000);
    const stack = await LocalMultiplayerStack.start({ shoeCards: FIXED_GAMEPLAY_SHOE });
    const players: PlayerSession[] = [];
    try {
        const initialHealth = await stack.healthz();
        expect(initialHealth.status).toBe("ok");
        expect(initialHealth.activeTables).toBe(0);

        const playerA = await PlayerSession.create(browser, "A");
        players.push(playerA);
        const playerB = await PlayerSession.create(browser, "B");
        players.push(playerB);

        await playerA.goto(stack.clientUrl);
        await playerB.goto(stack.clientUrl);
        await playerA.joinOnline(JOIN_TIMEOUT_MS);
        await playerB.joinOnline(JOIN_TIMEOUT_MS);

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

        expect(welcomeA.tableId).toBe(welcomeB.tableId);
        expect(welcomeA.guestId).not.toBe(welcomeB.guestId);
        expect(joinedA.tableId).toBe(welcomeA.tableId);
        expect(joinedB.tableId).toBe(welcomeB.tableId);
        expect(joinedA.guestId).toBe(welcomeA.guestId);
        expect(joinedB.guestId).toBe(welcomeB.guestId);
        expect(joinedA.seatIndex).toBeLessThan(joinedB.seatIndex);
        expect(joinedA.balanceHalfChips).toBe(OPENING_BALANCE_HALF_CHIPS);
        expect(joinedB.balanceHalfChips).toBe(OPENING_BALANCE_HALF_CHIPS);

        const healthAfterJoin = await stack.healthz();
        expect(healthAfterJoin.status).toBe("ok");
        expect(healthAfterJoin.activeTables).toBe(1);

        const bettingA = await withState(playerA, "wait for round 1 Betting", () =>
            playerA.waitForSnapshot(
                (snapshot) => snapshot.phase === "Betting" && snapshot.seats.length === 2,
                "Betting window with both seats",
                STATE_TIMEOUT_MS,
            ),
        );
        const bettingB = await withState(playerB, "wait for round 1 Betting", () =>
            playerB.waitForSnapshot(
                (snapshot) => snapshot.phase === "Betting" && snapshot.seats.length === 2,
                "Betting window with both seats",
                STATE_TIMEOUT_MS,
            ),
        );
        expect(bettingA.roundId).toBe(bettingB.roundId);
        expect(bettingA.roundNumber).toBe(1);
        const roundOneId = bettingA.roundId;

        await placeBetAndWaitForDebit(playerA, OPENING_BALANCE_HALF_CHIPS - BET_HALF_CHIPS);
        expect(playerB.latestPhase).toBe("Betting");
        expect(playerB.latestRoundId).toBe(roundOneId);
        await placeBetAndWaitForDebit(playerB, OPENING_BALANCE_HALF_CHIPS - BET_HALF_CHIPS);

        await withState(playerA, "wait for Insurance phase", () =>
            playerA.waitForSnapshot(
                (snapshot) => snapshot.phase === "Insurance" && snapshot.roundId === roundOneId,
                "Insurance phase",
                STATE_TIMEOUT_MS,
            ),
        );
        await withState(playerB, "wait for Insurance phase", () =>
            playerB.waitForSnapshot(
                (snapshot) => snapshot.phase === "Insurance" && snapshot.roundId === roundOneId,
                "Insurance phase",
                STATE_TIMEOUT_MS,
            ),
        );
        const insuranceStateA = await withState(playerA, "wait for insurance offer", () =>
            playerA.waitForPrivateState(
                (state) =>
                    state.legalActions.canTakeInsurance === true &&
                    state.legalActions.canDeclineInsurance === true &&
                    state.balanceHalfChips === OPENING_BALANCE_HALF_CHIPS - BET_HALF_CHIPS,
                "A insurance offer",
                STATE_TIMEOUT_MS,
            ),
        );
        const insuranceStateB = await withState(playerB, "wait for insurance offer", () =>
            playerB.waitForPrivateState(
                (state) =>
                    state.legalActions.canTakeInsurance === true &&
                    state.legalActions.canDeclineInsurance === true &&
                    state.balanceHalfChips === OPENING_BALANCE_HALF_CHIPS - BET_HALF_CHIPS,
                "B insurance offer",
                STATE_TIMEOUT_MS,
            ),
        );
        await assertControlMatches(playerA, "insuranceButton", insuranceStateA.legalActions.canTakeInsurance);
        await assertControlMatches(playerA, "declineInsuranceButton", insuranceStateA.legalActions.canDeclineInsurance);
        await assertControlMatches(playerB, "insuranceButton", insuranceStateB.legalActions.canTakeInsurance);
        await assertControlMatches(playerB, "declineInsuranceButton", insuranceStateB.legalActions.canDeclineInsurance);

        const viewA = await readCameraPosition(playerA.page);
        const viewB = await readCameraPosition(playerB.page);
        expect(viewA).toBeDefined();
        expect(viewB).toBeDefined();
        expect(viewA).not.toEqual(viewB);
        for (const [player, seat] of [
            [playerA, joinedA],
            [playerB, joinedB],
        ] as const) {
            expect((await readGuiControl(player.page, `seatHudYouText_${seat.seatIndex}`)).visible).toBe(true);
            const status = await readGuiControl(player.page, "onlineStatusText");
            expect(status.visible).toBe(true);
            expect(status.text).toMatch(/Insurance Available · \d+s/);
        }
        expect((await readGuiControl(playerA.page, "onlineFace0")).text).toBe("8\n♥");
        expect((await readGuiControl(playerB.page, "onlineFace0")).text).toBe("5\n♣");

        await clickAndWaitForAck(playerA, "insuranceButton");
        const insuranceStateAfterA = await withState(playerA, "wait for insurance taken", () =>
            playerA.waitForPrivateState(
                (state) =>
                    state.balanceHalfChips === OPENING_BALANCE_HALF_CHIPS - BET_HALF_CHIPS - INSURANCE_HALF_CHIPS &&
                    state.legalActions.canTakeInsurance === false &&
                    state.legalActions.canDeclineInsurance === false,
                "A insurance taken",
                STATE_TIMEOUT_MS,
            ),
        );
        expect(insuranceStateAfterA.balanceHalfChips).toBe(
            OPENING_BALANCE_HALF_CHIPS - BET_HALF_CHIPS - INSURANCE_HALF_CHIPS,
        );
        await withState(playerA, "wait for A insurance seat state", () =>
            playerA.waitForSnapshot(
                (snapshot) => {
                    if (snapshot.roundId !== roundOneId) {
                        return false;
                    }
                    const seat = findSnapshotSeat(snapshot, joinedA.seatId);
                    return (
                        seat !== undefined &&
                        seat.insuranceDecision === "taken" &&
                        seat.insuranceHalfChips === INSURANCE_HALF_CHIPS
                    );
                },
                "A insurance seat state",
                STATE_TIMEOUT_MS,
            ),
        );

        await clickAndWaitForAck(playerB, "declineInsuranceButton");
        const insuranceStateAfterB = await withState(playerB, "wait for insurance declined", () =>
            playerB.waitForPrivateState(
                (state) =>
                    state.balanceHalfChips === OPENING_BALANCE_HALF_CHIPS - BET_HALF_CHIPS &&
                    state.legalActions.canDeclineInsurance === false &&
                    state.legalActions.canTakeInsurance === false,
                "B insurance declined",
                STATE_TIMEOUT_MS,
            ),
        );
        expect(insuranceStateAfterB.balanceHalfChips).toBe(OPENING_BALANCE_HALF_CHIPS - BET_HALF_CHIPS);
        await withState(playerB, "wait for B insurance seat state", () =>
            playerB.waitForSnapshot(
                (snapshot) => {
                    if (snapshot.roundId !== roundOneId) {
                        return false;
                    }
                    const seat = findSnapshotSeat(snapshot, joinedB.seatId);
                    return seat !== undefined && seat.insuranceDecision === "declined" && seat.insuranceHalfChips === 0;
                },
                "B insurance seat state",
                STATE_TIMEOUT_MS,
            ),
        );

        const turnSnapshotA = await withState(playerA, "wait for A's first turn", () =>
            playerA.waitForSnapshot(
                (snapshot) =>
                    snapshot.roundId === roundOneId &&
                    snapshot.phase === "PlayerTurns" &&
                    snapshot.actingSeatIndex === joinedA.seatIndex,
                "A first turn",
                TURN_TIMEOUT_MS,
            ),
        );
        const aTurnState = await withState(playerA, "wait for A turn legal actions", () =>
            playerA.waitForPrivateState(
                (state) =>
                    state.seatIndex === joinedA.seatIndex &&
                    state.legalActions.canSplit === true &&
                    state.legalActions.canDouble === true &&
                    state.legalActions.canHit === true &&
                    state.legalActions.canStand === true,
                "A turn legal actions",
                STATE_TIMEOUT_MS,
            ),
        );
        const turnSeatA = requireSnapshotSeat(turnSnapshotA, joinedA.seatId);
        expect(turnSeatA.hands).toHaveLength(1);
        expect(faceUpCardCodes(turnSeatA.hands[0].cards)).toEqual(["8h", "8s"]);
        expect(turnSeatA.hands[0].score).toBe(16);
        await assertControlMatches(playerA, "splitButton", aTurnState.legalActions.canSplit);
        await assertControlMatches(playerA, "doubleButton", aTurnState.legalActions.canDouble);
        await assertControlMatches(playerA, "hitButton", aTurnState.legalActions.canHit);
        await assertControlMatches(playerA, "standButton", aTurnState.legalActions.canStand);

        await clickAndWaitForAck(playerA, "splitButton");
        const snapshotAfterSplit = await withState(playerA, "wait for split result", () =>
            playerA.waitForSnapshot(
                (snapshot) => {
                    if (snapshot.roundId !== roundOneId || snapshot.phase !== "PlayerTurns") {
                        return false;
                    }
                    const seat = findSnapshotSeat(snapshot, joinedA.seatId);
                    return (
                        seat !== undefined &&
                        seat.hands.length === 2 &&
                        seat.activeHandId === seat.hands[0].handId &&
                        faceUpCardCodes(seat.hands[0].cards).join(",") === "8h,3d" &&
                        faceUpCardCodes(seat.hands[1].cards).join(",") === "8s"
                    );
                },
                "A split hands",
                STATE_TIMEOUT_MS,
            ),
        );
        const splitSeatA = requireSnapshotSeat(snapshotAfterSplit, joinedA.seatId);
        expect(splitSeatA.hands).toHaveLength(2);
        const splitHandZeroId = splitSeatA.hands[0].handId;
        const splitHandOneId = splitSeatA.hands[1].handId;
        const stateAfterSplit = await withState(playerA, "wait for balance after split", () =>
            playerA.waitForPrivateState(
                (state) =>
                    state.balanceHalfChips ===
                        OPENING_BALANCE_HALF_CHIPS - BET_HALF_CHIPS - INSURANCE_HALF_CHIPS - BET_HALF_CHIPS &&
                    state.legalActions.canDouble === true &&
                    state.legalActions.canHit === true,
                "A state after split",
                STATE_TIMEOUT_MS,
            ),
        );
        expect(stateAfterSplit.balanceHalfChips).toBe(
            OPENING_BALANCE_HALF_CHIPS - BET_HALF_CHIPS - INSURANCE_HALF_CHIPS - BET_HALF_CHIPS,
        );

        await expect.poll(async () => (await readGuiControl(playerA.page, "onlineSplitTotals")).visible).toBe(true);
        expect((await readGuiControl(playerA.page, "playerCaption")).text).toBe("HAND 1 OF 2");
        await clickAndWaitForAck(playerA, "doubleButton");
        const snapshotAfterDoubleA = await withState(playerA, "wait for hand 0 doubled", () =>
            playerA.waitForSnapshot(
                (snapshot) => {
                    if (snapshot.roundId !== roundOneId || snapshot.phase !== "PlayerTurns") {
                        return false;
                    }
                    const seat = findSnapshotSeat(snapshot, joinedA.seatId);
                    if (seat === undefined || seat.hands.length !== 2 || seat.activeHandId !== splitHandOneId) {
                        return false;
                    }
                    const doubledHand = requireHand(seat, splitHandZeroId);
                    const activeHand = requireHand(seat, splitHandOneId);
                    return (
                        doubledHand.betChips === BET_CHIPS * 2 &&
                        doubledHand.isResolved === true &&
                        doubledHand.score === 20 &&
                        faceUpCardCodes(doubledHand.cards).join(",") === "8h,3d,9c" &&
                        activeHand.score === 13 &&
                        faceUpCardCodes(activeHand.cards).join(",") === "8s,5h"
                    );
                },
                "A doubled hand and active second hand",
                STATE_TIMEOUT_MS,
            ),
        );
        const doubleSeatA = requireSnapshotSeat(snapshotAfterDoubleA, joinedA.seatId);
        expect(faceUpCardCodes(requireHand(doubleSeatA, splitHandZeroId).cards)).toEqual(["8h", "3d", "9c"]);
        expect(faceUpCardCodes(requireHand(doubleSeatA, splitHandOneId).cards)).toEqual(["8s", "5h"]);
        const stateAfterDoubleA = await withState(playerA, "wait for balance after double", () =>
            playerA.waitForPrivateState(
                (state) =>
                    state.balanceHalfChips ===
                        OPENING_BALANCE_HALF_CHIPS -
                            BET_HALF_CHIPS -
                            INSURANCE_HALF_CHIPS -
                            BET_HALF_CHIPS -
                            BET_HALF_CHIPS &&
                    state.legalActions.canHit === true &&
                    state.legalActions.canStand === true,
                "A state after double",
                STATE_TIMEOUT_MS,
            ),
        );
        expect(stateAfterDoubleA.balanceHalfChips).toBe(
            OPENING_BALANCE_HALF_CHIPS - BET_HALF_CHIPS - INSURANCE_HALF_CHIPS - BET_HALF_CHIPS - BET_HALF_CHIPS,
        );

        await assertControlMatches(playerA, "hitButton", stateAfterDoubleA.legalActions.canHit);
        await clickAndWaitForAck(playerA, "hitButton");
        const snapshotAfterHit = await withState(playerA, "wait for hit on hand 1", () =>
            playerA.waitForSnapshot(
                (snapshot) => {
                    if (snapshot.roundId !== roundOneId || snapshot.phase !== "PlayerTurns") {
                        return false;
                    }
                    const seat = findSnapshotSeat(snapshot, joinedA.seatId);
                    if (seat === undefined || seat.activeHandId !== splitHandOneId) {
                        return false;
                    }
                    const activeHand = requireHand(seat, splitHandOneId);
                    return (
                        activeHand.score === 17 &&
                        activeHand.isResolved === false &&
                        faceUpCardCodes(activeHand.cards).join(",") === "8s,5h,4d"
                    );
                },
                "A hit result",
                STATE_TIMEOUT_MS,
            ),
        );
        const hitSeatA = requireSnapshotSeat(snapshotAfterHit, joinedA.seatId);
        expect(faceUpCardCodes(requireHand(hitSeatA, splitHandOneId).cards)).toEqual(["8s", "5h", "4d"]);
        const stateAfterHitA = await withState(playerA, "wait for state after hit", () =>
            playerA.waitForPrivateState(
                (state) =>
                    state.seatIndex === joinedA.seatIndex &&
                    state.balanceHalfChips ===
                        OPENING_BALANCE_HALF_CHIPS -
                            BET_HALF_CHIPS -
                            INSURANCE_HALF_CHIPS -
                            BET_HALF_CHIPS -
                            BET_HALF_CHIPS &&
                    state.legalActions.canStand === true &&
                    state.legalActions.canHit === true,
                "A state after hit",
                STATE_TIMEOUT_MS,
            ),
        );
        expect(stateAfterHitA.balanceHalfChips).toBe(
            OPENING_BALANCE_HALF_CHIPS - BET_HALF_CHIPS - INSURANCE_HALF_CHIPS - BET_HALF_CHIPS - BET_HALF_CHIPS,
        );
        await assertControlMatches(playerA, "standButton", stateAfterHitA.legalActions.canStand);
        await clickAndWaitForAck(playerA, "standButton");

        const turnSnapshotB = await withState(playerB, "wait for B's first turn", () =>
            playerB.waitForSnapshot(
                (snapshot) =>
                    snapshot.roundId === roundOneId &&
                    snapshot.phase === "PlayerTurns" &&
                    snapshot.actingSeatIndex === joinedB.seatIndex,
                "B first turn",
                TURN_TIMEOUT_MS,
            ),
        );
        const turnSeatB = requireSnapshotSeat(turnSnapshotB, joinedB.seatId);
        expect(turnSeatB.hands).toHaveLength(1);
        expect(faceUpCardCodes(turnSeatB.hands[0].cards)).toEqual(["5c", "6d"]);
        expect(turnSeatB.hands[0].score).toBe(11);
        const bTurnState = await withState(playerB, "wait for B turn legal actions", () =>
            playerB.waitForPrivateState(
                (state) =>
                    state.seatIndex === joinedB.seatIndex &&
                    state.balanceHalfChips === OPENING_BALANCE_HALF_CHIPS - BET_HALF_CHIPS &&
                    state.legalActions.canDouble === true &&
                    state.legalActions.canHit === true &&
                    state.legalActions.canStand === true,
                "B turn legal actions",
                STATE_TIMEOUT_MS,
            ),
        );
        expect(bTurnState.legalActions.canDouble).toBe(true);
        await assertControlMatches(playerB, "doubleButton", bTurnState.legalActions.canDouble);

        const wsCloseCountBefore = playerB.wsCloseCount;
        await clickControl(playerB, "settingsButton", UI_TIMEOUT_MS);
        const backButtonInfo = await withState(playerB, "wait for backButton in Settings", () =>
            waitForGuiControl(playerB.page, "backButton", { timeoutMs: UI_TIMEOUT_MS }),
        );
        expect(backButtonInfo.found).toBe(true);
        expect(backButtonInfo.visible).toBe(true);
        expect(backButtonInfo.enabled).toBe(true);
        expect(
            playerB.wsCloseCount,
            `${playerB.name} WebSocket closed when opening Settings.\n${playerB.describeState()}`,
        ).toBe(wsCloseCountBefore);

        await clickControl(playerB, "backButton", UI_TIMEOUT_MS);
        const returnedDoubleInfo = await waitForClickableControl(playerB, "doubleButton");
        expect(await readCameraPosition(playerB.page)).toEqual(viewB);
        expect(returnedDoubleInfo.found).toBe(true);
        expect(returnedDoubleInfo.visible).toBe(true);
        expect(returnedDoubleInfo.enabled).toBe(true);
        expect(
            playerB.wsCloseCount,
            `${playerB.name} WebSocket closed during the Settings round-trip.\n${playerB.describeState()}`,
        ).toBe(wsCloseCountBefore);

        await clickAndWaitForAck(playerB, "doubleButton");

        const { settledA, settledB } = await waitForSettlementOnBoth(playerA, playerB, roundOneId);
        expect(settledA.roundId).toBe(roundOneId);
        expect(settledB.roundId).toBe(roundOneId);
        expect(settledA.roundNumber).toBe(1);
        expect(settledB.roundNumber).toBe(1);
        expect(faceUpCardCodes(settledA.dealer.cards)).toEqual(["6c", "As"]);
        expect(faceUpCardCodes(settledB.dealer.cards)).toEqual(["6c", "As"]);
        expect(settledA.dealer.visibleScore).toBe(17);
        expect(settledA.dealer.visibleIsSoft).toBe(true);

        const settledSeatA = requireSettledSeat(settledA, joinedA.seatId);
        expect(settledSeatA.insuranceDecision).toBe("taken");
        expect(settledSeatA.insuranceHalfChips).toBe(INSURANCE_HALF_CHIPS);
        expect(settledSeatA.insurancePayoutHalfChips).toBe(0);
        const settledHandZeroA = requireHand(settledSeatA, splitHandZeroId);
        expect(faceUpCardCodes(settledHandZeroA.cards)).toEqual(["8h", "3d", "9c"]);
        expect(settledHandZeroA.score).toBe(20);
        expect(settledHandZeroA.betChips).toBe(BET_CHIPS * 2);
        expect(settledHandZeroA.isResolved).toBe(true);
        expect(settledHandZeroA.result).toBe(GameResult.PlayerWins);
        expect(settledHandZeroA.payoutHalfChips).toBe(200);
        const settledHandOneA = requireHand(settledSeatA, splitHandOneId);
        expect(faceUpCardCodes(settledHandOneA.cards)).toEqual(["8s", "5h", "4d"]);
        expect(settledHandOneA.score).toBe(17);
        expect(settledHandOneA.betChips).toBe(BET_CHIPS);
        expect(settledHandOneA.isResolved).toBe(true);
        expect(settledHandOneA.result).toBe(GameResult.Push);
        expect(settledHandOneA.payoutHalfChips).toBe(50);
        const stakeAndPayoutA = computeSeatStakeAndPayout(settledSeatA);
        expect(stakeAndPayoutA.stakeHalfChips).toBe(175);
        expect(stakeAndPayoutA.payoutHalfChips).toBe(250);
        expect(OPENING_BALANCE_HALF_CHIPS - stakeAndPayoutA.stakeHalfChips + stakeAndPayoutA.payoutHalfChips).toBe(
            A_ROUND_ONE_BALANCE_HALF_CHIPS,
        );

        const settledSeatB = requireSettledSeat(settledB, joinedB.seatId);
        expect(settledSeatB.insuranceDecision).toBe("declined");
        expect(settledSeatB.insuranceHalfChips).toBe(0);
        expect(settledSeatB.hands).toHaveLength(1);
        const settledHandB = settledSeatB.hands[0];
        expect(faceUpCardCodes(settledHandB.cards)).toEqual(["5c", "6d", "10h"]);
        expect(settledHandB.score).toBe(21);
        expect(settledHandB.betChips).toBe(BET_CHIPS * 2);
        expect(settledHandB.isResolved).toBe(true);
        expect(settledHandB.result).toBe(GameResult.PlayerWins);
        expect(settledHandB.payoutHalfChips).toBe(200);
        const stakeAndPayoutB = computeSeatStakeAndPayout(settledSeatB);
        expect(stakeAndPayoutB.stakeHalfChips).toBe(100);
        expect(stakeAndPayoutB.payoutHalfChips).toBe(200);
        expect(OPENING_BALANCE_HALF_CHIPS - stakeAndPayoutB.stakeHalfChips + stakeAndPayoutB.payoutHalfChips).toBe(
            B_ROUND_ONE_BALANCE_HALF_CHIPS,
        );

        const finalRoundOneStateA = await withState(playerA, "wait for round 1 final balance", () =>
            playerA.waitForPrivateState(
                (state) => state.balanceHalfChips === A_ROUND_ONE_BALANCE_HALF_CHIPS,
                `round 1 balance ${A_ROUND_ONE_BALANCE_HALF_CHIPS} for A`,
                STATE_TIMEOUT_MS,
            ),
        );
        const finalRoundOneStateB = await withState(playerB, "wait for round 1 final balance", () =>
            playerB.waitForPrivateState(
                (state) => state.balanceHalfChips === B_ROUND_ONE_BALANCE_HALF_CHIPS,
                `round 1 balance ${B_ROUND_ONE_BALANCE_HALF_CHIPS} for B`,
                STATE_TIMEOUT_MS,
            ),
        );
        expect(finalRoundOneStateA.balanceHalfChips).toBe(A_ROUND_ONE_BALANCE_HALF_CHIPS);
        expect(finalRoundOneStateB.balanceHalfChips).toBe(B_ROUND_ONE_BALANCE_HALF_CHIPS);

        const roundTwoBettingA = await withState(playerA, "wait for round 2 Betting", () =>
            playerA.waitForSnapshot(
                (snapshot) => snapshot.phase === "Betting" && snapshot.roundNumber >= 2,
                "round 2 Betting window",
                NEXT_BETTING_TIMEOUT_MS,
            ),
        );
        const roundTwoBettingB = await withState(playerB, "wait for round 2 Betting", () =>
            playerB.waitForSnapshot(
                (snapshot) => snapshot.phase === "Betting" && snapshot.roundNumber >= 2,
                "round 2 Betting window",
                NEXT_BETTING_TIMEOUT_MS,
            ),
        );
        expect(roundTwoBettingA.roundNumber).toBe(2);
        expect(roundTwoBettingB.roundNumber).toBe(2);
        expect(roundTwoBettingA.roundId).toBe(roundTwoBettingB.roundId);
        const roundTwoId = roundTwoBettingA.roundId;

        const roundTwoStateA = await withState(playerA, "wait for round 2 betting state", () =>
            playerA.waitForPrivateState(
                (state) =>
                    state.legalActions.canBet === true &&
                    state.legalActions.canSameBet === true &&
                    state.balanceHalfChips === A_ROUND_ONE_BALANCE_HALF_CHIPS,
                "A round 2 betting state",
                STATE_TIMEOUT_MS,
            ),
        );
        expect(roundTwoStateA.balanceHalfChips).toBe(A_ROUND_ONE_BALANCE_HALF_CHIPS);
        const roundTwoStateB = await withState(playerB, "wait for round 2 betting state", () =>
            playerB.waitForPrivateState(
                (state) =>
                    state.legalActions.canBet === true &&
                    state.legalActions.canPass === true &&
                    state.balanceHalfChips === B_ROUND_ONE_BALANCE_HALF_CHIPS,
                "B round 2 betting state",
                STATE_TIMEOUT_MS,
            ),
        );
        expect(roundTwoStateB.balanceHalfChips).toBe(B_ROUND_ONE_BALANCE_HALF_CHIPS);
        await waitForGuiControl(playerB.page, "betPanel", { enabled: false, timeoutMs: UI_TIMEOUT_MS });
        await assertControlMatches(playerB, "passBetButton", roundTwoStateB.legalActions.canPass);
        await assertControlMatches(playerA, "sameBetButton", roundTwoStateA.legalActions.canSameBet);

        // Give Babylon GUI one frame after revealing betPanel so onlineActionsRow settles its measure.
        await playerB.page.waitForTimeout(100);
        await clickAndWaitForAck(playerB, "passBetButton");
        const snapshotAfterPass = await withState(playerB, "wait for B passed round 2", () =>
            playerB.waitForSnapshot(
                (snapshot) => {
                    if (snapshot.roundId !== roundTwoId) {
                        return false;
                    }
                    const seat = findSnapshotSeat(snapshot, joinedB.seatId);
                    return seat !== undefined && seat.passedThisRound === true && seat.betChips === 0;
                },
                "B passed round 2",
                STATE_TIMEOUT_MS,
            ),
        );
        const passedSeatB = requireSnapshotSeat(snapshotAfterPass, joinedB.seatId);
        expect(passedSeatB.passedThisRound).toBe(true);
        expect(passedSeatB.betChips).toBe(0);
        const stateAfterPassB = await withState(playerB, "wait for B state after pass", () =>
            playerB.waitForPrivateState(
                (state) =>
                    state.balanceHalfChips === B_ROUND_ONE_BALANCE_HALF_CHIPS && state.legalActions.canPass === false,
                "B state after pass",
                STATE_TIMEOUT_MS,
            ),
        );
        expect(stateAfterPassB.balanceHalfChips).toBe(B_ROUND_ONE_BALANCE_HALF_CHIPS);

        await clickAndWaitForAck(playerA, "sameBetButton");
        const snapshotAfterSameBet = await withState(playerA, "wait for A same bet applied", () =>
            playerA.waitForSnapshot(
                (snapshot) => {
                    if (snapshot.roundId !== roundTwoId) {
                        return false;
                    }
                    const seat = findSnapshotSeat(snapshot, joinedA.seatId);
                    return seat !== undefined && seat.betChips === BET_CHIPS && seat.hasBetThisRound === true;
                },
                "A same bet applied",
                STATE_TIMEOUT_MS,
            ),
        );
        const sameBetSeatA = requireSnapshotSeat(snapshotAfterSameBet, joinedA.seatId);
        expect(sameBetSeatA.betChips).toBe(BET_CHIPS);
        await withState(playerA, "wait for round 2 bet debit", () =>
            playerA.waitForPrivateState(
                (state) => state.balanceHalfChips === A_ROUND_ONE_BALANCE_HALF_CHIPS - BET_HALF_CHIPS,
                "A balance after round 2 bet",
                STATE_TIMEOUT_MS,
            ),
        );

        const turnSnapshotRoundTwoA = await withState(playerA, "wait for A's round 2 turn", () =>
            playerA.waitForSnapshot(
                (snapshot) =>
                    snapshot.roundId === roundTwoId &&
                    snapshot.phase === "PlayerTurns" &&
                    snapshot.actingSeatIndex === joinedA.seatIndex,
                "A round 2 turn",
                TURN_TIMEOUT_MS,
            ),
        );
        const roundTwoTurnSeatA = requireSnapshotSeat(turnSnapshotRoundTwoA, joinedA.seatId);
        expect(roundTwoTurnSeatA.hands).toHaveLength(1);
        expect(faceUpCardCodes(roundTwoTurnSeatA.hands[0].cards)).toEqual(["10d", "6h"]);
        expect(roundTwoTurnSeatA.hands[0].score).toBe(16);
        const roundTwoTurnStateA = await withState(playerA, "wait for A round 2 turn legal actions", () =>
            playerA.waitForPrivateState(
                (state) =>
                    state.seatIndex === joinedA.seatIndex &&
                    state.balanceHalfChips === A_ROUND_ONE_BALANCE_HALF_CHIPS - BET_HALF_CHIPS &&
                    state.legalActions.canStand === true &&
                    state.legalActions.leaveRequiresWarning === true,
                "A round 2 turn legal actions",
                STATE_TIMEOUT_MS,
            ),
        );
        expect(roundTwoTurnStateA.legalActions.canStand).toBe(true);
        await assertControlMatches(playerA, "leaveButton", roundTwoTurnStateA.legalActions.canLeave);

        await clickControl(playerA, "leaveButton", UI_TIMEOUT_MS);
        const confirmTitleInfo = await withState(playerA, "wait for leave confirmation", () =>
            waitForGuiControl(playerA.page, "confirmTitle", { enabled: false, timeoutMs: UI_TIMEOUT_MS }),
        );
        expect(confirmTitleInfo.found).toBe(true);
        expect(confirmTitleInfo.visible).toBe(true);
        expect(confirmTitleInfo.text).toBe("Leave table?");
        const yesButtonInfo = await waitForClickableControl(playerA, "yesButton");
        expect(yesButtonInfo.found).toBe(true);
        expect(yesButtonInfo.visible).toBe(true);
        expect(yesButtonInfo.enabled).toBe(true);

        await clickControl(playerA, "yesButton", UI_TIMEOUT_MS);
        const sitDownAfterLeave = await withState(playerA, "wait for Solo welcome after leaving", () =>
            waitForGuiControl(playerA.page, "sitDownButton", { timeoutMs: UI_TIMEOUT_MS }),
        );
        expect(sitDownAfterLeave.found).toBe(true);
        expect(sitDownAfterLeave.visible).toBe(true);
        expect(sitDownAfterLeave.enabled).toBe(true);

        const settledRoundTwo = await withState(playerB, "wait for round 2 round_settled", () =>
            playerB.waitForRoundSettled(roundTwoId, ROUND_AND_SETTLEMENT_DEADLINE_MS),
        );
        expect(settledRoundTwo.roundId).toBe(roundTwoId);
        expect(settledRoundTwo.roundNumber).toBe(2);
        expect(faceUpCardCodes(settledRoundTwo.dealer.cards)).toEqual(["9d", "7s", "2c"]);
        expect(settledRoundTwo.dealer.visibleScore).toBe(18);
        const settledRoundTwoSeatA = requireSettledSeat(settledRoundTwo, joinedA.seatId);
        expect(settledRoundTwoSeatA.betChips).toBe(BET_CHIPS);
        expect(settledRoundTwoSeatA.hands).toHaveLength(1);
        const stoodRoundTwoHandA = settledRoundTwoSeatA.hands[0];
        expect(faceUpCardCodes(stoodRoundTwoHandA.cards)).toEqual(["10d", "6h"]);
        expect(stoodRoundTwoHandA.score).toBe(16);
        expect(stoodRoundTwoHandA.isResolved).toBe(true);
        expect(stoodRoundTwoHandA.result).toBe(GameResult.DealerWins);
        expect(stoodRoundTwoHandA.payoutHalfChips).toBe(0);
        const settledRoundTwoSeatB = requireSettledSeat(settledRoundTwo, joinedB.seatId);
        expect(settledRoundTwoSeatB.betChips).toBe(0);
        expect(settledRoundTwoSeatB.hands).toEqual([]);
        expect(computeSeatStakeAndPayout(settledRoundTwoSeatB)).toEqual({ stakeHalfChips: 0, payoutHalfChips: 0 });

        const roundThreeBettingB = await withState(playerB, "wait for round 3 Betting", () =>
            playerB.waitForSnapshot(
                (snapshot) => snapshot.phase === "Betting" && snapshot.roundNumber >= 3,
                "round 3 Betting window",
                NEXT_BETTING_TIMEOUT_MS,
            ),
        );
        expect(roundThreeBettingB.roundNumber).toBe(3);
        expect(roundThreeBettingB.seats).toHaveLength(1);
        const roundThreeSeatB = requireSnapshotSeat(roundThreeBettingB, joinedB.seatId);
        expect(roundThreeSeatB.status).toBe("occupied");
        expect(roundThreeSeatB.betChips).toBe(0);
        const roundThreeStateB = await withState(playerB, "wait for round 3 Betting state", () =>
            playerB.waitForPrivateState(
                (state) =>
                    state.seatIndex === joinedB.seatIndex &&
                    state.balanceHalfChips === B_ROUND_ONE_BALANCE_HALF_CHIPS &&
                    state.legalActions.canBet === true &&
                    state.legalActions.leaveRequiresWarning === false,
                "B round 3 Betting state",
                STATE_TIMEOUT_MS,
            ),
        );
        expect(roundThreeStateB.balanceHalfChips).toBe(B_ROUND_ONE_BALANCE_HALF_CHIPS);
        expect(roundThreeStateB.legalActions.canBet).toBe(true);
        expect(roundThreeStateB.legalActions.leaveRequiresWarning).toBe(false);
        await assertControlMatches(playerB, "leaveButton", roundThreeStateB.legalActions.canLeave);

        await clickControl(playerB, "leaveButton", UI_TIMEOUT_MS);
        const confirmAfterIdleLeave = await withState(playerB, "read confirmTitle after idle leave", () =>
            readGuiControl(playerB.page, "confirmTitle"),
        );
        expect(confirmAfterIdleLeave.found && confirmAfterIdleLeave.visible).toBe(false);
        const sitDownAfterIdleLeave = await withState(playerB, "wait for Solo welcome after idle leave", () =>
            waitForGuiControl(playerB.page, "sitDownButton", { timeoutMs: UI_TIMEOUT_MS }),
        );
        expect(sitDownAfterIdleLeave.found).toBe(true);
        expect(sitDownAfterIdleLeave.visible).toBe(true);
        expect(sitDownAfterIdleLeave.enabled).toBe(true);
        const confirmAfterWelcome = await withState(playerB, "check no ConfirmDialog on Solo welcome", () =>
            readGuiControl(playerB.page, "confirmTitle"),
        );
        expect(confirmAfterWelcome.found && confirmAfterWelcome.visible).toBe(false);

        for (const player of players) {
            player.assertNoHiddenCardLeaks();
            player.assertNoPageErrors();
            player.assertNoSequenceErrors();
            expect(player.actionErrors, `${player.name} had action errors.\n${player.describeState()}`).toEqual([]);
        }
    } finally {
        await Promise.all(players.map((player) => player.close()));
        await stack.cleanup();
    }
});
