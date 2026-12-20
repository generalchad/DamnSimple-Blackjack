import { expect, test, type Browser } from "@playwright/test";
import type { PrivatePlayerState, PublicSeatView, PublicTableSnapshot, TableEvent } from "../src/multiplayer/Protocol";
import {
    clickGuiControl,
    placeBetViaChips,
    readGuiControl,
    waitForGuiControl,
    waitForWelcomeReady,
    type GuiControlInfo,
} from "./helpers/BabylonGui";
import { LocalMultiplayerStack } from "./helpers/Harness";
import { computeSeatStakeAndPayout, PlayerSession } from "./helpers/PlayerSession";

// Two software-rendered tables can spend the entire live turn on a reload at desktop resolution.
test.use({ viewport: { width: 960, height: 540 } });

const BET_CHIPS = 25;
const BET_HALF_CHIPS = BET_CHIPS * 2;
const OPENING_BALANCE_HALF_CHIPS = 2_000;
const POST_BET_BALANCE_HALF_CHIPS = OPENING_BALANCE_HALF_CHIPS - BET_HALF_CHIPS;
const FIXED_DEAL_SHOE = ["6h", "10h", "10c", "9s", "6d", "8d"] as const;
const ROUND_AND_SETTLEMENT_DEADLINE_MS = 60_000;
const POLL_INTERVAL_MS = 50;
const JOIN_TIMEOUT_MS = 30_000;
const UI_TIMEOUT_MS = 10_000;
const STATE_TIMEOUT_MS = 5_000;
const TURN_TIMEOUT_MS = 15_000;
const NEXT_BETTING_TIMEOUT_MS = 20_000;
const RECONNECT_TIMEOUT_MS = 45_000;

type RoundSettledEvent = Extract<TableEvent, { type: "round_settled" }>;

interface ActingTurn {
    readonly snapshot: PublicTableSnapshot;
    readonly privateState: PrivatePlayerState;
}

interface PlayerIdentity {
    readonly guestId: string;
    readonly tableId: string;
    readonly seatId: string;
    readonly seatIndex: number;
    readonly roundId: string;
    readonly balanceHalfChips: number;
    readonly wsConnectCount: number;
}

interface JoinedPlayers {
    readonly stateA: PrivatePlayerState;
    readonly stateB: PrivatePlayerState;
}

interface BettingWindow {
    readonly roundId: string;
    readonly snapshotA: PublicTableSnapshot;
    readonly snapshotB: PublicTableSnapshot;
}

interface SettledBalanceCheck {
    readonly expectedFinalHalfChips: number;
    readonly finalState: PrivatePlayerState;
}

interface PostSettlementRecord {
    readonly balanceHalfChips: number;
    readonly roundId: string;
    readonly tableId: string;
    readonly wsConnectCount: number;
    readonly guestId: string;
    readonly seatId: string;
}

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

async function placeBet(player: PlayerSession, chips: number): Promise<void> {
    await withState(player, `place a ${chips}-chip bet`, () => placeBetViaChips(player.page, chips));
}

async function clickControl(player: PlayerSession, controlName: string, timeoutMs: number): Promise<void> {
    await withState(player, `click ${controlName}`, () => clickGuiControl(player.page, controlName, { timeoutMs }));
}

async function waitForStandButtonDisabled(player: PlayerSession, timeoutMs: number): Promise<GuiControlInfo> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        const info = await withState(player, "read standButton", () => readGuiControl(player.page, "standButton"));
        if (!info.enabled) {
            return info;
        }
        if (Date.now() >= deadline) {
            throw new Error(
                `Player ${player.name}: standButton stayed enabled while waiting for the non-acting player.\n${player.describeState()}`,
            );
        }
        await sleep(POLL_INTERVAL_MS);
    }
}

function requireSnapshotSeat(snapshot: PublicTableSnapshot, seatId: string): PublicSeatView {
    const seat = snapshot.seats.find((candidate) => candidate.seatId === seatId);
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

async function openPlayers(
    browser: Browser,
    clientUrl: string,
    players: PlayerSession[],
): Promise<{ playerA: PlayerSession; playerB: PlayerSession }> {
    const playerA = await PlayerSession.create(browser, "A");
    players.push(playerA);
    const playerB = await PlayerSession.create(browser, "B");
    players.push(playerB);
    await playerA.goto(clientUrl);
    await playerB.goto(clientUrl);
    return { playerA, playerB };
}

async function joinBoth(playerA: PlayerSession, playerB: PlayerSession): Promise<JoinedPlayers> {
    await playerA.joinOnline(JOIN_TIMEOUT_MS);
    await playerB.joinOnline(JOIN_TIMEOUT_MS);
    const welcomeA = await withState(playerA, "wait for welcome after join", () =>
        playerA.waitForWelcome(1, STATE_TIMEOUT_MS),
    );
    const welcomeB = await withState(playerB, "wait for welcome after join", () =>
        playerB.waitForWelcome(1, STATE_TIMEOUT_MS),
    );
    const stateA = await withState(playerA, "wait for private state after join", () =>
        playerA.waitForPrivateState(() => true, "state after join", STATE_TIMEOUT_MS),
    );
    const stateB = await withState(playerB, "wait for private state after join", () =>
        playerB.waitForPrivateState(() => true, "state after join", STATE_TIMEOUT_MS),
    );

    expect(welcomeA.tableId, `${playerA.name} welcome table.\n${playerA.describeState()}`).toBe(welcomeB.tableId);
    expect(welcomeA.guestId, `${playerA.name} welcome guest.\n${playerA.describeState()}`).not.toBe(welcomeB.guestId);
    expect(stateA.tableId, `${playerA.name} private table.\n${playerA.describeState()}`).toBe(welcomeA.tableId);
    expect(stateB.tableId, `${playerB.name} private table.\n${playerB.describeState()}`).toBe(welcomeB.tableId);
    expect(stateA.guestId, `${playerA.name} private guest.\n${playerA.describeState()}`).toBe(welcomeA.guestId);
    expect(stateB.guestId, `${playerB.name} private guest.\n${playerB.describeState()}`).toBe(welcomeB.guestId);
    expect(stateA.seatId, `${playerA.name} seat.\n${playerA.describeState()}`).not.toBe(stateB.seatId);
    expect(stateA.seatIndex, `${playerA.name} seat index.\n${playerA.describeState()}`).not.toBe(stateB.seatIndex);
    expect(stateA.balanceHalfChips, `${playerA.name} opening balance.\n${playerA.describeState()}`).toBe(
        OPENING_BALANCE_HALF_CHIPS,
    );
    expect(stateB.balanceHalfChips, `${playerB.name} opening balance.\n${playerB.describeState()}`).toBe(
        OPENING_BALANCE_HALF_CHIPS,
    );
    return { stateA, stateB };
}

async function waitForBettingWithBothSeats(playerA: PlayerSession, playerB: PlayerSession): Promise<BettingWindow> {
    const snapshotA = await withState(playerA, "wait for Betting window with both seats", () =>
        playerA.waitForSnapshot(
            (snapshot) => snapshot.phase === "Betting" && snapshot.seats.length === 2,
            "Betting window with both seats",
            STATE_TIMEOUT_MS,
        ),
    );
    const snapshotB = await withState(playerB, "wait for Betting window with both seats", () =>
        playerB.waitForSnapshot(
            (snapshot) => snapshot.phase === "Betting" && snapshot.seats.length === 2,
            "Betting window with both seats",
            STATE_TIMEOUT_MS,
        ),
    );
    expect(snapshotA.roundId, `${playerA.name} betting round.\n${playerA.describeState()}`).toBe(snapshotB.roundId);
    expect(snapshotA.tableId, `${playerA.name} betting table.\n${playerA.describeState()}`).toBe(snapshotB.tableId);
    return { roundId: snapshotA.roundId, snapshotA, snapshotB };
}

async function placeBetAndWaitForDebit(player: PlayerSession, openingBalanceHalfChips: number): Promise<void> {
    const ackIndexBefore = player.acks.length - 1;
    await placeBet(player, BET_CHIPS);
    const ack = await withState(player, "wait for bet action_ack", () =>
        player.waitForAck(ackIndexBefore, STATE_TIMEOUT_MS),
    );
    expect(ack.type).toBe("action_ack");
    expect(ack.requestId.length).toBeGreaterThan(0);
    await withState(player, "wait for balance debit after bet", () =>
        player.waitForPrivateState(
            (state) => state.balanceHalfChips === openingBalanceHalfChips - BET_HALF_CHIPS,
            `balance debited to ${openingBalanceHalfChips - BET_HALF_CHIPS}`,
            STATE_TIMEOUT_MS,
        ),
    );
}

async function placeBothBets(
    playerA: PlayerSession,
    playerB: PlayerSession,
    joined: JoinedPlayers,
    window: BettingWindow,
): Promise<void> {
    expect(joined.stateA.balanceHalfChips).toBe(OPENING_BALANCE_HALF_CHIPS);
    expect(joined.stateB.balanceHalfChips).toBe(OPENING_BALANCE_HALF_CHIPS);
    await placeBetAndWaitForDebit(playerA, joined.stateA.balanceHalfChips);
    expect(playerB.latestPhase, `${playerB.name} phase before B bets.\n${playerB.describeState()}`).toBe("Betting");
    expect(playerB.latestRoundId, `${playerB.name} round before B bets.\n${playerB.describeState()}`).toBe(
        window.roundId,
    );
    await placeBetAndWaitForDebit(playerB, joined.stateB.balanceHalfChips);
    await withState(playerA, "wait for A balance while dealing", () =>
        playerA.waitForPrivateState(
            (state) => state.balanceHalfChips === joined.stateA.balanceHalfChips - BET_HALF_CHIPS,
            `A balance ${joined.stateA.balanceHalfChips - BET_HALF_CHIPS}`,
            STATE_TIMEOUT_MS,
        ),
    );
}

async function waitForActingTurn(
    player: PlayerSession,
    seatIndex: number,
    timeoutMs = TURN_TIMEOUT_MS,
): Promise<ActingTurn> {
    const snapshot = await withState(player, `wait for PlayerTurns with acting seat ${seatIndex}`, () =>
        player.waitForSnapshot(
            (candidate) =>
                candidate.phase === "PlayerTurns" &&
                candidate.actingSeatIndex === seatIndex &&
                candidate.seats.some((seat) => seat.seatIndex === seatIndex),
            `PlayerTurns with acting seat ${seatIndex}`,
            timeoutMs,
        ),
    );
    const privateState = await withState(player, `wait for canStand on seat ${seatIndex}`, () =>
        player.waitForPrivateState(
            (state) => state.seatIndex === seatIndex && state.legalActions.canStand === true,
            `canStand on seat ${seatIndex}`,
            STATE_TIMEOUT_MS,
        ),
    );
    await withState(player, "wait for standButton", () =>
        waitForGuiControl(player.page, "standButton", { timeoutMs: UI_TIMEOUT_MS }),
    );
    return { snapshot, privateState };
}

function captureTurnIdentity(
    player: PlayerSession,
    turn: ActingTurn,
    expectedBalanceHalfChips: number,
): PlayerIdentity {
    const { snapshot, privateState } = turn;
    const seat = requireSnapshotSeat(snapshot, privateState.seatId);
    expect(privateState.balanceHalfChips, `${player.name} acting balance.\n${player.describeState()}`).toBe(
        expectedBalanceHalfChips,
    );
    expect(snapshot.tableId, `${player.name} snapshot table.\n${player.describeState()}`).toBe(privateState.tableId);
    expect(seat.betChips, `${player.name} wager.\n${player.describeState()}`).toBe(BET_CHIPS);
    expect(seat.hands[0]?.betChips, `${player.name} hand wager.\n${player.describeState()}`).toBe(BET_CHIPS);
    return {
        guestId: privateState.guestId,
        tableId: privateState.tableId,
        seatId: privateState.seatId,
        seatIndex: privateState.seatIndex,
        roundId: snapshot.roundId,
        balanceHalfChips: privateState.balanceHalfChips,
        wsConnectCount: player.wsConnectCount,
    };
}

function assertRecoveredIdentity(
    player: PlayerSession,
    identity: PlayerIdentity,
    snapshot: PublicTableSnapshot,
    privateState: PrivatePlayerState,
): void {
    const context = `${player.name} recovery.\n${player.describeState()}`;
    expect(privateState.guestId, context).toBe(identity.guestId);
    expect(privateState.tableId, context).toBe(identity.tableId);
    expect(privateState.seatId, context).toBe(identity.seatId);
    expect(privateState.seatIndex, context).toBe(identity.seatIndex);
    expect(privateState.balanceHalfChips, context).toBe(identity.balanceHalfChips);
    expect(snapshot.tableId, context).toBe(identity.tableId);
    expect(snapshot.roundId, context).toBe(identity.roundId);
    const seat = requireSnapshotSeat(snapshot, identity.seatId);
    expect(seat.betChips, context).toBe(BET_CHIPS);
    expect(seat.hands[0]?.betChips, context).toBe(BET_CHIPS);
}

function welcomeMessageIndex(player: PlayerSession, welcomeOrdinal: number): number {
    let seen = 0;
    for (let index = 0; index < player.serverMessages.length; index += 1) {
        if (player.serverMessages[index].type === "welcome") {
            seen += 1;
            if (seen === welcomeOrdinal) {
                return index;
            }
        }
    }
    return -1;
}

async function waitForReconnect(
    player: PlayerSession,
    wsConnectsBefore: number,
    timeoutMs: number,
    label: string,
): Promise<void> {
    const welcomeOrdinal = wsConnectsBefore + 1;
    await withState(player, `${label}: wait for welcome #${welcomeOrdinal}`, () =>
        player.waitForWelcome(welcomeOrdinal, timeoutMs),
    );
    const welcomeIndex = welcomeMessageIndex(player, welcomeOrdinal);
    if (welcomeIndex < 0) {
        throw new Error(
            `Player ${player.name}: welcome #${welcomeOrdinal} was not recorded in server messages.\n${player.describeState()}`,
        );
    }
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        const afterWelcome = player.serverMessages.slice(welcomeIndex + 1);
        const receivedSnapshot = afterWelcome.some((message) => message.type === "snapshot");
        const receivedPrivateState = afterWelcome.some((message) => message.type === "private_state");
        if (receivedSnapshot && receivedPrivateState) {
            return;
        }
        if (Date.now() >= deadline) {
            throw new Error(
                `Player ${player.name}: timed out after ${timeoutMs} ms waiting for snapshot and private_state after ${label}.\n${player.describeState()}`,
            );
        }
        await sleep(POLL_INTERVAL_MS);
    }
}

async function standAndWaitForAck(player: PlayerSession): Promise<void> {
    const ackIndexBefore = player.acks.length - 1;
    await clickControl(player, "standButton", UI_TIMEOUT_MS);
    const ack = await withState(player, "wait for stand action_ack", () =>
        player.waitForAck(ackIndexBefore, STATE_TIMEOUT_MS),
    );
    expect(ack.type).toBe("action_ack");
    await withState(player, "wait for stand to apply", () =>
        player.waitForPrivateState((state) => state.legalActions.canStand === false, "stand applied", STATE_TIMEOUT_MS),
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

async function verifyConservedSettlement(
    player: PlayerSession,
    seatId: string,
    openingBalanceHalfChips: number,
    settledEvent: RoundSettledEvent,
): Promise<SettledBalanceCheck> {
    const settledSeat = requireSettledSeat(settledEvent, seatId);
    const stakeAndPayout = computeSeatStakeAndPayout(settledSeat);
    expect(stakeAndPayout.stakeHalfChips, `${player.name} stake.\n${player.describeState()}`).toBe(BET_HALF_CHIPS);
    const expectedFinalHalfChips =
        openingBalanceHalfChips - stakeAndPayout.stakeHalfChips + stakeAndPayout.payoutHalfChips;
    const finalState = await withState(player, `wait for conserved balance ${expectedFinalHalfChips}`, () =>
        player.waitForPrivateState(
            (state) => state.seatId === seatId && state.balanceHalfChips === expectedFinalHalfChips,
            `conserved balance ${expectedFinalHalfChips} for seat ${seatId}`,
            STATE_TIMEOUT_MS,
        ),
    );
    expect(finalState.balanceHalfChips, `${player.name} final balance.\n${player.describeState()}`).toBe(
        expectedFinalHalfChips,
    );
    expect(finalState.balanceHalfChips).toBe(
        openingBalanceHalfChips - stakeAndPayout.stakeHalfChips + stakeAndPayout.payoutHalfChips,
    );
    return { expectedFinalHalfChips, finalState };
}

async function finishDeterministicHand(
    playerA: PlayerSession,
    playerB: PlayerSession,
    roundId: string,
    seatIdA: string,
    seatIdB: string,
    seatIndexB: number,
    openingBalanceA: number,
    openingBalanceB: number,
): Promise<void> {
    await standAndWaitForAck(playerA);
    const turnB = await waitForActingTurn(playerB, seatIndexB);
    expect(turnB.snapshot.roundId, `${playerB.name} turn round.\n${playerB.describeState()}`).toBe(roundId);
    await standAndWaitForAck(playerB);
    const { settledA, settledB } = await waitForSettlementOnBoth(playerA, playerB, roundId);
    expect(settledA.roundId, `${playerA.name} settled round.\n${playerA.describeState()}`).toBe(settledB.roundId);
    expect(settledA.roundId, `${playerA.name} settled round.\n${playerA.describeState()}`).toBe(roundId);
    await verifyConservedSettlement(playerA, seatIdA, openingBalanceA, settledA);
    await verifyConservedSettlement(playerB, seatIdB, openingBalanceB, settledB);
}

function assertCleanPlayers(players: readonly PlayerSession[]): void {
    for (const player of players) {
        player.assertNoHiddenCardLeaks();
        player.assertNoPageErrors();
        player.assertNoSequenceErrors();
        expect(player.actionErrors, `${player.name} had action errors.\n${player.describeState()}`).toEqual([]);
    }
}

test("socket drop mid-hand reconnects and keeps player A's pending turn", async ({ browser }) => {
    test.setTimeout(180_000);
    const stack = await LocalMultiplayerStack.start({ shoeCards: FIXED_DEAL_SHOE });
    const players: PlayerSession[] = [];
    try {
        const { playerA, playerB } = await openPlayers(browser, stack.clientUrl, players);
        const joined = await joinBoth(playerA, playerB);
        const window = await waitForBettingWithBothSeats(playerA, playerB);
        await placeBothBets(playerA, playerB, joined, window);

        const turnA = await waitForActingTurn(playerA, joined.stateA.seatIndex);
        const identityA = captureTurnIdentity(playerA, turnA, POST_BET_BALANCE_HALF_CHIPS);
        expect(identityA.roundId, `${playerA.name} acting round.\n${playerA.describeState()}`).toBe(window.roundId);
        expect(identityA.balanceHalfChips).toBe(POST_BET_BALANCE_HALF_CHIPS);

        const wsConnectsBefore = playerA.wsConnectCount;
        await withState(playerA, "drop the game socket", () => playerA.dropGameSocket());
        await waitForReconnect(playerA, wsConnectsBefore, RECONNECT_TIMEOUT_MS, "socket drop reconnect");
        expect(
            playerA.wsConnectCount,
            `${playerA.name} reconnect count.\n${playerA.describeState()}`,
        ).toBeGreaterThanOrEqual(wsConnectsBefore + 1);

        const recoveredSnapshotA = await withState(playerA, "wait for recovered PlayerTurns snapshot", () =>
            playerA.waitForSnapshot(
                (snapshot) =>
                    snapshot.phase === "PlayerTurns" &&
                    snapshot.actingSeatIndex === identityA.seatIndex &&
                    snapshot.roundId === identityA.roundId,
                "recovered PlayerTurns snapshot for A",
                STATE_TIMEOUT_MS,
            ),
        );
        const recoveredStateA = await withState(playerA, "wait for recovered canStand private_state", () =>
            playerA.waitForPrivateState(
                (state) => state.legalActions.canStand === true,
                "recovered canStand private_state",
                STATE_TIMEOUT_MS,
            ),
        );
        assertRecoveredIdentity(playerA, identityA, recoveredSnapshotA, recoveredStateA);
        const standReady = await withState(playerA, "wait for standButton after reconnect", () =>
            waitForGuiControl(playerA.page, "standButton", { timeoutMs: UI_TIMEOUT_MS }),
        );
        expect(standReady.enabled).toBe(true);

        await finishDeterministicHand(
            playerA,
            playerB,
            identityA.roundId,
            identityA.seatId,
            joined.stateB.seatId,
            joined.stateB.seatIndex,
            joined.stateA.balanceHalfChips,
            joined.stateB.balanceHalfChips,
        );
        assertCleanPlayers(players);
    } finally {
        await Promise.all(players.map((player) => player.close()));
        await stack.cleanup();
    }
});

test("page reload mid-hand rejoins the same seat and wager", async ({ browser }) => {
    test.setTimeout(180_000);
    const stack = await LocalMultiplayerStack.start({ shoeCards: FIXED_DEAL_SHOE });
    const players: PlayerSession[] = [];
    try {
        const { playerA, playerB } = await openPlayers(browser, stack.clientUrl, players);
        const joined = await joinBoth(playerA, playerB);
        const openingBalanceA = joined.stateA.balanceHalfChips;
        const openingBalanceB = joined.stateB.balanceHalfChips;
        expect(openingBalanceA).toBe(OPENING_BALANCE_HALF_CHIPS);
        expect(openingBalanceB).toBe(OPENING_BALANCE_HALF_CHIPS);
        const window = await waitForBettingWithBothSeats(playerA, playerB);
        await placeBothBets(playerA, playerB, joined, window);

        const turnA = await waitForActingTurn(playerA, joined.stateA.seatIndex);
        const identityA = captureTurnIdentity(playerA, turnA, POST_BET_BALANCE_HALF_CHIPS);
        expect(identityA.roundId, `${playerA.name} acting round.\n${playerA.describeState()}`).toBe(window.roundId);
        expect(identityA.balanceHalfChips).toBe(POST_BET_BALANCE_HALF_CHIPS);

        await playerA.page.reload({ waitUntil: "domcontentloaded" });
        await waitForWelcomeReady(playerA.page, true);
        await withState(playerA, "join again after reload", () => playerA.joinOnline(JOIN_TIMEOUT_MS));

        const recoveredSnapshotA = await withState(playerA, "wait for recovered PlayerTurns snapshot", () =>
            playerA.waitForSnapshot(
                (snapshot) =>
                    snapshot.phase === "PlayerTurns" &&
                    snapshot.actingSeatIndex === identityA.seatIndex &&
                    snapshot.roundId === identityA.roundId,
                "recovered PlayerTurns snapshot after reload",
                STATE_TIMEOUT_MS,
            ),
        );
        const recoveredStateA = await withState(playerA, "wait for recovered canStand private_state", () =>
            playerA.waitForPrivateState(
                (state) => state.guestId === identityA.guestId && state.legalActions.canStand === true,
                "recovered canStand private_state after reload",
                STATE_TIMEOUT_MS,
            ),
        );
        assertRecoveredIdentity(playerA, identityA, recoveredSnapshotA, recoveredStateA);
        const standReady = await withState(playerA, "wait for standButton after reload", () =>
            waitForGuiControl(playerA.page, "standButton", { timeoutMs: UI_TIMEOUT_MS }),
        );
        expect(standReady.enabled).toBe(true);

        await finishDeterministicHand(
            playerA,
            playerB,
            identityA.roundId,
            identityA.seatId,
            joined.stateB.seatId,
            joined.stateB.seatIndex,
            openingBalanceA,
            openingBalanceB,
        );
        assertCleanPlayers(players);
    } finally {
        await Promise.all(players.map((player) => player.close()));
        await stack.cleanup();
    }
});

test("server restart mid-hand resumes the same round on the same database", async ({ browser }) => {
    test.setTimeout(240_000);
    const stack = await LocalMultiplayerStack.start({ shoeCards: FIXED_DEAL_SHOE });
    const players: PlayerSession[] = [];
    try {
        const { playerA, playerB } = await openPlayers(browser, stack.clientUrl, players);
        const joined = await joinBoth(playerA, playerB);
        const window = await waitForBettingWithBothSeats(playerA, playerB);
        await placeBothBets(playerA, playerB, joined, window);

        const turnA = await waitForActingTurn(playerA, joined.stateA.seatIndex);
        const identityA = captureTurnIdentity(playerA, turnA, POST_BET_BALANCE_HALF_CHIPS);
        expect(identityA.roundId, `${playerA.name} acting round.\n${playerA.describeState()}`).toBe(window.roundId);
        expect(identityA.balanceHalfChips).toBe(POST_BET_BALANCE_HALF_CHIPS);

        const snapshotB = await withState(playerB, "wait for PlayerTurns snapshot with A acting", () =>
            playerB.waitForSnapshot(
                (snapshot) =>
                    snapshot.phase === "PlayerTurns" &&
                    snapshot.roundId === identityA.roundId &&
                    snapshot.actingSeatIndex === identityA.seatIndex,
                "PlayerTurns snapshot with A acting",
                STATE_TIMEOUT_MS,
            ),
        );
        const stateB = await withState(playerB, "wait for B private state in PlayerTurns", () =>
            playerB.waitForPrivateState(
                (state) =>
                    state.guestId === joined.stateB.guestId && state.balanceHalfChips === POST_BET_BALANCE_HALF_CHIPS,
                "B private state in PlayerTurns",
                STATE_TIMEOUT_MS,
            ),
        );
        const identityB = captureTurnIdentity(
            playerB,
            { snapshot: snapshotB, privateState: stateB },
            POST_BET_BALANCE_HALF_CHIPS,
        );
        expect(identityB.tableId, `${playerB.name} table.\n${playerB.describeState()}`).toBe(identityA.tableId);
        expect(identityB.roundId, `${playerB.name} round.\n${playerB.describeState()}`).toBe(identityA.roundId);
        expect(identityB.guestId).toBe(joined.stateB.guestId);
        expect(identityB.seatId).toBe(joined.stateB.seatId);

        const wsConnectsBeforeA = playerA.wsConnectCount;
        const wsConnectsBeforeB = playerB.wsConnectCount;
        await stack.stopServer();
        await stack.restartServer();
        const health = await stack.healthz();
        expect(health.status).toBe("ok");

        await waitForReconnect(playerA, wsConnectsBeforeA, RECONNECT_TIMEOUT_MS, "mid-hand server restart");
        await waitForReconnect(playerB, wsConnectsBeforeB, RECONNECT_TIMEOUT_MS, "mid-hand server restart");
        expect(playerA.wsConnectCount).toBeGreaterThanOrEqual(wsConnectsBeforeA + 1);
        expect(playerB.wsConnectCount).toBeGreaterThanOrEqual(wsConnectsBeforeB + 1);

        const recoveredSnapshotA = await withState(playerA, "wait for recovered PlayerTurns snapshot", () =>
            playerA.waitForSnapshot(
                (snapshot) =>
                    snapshot.phase === "PlayerTurns" &&
                    snapshot.actingSeatIndex === identityA.seatIndex &&
                    snapshot.roundId === identityA.roundId,
                "recovered PlayerTurns snapshot for A",
                STATE_TIMEOUT_MS,
            ),
        );
        const recoveredStateA = await withState(playerA, "wait for recovered canStand private_state", () =>
            playerA.waitForPrivateState(
                (state) => state.legalActions.canStand === true,
                "recovered canStand private_state for A",
                STATE_TIMEOUT_MS,
            ),
        );
        assertRecoveredIdentity(playerA, identityA, recoveredSnapshotA, recoveredStateA);

        const recoveredSnapshotB = await withState(playerB, "wait for recovered PlayerTurns snapshot", () =>
            playerB.waitForSnapshot(
                (snapshot) =>
                    snapshot.phase === "PlayerTurns" &&
                    snapshot.tableId === identityB.tableId &&
                    snapshot.roundId === identityB.roundId &&
                    snapshot.actingSeatIndex === identityA.seatIndex,
                "recovered PlayerTurns snapshot for B",
                STATE_TIMEOUT_MS,
            ),
        );
        const recoveredStateB = await withState(playerB, "wait for recovered private_state", () =>
            playerB.waitForPrivateState(() => true, "recovered private_state for B", STATE_TIMEOUT_MS),
        );
        assertRecoveredIdentity(playerB, identityB, recoveredSnapshotB, recoveredStateB);

        const standReady = await withState(playerA, "wait for standButton after restart", () =>
            waitForGuiControl(playerA.page, "standButton", { timeoutMs: UI_TIMEOUT_MS }),
        );
        expect(standReady.enabled).toBe(true);

        await finishDeterministicHand(
            playerA,
            playerB,
            identityA.roundId,
            identityA.seatId,
            identityB.seatId,
            identityB.seatIndex,
            joined.stateA.balanceHalfChips,
            joined.stateB.balanceHalfChips,
        );
        assertCleanPlayers(players);
    } finally {
        await Promise.all(players.map((player) => player.close()));
        await stack.cleanup();
    }
});

test("server restart after settlement keeps exact balances and opens the next betting window", async ({ browser }) => {
    test.setTimeout(240_000);
    const stack = await LocalMultiplayerStack.start();
    const players: PlayerSession[] = [];
    try {
        const { playerA, playerB } = await openPlayers(browser, stack.clientUrl, players);
        const joined = await joinBoth(playerA, playerB);
        const openingBalanceA = joined.stateA.balanceHalfChips;
        const openingBalanceB = joined.stateB.balanceHalfChips;
        const window = await waitForBettingWithBothSeats(playerA, playerB);
        const roundId = window.roundId;
        await placeBothBets(playerA, playerB, joined, window);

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
                        const nonActingStand = await waitForStandButtonDisabled(
                            nonActing,
                            Math.min(UI_TIMEOUT_MS, remainingMs(settlementDeadline)),
                        );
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
        expect(finalA.roundId).toBe(roundId);
        expect(finalB.roundId).toBe(roundId);
        expect(finalA.roundId).toBe(finalB.roundId);

        const settlementSnapshotA = await withState(playerA, "wait for Settlement phase", () =>
            playerA.waitForSnapshot(
                (snapshot) => snapshot.phase === "Settlement" && snapshot.roundId === roundId,
                "Settlement phase after round 1",
                STATE_TIMEOUT_MS,
            ),
        );
        const settlementSnapshotB = await withState(playerB, "wait for Settlement phase", () =>
            playerB.waitForSnapshot(
                (snapshot) => snapshot.phase === "Settlement" && snapshot.roundId === roundId,
                "Settlement phase after round 1",
                STATE_TIMEOUT_MS,
            ),
        );

        const settlementA = await verifyConservedSettlement(playerA, joined.stateA.seatId, openingBalanceA, finalA);
        const settlementB = await verifyConservedSettlement(playerB, joined.stateB.seatId, openingBalanceB, finalB);

        const recordA: PostSettlementRecord = {
            balanceHalfChips: settlementA.finalState.balanceHalfChips,
            roundId: settlementSnapshotA.roundId,
            tableId: settlementSnapshotA.tableId,
            wsConnectCount: playerA.wsConnectCount,
            guestId: settlementA.finalState.guestId,
            seatId: settlementA.finalState.seatId,
        };
        const recordB: PostSettlementRecord = {
            balanceHalfChips: settlementB.finalState.balanceHalfChips,
            roundId: settlementSnapshotB.roundId,
            tableId: settlementSnapshotB.tableId,
            wsConnectCount: playerB.wsConnectCount,
            guestId: settlementB.finalState.guestId,
            seatId: settlementB.finalState.seatId,
        };
        expect(recordA.balanceHalfChips).toBe(settlementA.expectedFinalHalfChips);
        expect(recordB.balanceHalfChips).toBe(settlementB.expectedFinalHalfChips);
        expect(recordA.tableId).toBe(recordB.tableId);
        expect(recordA.roundId).toBe(roundId);
        expect(recordB.roundId).toBe(roundId);

        await stack.stopServer();
        await stack.restartServer();
        const health = await stack.healthz();
        expect(health.status).toBe("ok");

        await waitForReconnect(playerA, recordA.wsConnectCount, RECONNECT_TIMEOUT_MS, "post-settlement restart");
        await waitForReconnect(playerB, recordB.wsConnectCount, RECONNECT_TIMEOUT_MS, "post-settlement restart");
        expect(playerA.wsConnectCount).toBeGreaterThanOrEqual(recordA.wsConnectCount + 1);
        expect(playerB.wsConnectCount).toBeGreaterThanOrEqual(recordB.wsConnectCount + 1);

        const recoveredSnapshotA = await withState(playerA, "read recovered snapshot", () =>
            playerA.waitForSnapshot(() => true, "snapshot after post-settlement restart", STATE_TIMEOUT_MS),
        );
        const recoveredStateA = await withState(playerA, "read recovered private_state", () =>
            playerA.waitForPrivateState(() => true, "private_state after post-settlement restart", STATE_TIMEOUT_MS),
        );
        const recoveredSnapshotB = await withState(playerB, "read recovered snapshot", () =>
            playerB.waitForSnapshot(() => true, "snapshot after post-settlement restart", STATE_TIMEOUT_MS),
        );
        const recoveredStateB = await withState(playerB, "read recovered private_state", () =>
            playerB.waitForPrivateState(() => true, "private_state after post-settlement restart", STATE_TIMEOUT_MS),
        );

        expect(["Settlement", "Betting"]).toContain(recoveredSnapshotA.phase);
        expect(["Settlement", "Betting"]).toContain(recoveredSnapshotB.phase);
        expect(recoveredSnapshotA.tableId).toBe(recordA.tableId);
        expect(recoveredSnapshotB.tableId).toBe(recordB.tableId);
        if (recoveredSnapshotA.phase === "Settlement") {
            expect(recoveredSnapshotA.roundId).toBe(recordA.roundId);
        }
        if (recoveredSnapshotB.phase === "Settlement") {
            expect(recoveredSnapshotB.roundId).toBe(recordB.roundId);
        }
        expect(recoveredStateA.guestId).toBe(recordA.guestId);
        expect(recoveredStateA.seatId).toBe(recordA.seatId);
        expect(recoveredStateA.tableId).toBe(recordA.tableId);
        expect(recoveredStateA.balanceHalfChips).toBe(recordA.balanceHalfChips);
        expect(recoveredStateB.guestId).toBe(recordB.guestId);
        expect(recoveredStateB.seatId).toBe(recordB.seatId);
        expect(recoveredStateB.tableId).toBe(recordB.tableId);
        expect(recoveredStateB.balanceHalfChips).toBe(recordB.balanceHalfChips);

        const nextBettingA = await withState(playerA, "wait for next Betting window", () =>
            playerA.waitForSnapshot(
                (snapshot) => snapshot.phase === "Betting" && snapshot.roundNumber >= 2,
                "next Betting window with roundNumber >= 2",
                NEXT_BETTING_TIMEOUT_MS,
            ),
        );
        const nextBettingB = await withState(playerB, "wait for next Betting window", () =>
            playerB.waitForSnapshot(
                (snapshot) => snapshot.phase === "Betting" && snapshot.roundNumber >= 2,
                "next Betting window with roundNumber >= 2",
                NEXT_BETTING_TIMEOUT_MS,
            ),
        );
        expect(nextBettingA.roundNumber).toBeGreaterThanOrEqual(2);
        expect(nextBettingB.roundNumber).toBeGreaterThanOrEqual(2);
        expect(nextBettingA.tableId).toBe(recordA.tableId);
        expect(nextBettingB.tableId).toBe(recordB.tableId);
        expect(nextBettingA.roundId).toBe(nextBettingB.roundId);

        const nextBettingStateA = await withState(playerA, "wait for canBet in next Betting window", () =>
            playerA.waitForPrivateState(
                (state) => state.legalActions.canBet === true,
                "canBet in next Betting window",
                STATE_TIMEOUT_MS,
            ),
        );
        const nextBettingStateB = await withState(playerB, "wait for canBet in next Betting window", () =>
            playerB.waitForPrivateState(
                (state) => state.legalActions.canBet === true,
                "canBet in next Betting window",
                STATE_TIMEOUT_MS,
            ),
        );
        expect(nextBettingStateA.legalActions.canBet).toBe(true);
        expect(nextBettingStateB.legalActions.canBet).toBe(true);
        for (const player of players) {
            const betPanel = await withState(player, "wait for betPanel", () =>
                waitForGuiControl(player.page, "betPanel", { enabled: false, timeoutMs: UI_TIMEOUT_MS }),
            );
            expect(betPanel.found, `${player.name} betPanel should be found.\n${player.describeState()}`).toBe(true);
            expect(betPanel.visible, `${player.name} betPanel should be visible.\n${player.describeState()}`).toBe(
                true,
            );
        }
        assertCleanPlayers(players);
    } finally {
        await Promise.all(players.map((player) => player.close()));
        await stack.cleanup();
    }
});
