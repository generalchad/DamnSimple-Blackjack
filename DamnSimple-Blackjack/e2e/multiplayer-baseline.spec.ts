import { expect, test } from "@playwright/test";
import type { PublicCardDto, PublicSeatView, TableEvent } from "../src/multiplayer/Protocol";
import {
    clickGuiControl,
    placeBetViaChips,
    readGuiControl,
    waitForGuiControl,
    type GuiControlInfo,
} from "./helpers/BabylonGui";
import { LocalMultiplayerStack } from "./helpers/Harness";
import { computeSeatStakeAndPayout, PlayerSession } from "./helpers/PlayerSession";

// Two pages draw the casino without a graphics card, and each has to bet within the real betting time.
test.use({ viewport: { width: 960, height: 540 } });

const BET_CHIPS = 25;
const BET_CENTS = BET_CHIPS * 100;
const ROUND_AND_SETTLEMENT_DEADLINE_MS = 60_000;
const POLL_INTERVAL_MS = 50;
const JOIN_TIMEOUT_MS = 30_000;
const UI_TIMEOUT_MS = 10_000;
const NEXT_BETTING_TIMEOUT_MS = 20_000;

type RoundSettledEvent = Extract<TableEvent, { type: "round_settled" }>;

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

test("two isolated browser players complete one local baseline round", async ({ browser }) => {
    test.setTimeout(150_000);
    const stack = await LocalMultiplayerStack.start();
    const players: PlayerSession[] = [];
    try {
        const initialHealth = await stack.healthz();
        expect(initialHealth.status).toBe("ok");
        expect(initialHealth.activeTables).toBe(0);
        const pageResponse = await fetch(`${stack.clientUrl}/`);
        expect(pageResponse.status).toBe(200);

        const playerA = await PlayerSession.create(browser, "A");
        players.push(playerA);
        const playerB = await PlayerSession.create(browser, "B");
        players.push(playerB);

        await playerA.goto(stack.clientUrl);
        await playerB.goto(stack.clientUrl);

        await playerA.joinOnline(JOIN_TIMEOUT_MS);
        await playerB.joinOnline(JOIN_TIMEOUT_MS);

        const welcomeA = await playerA.waitForWelcome(1, 5_000);
        const welcomeB = await playerB.waitForWelcome(1, 5_000);
        const joinedStateA = await playerA.waitForPrivateState(() => true, "state after join", 5_000);
        const joinedStateB = await playerB.waitForPrivateState(() => true, "state after join", 5_000);

        for (const player of players) {
            const sessionPosts = player.apiCalls.filter(
                (call) => call.pathname === "/api/session" && call.method === "POST" && call.status === 200,
            );
            expect(
                sessionPosts.length,
                `${player.name} POST /api/session HTTP 200.\n${player.describeState()}`,
            ).toBeGreaterThanOrEqual(1);
            expect(
                player.apiRequests.some((call) => call.pathname === "/api/session" && call.method === "POST"),
                `${player.name} requested POST /api/session.\n${player.describeState()}`,
            ).toBe(true);
            const gameSockets = player.wsUrls.filter((url) => {
                const parsed = new URL(url);
                return (
                    parsed.protocol === "ws:" &&
                    parsed.hostname === "127.0.0.1" &&
                    parsed.port === String(stack.clientPort) &&
                    parsed.pathname === "/ws"
                );
            });
            expect(
                gameSockets.length,
                `${player.name} /ws upgrade on 127.0.0.1:${stack.clientPort}.\n${player.describeState()}`,
            ).toBeGreaterThanOrEqual(1);
            expect(
                player.wsUrls.every((url) => !url.includes("/webpack-hmr")),
                `${player.name} ignored /webpack-hmr.\n${player.describeState()}`,
            ).toBe(true);
        }

        expect(welcomeA.tableId).toBe(welcomeB.tableId);
        expect(welcomeA.guestId).not.toBe(welcomeB.guestId);
        expect(joinedStateA.seatId).not.toBe(joinedStateB.seatId);
        expect(joinedStateA.seatIndex).not.toBe(joinedStateB.seatIndex);
        expect(joinedStateA.tableId).toBe(welcomeA.tableId);
        expect(joinedStateB.tableId).toBe(welcomeB.tableId);
        expect(joinedStateA.guestId).toBe(welcomeA.guestId);
        expect(joinedStateB.guestId).toBe(welcomeB.guestId);

        const joinedHealth = await stack.healthz();
        expect(joinedHealth.status).toBe("ok");
        expect(joinedHealth.activeTables).toBe(1);

        const bettingA = await playerA.waitForSnapshot(
            (snapshot) => snapshot.phase === "Betting" && snapshot.seats.length === 2,
            "Betting window with both seats",
            5_000,
        );
        const bettingB = await playerB.waitForSnapshot(
            (snapshot) => snapshot.phase === "Betting" && snapshot.seats.length === 2,
            "Betting window with both seats",
            5_000,
        );
        expect(bettingA.roundId).toBe(bettingB.roundId);
        const roundId = bettingA.roundId;
        const openingBalanceA = joinedStateA.balanceCents;
        const openingBalanceB = joinedStateB.balanceCents;
        expect(openingBalanceA).toBeGreaterThan(BET_CENTS);
        expect(openingBalanceB).toBeGreaterThan(BET_CENTS);

        const ackIndexBeforeA = playerA.acks.length - 1;
        await placeBet(playerA, BET_CHIPS);
        const ackA = await playerA.waitForAck(ackIndexBeforeA, 5_000);
        expect(ackA.type).toBe("action_ack");
        expect(ackA.requestId.length).toBeGreaterThan(0);
        await playerA.waitForPrivateState(
            (state) => state.balanceCents === openingBalanceA - BET_CENTS,
            "A balance debited before settlement",
            5_000,
        );
        expect(playerA.settledRounds).toHaveLength(0);

        expect(playerB.latestPhase).toBe("Betting");
        expect(playerB.latestRoundId).toBe(roundId);
        const ackIndexBeforeB = playerB.acks.length - 1;
        await placeBet(playerB, BET_CHIPS);
        const ackB = await playerB.waitForAck(ackIndexBeforeB, 5_000);
        expect(ackB.type).toBe("action_ack");
        expect(ackB.requestId.length).toBeGreaterThan(0);
        await playerA.waitForPrivateState(
            (state) => state.balanceCents === openingBalanceA - BET_CENTS,
            "A balance debited before settlement",
            5_000,
        );
        await playerB.waitForPrivateState(
            (state) => state.balanceCents === openingBalanceB - BET_CENTS,
            "B balance debited before settlement",
            5_000,
        );
        expect(playerA.settledRounds).toHaveLength(0);
        expect(playerB.settledRounds).toHaveLength(0);
        expect(playerA.acks).toHaveLength(1);
        expect(playerB.acks).toHaveLength(1);

        for (const player of players) {
            for (const seat of [joinedStateA, joinedStateB]) {
                const placed = await player.waitForEvent(
                    (event) => event.type === "bet_placed" && event.seatId === seat.seatId,
                    `${player.name} observes bet_placed for seat ${seat.seatId}`,
                    5_000,
                );
                expect(placed).toMatchObject({ type: "bet_placed", seatId: seat.seatId, betChips: BET_CHIPS });
            }
        }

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
        expect(seatsA.map((seat) => seat.seatId)).toEqual([joinedStateA.seatId, joinedStateB.seatId].sort());

        const settledSeatA = requireSeat(finalA, joinedStateA.seatId);
        const settledSeatB = requireSeat(finalB, joinedStateB.seatId);
        const stakeAndPayoutA = computeSeatStakeAndPayout(settledSeatA);
        const stakeAndPayoutB = computeSeatStakeAndPayout(settledSeatB);
        expect(stakeAndPayoutA.stakeCents).toBe(BET_CENTS);
        expect(stakeAndPayoutB.stakeCents).toBe(BET_CENTS);
        const expectedFinalA = openingBalanceA - stakeAndPayoutA.stakeCents + stakeAndPayoutA.payoutCents;
        const expectedFinalB = openingBalanceB - stakeAndPayoutB.stakeCents + stakeAndPayoutB.payoutCents;
        const finalStateA = await playerA.waitForPrivateState(
            (state) => state.balanceCents === expectedFinalA,
            `final balance ${expectedFinalA} for ${joinedStateA.seatId}`,
            5_000,
        );
        const finalStateB = await playerB.waitForPrivateState(
            (state) => state.balanceCents === expectedFinalB,
            `final balance ${expectedFinalB} for ${joinedStateB.seatId}`,
            5_000,
        );
        expect(finalStateA.balanceCents).toBe(expectedFinalA);
        expect(finalStateB.balanceCents).toBe(expectedFinalB);
        expect(finalStateA.balanceCents).toBe(
            openingBalanceA - stakeAndPayoutA.stakeCents + stakeAndPayoutA.payoutCents,
        );
        expect(finalStateB.balanceCents).toBe(
            openingBalanceB - stakeAndPayoutB.stakeCents + stakeAndPayoutB.payoutCents,
        );

        const nextBettingA = await playerA.waitForSnapshot(
            (snapshot) => snapshot.phase === "Betting" && snapshot.roundNumber >= 2,
            "next Betting window with roundNumber >= 2",
            NEXT_BETTING_TIMEOUT_MS,
        );
        const nextBettingB = await playerB.waitForSnapshot(
            (snapshot) => snapshot.phase === "Betting" && snapshot.roundNumber >= 2,
            "next Betting window with roundNumber >= 2",
            NEXT_BETTING_TIMEOUT_MS,
        );
        expect(nextBettingA.roundNumber).toBeGreaterThanOrEqual(2);
        expect(nextBettingB.roundNumber).toBeGreaterThanOrEqual(2);
        const nextBettingStateA = await playerA.waitForPrivateState(
            (state) => state.legalActions.canBet === true,
            "canBet in next Betting window",
            5_000,
        );
        const nextBettingStateB = await playerB.waitForPrivateState(
            (state) => state.legalActions.canBet === true,
            "canBet in next Betting window",
            5_000,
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
    } finally {
        await Promise.all(players.map((player) => player.close()));
        await stack.cleanup();
    }
});
