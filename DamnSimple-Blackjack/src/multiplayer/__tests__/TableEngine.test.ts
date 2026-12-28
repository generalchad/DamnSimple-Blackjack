import { chipsToCents } from "../../core/Money";
import { SeatActionErrorCode, TableEvent } from "../Protocol";
import { deserializeTable, serializeTable, prepareRestoredTableForReconnect } from "../TableSerializer";
import { ServerShoe } from "../ServerShoe";
import {
    advanceTimers,
    computeNextDeadlineMs,
    countSeatedSeats,
    findSeatByGuest,
    hasFreeSeat,
    markDisconnected,
    passBet,
    placeBet,
    requestLeave,
    visitCashier,
    seatGuest,
} from "../TableEngine";
import {
    InternalSeat,
    TableConfig,
    TableMutationResult,
    TableRecord,
    buildLedgerEntryId,
    createEmptyTableRecord,
} from "../TableTypes";

describe("Cashier visit", () => {
    it("holds the seat across betting windows, socket close and a restart until exactly one minute", () => {
        const table = makeTable();
        const { seatId } = join(table, "a");
        expectOk(visitCashier(table, { guestId: "a", seatId }, T0));
        expectOk(markDisconnected(table, "a", "conn-a", T0 + 1));
        expectOk(advanceTimers(table, T0 + 15000));
        const restored = deserializeTable(serializeTable(table), () => 0);
        prepareRestoredTableForReconnect(restored, T0 + 35000);
        expect(computeNextDeadlineMs(restored)).toBe(T0 + 60000);
        expectOk(advanceTimers(restored, T0 + 59999));
        expect(requireSeat(restored, "a")).toMatchObject({ seatId, status: "reserved", missedBetWindows: 0 });
        expectOk(advanceTimers(restored, T0 + 60000));
        expect(findSeatByGuest(restored, "a")).toBeNull();
    });

    it("lets the others play and the guest bet on return without an old timer evicting them", () => {
        const table = makeTable({ bettingWindowMs: 20000 });
        const { seatId } = join(table, "a");
        join(table, "b");
        expectOk(visitCashier(table, { guestId: "a", seatId }, T0));
        expect(visitCashier(table, { guestId: "a", seatId }, T0 + 10).ok).toBe(false);
        expectOk(pass(table, "b", T0 + 100));
        expect(table.roundNumber).toBe(2);
        expect(requireSeat(table, "a").betDecisionId).toBeNull();
        expect(join(table, "a", T0 + 500, "return").seatId).toBe(seatId);
        expect(requireSeat(table, "a").cashierUntilMs).toBeNull();
        expectOk(bet(table, "a", 10, T0 + 550));
        expect(computeNextDeadlineMs(table)).toBe(table.phaseDeadlineMs);
        expect(requireSeat(table, "a").status).toBe("occupied");
    });
});

const T0 = 1_000_000;
const BALANCE = 100_000;

function makeTable(config: Partial<TableConfig> = {}): TableRecord {
    return createEmptyTableRecord("table-1", ServerShoe.fromFixedDraws([]), config);
}

function expectOk<T extends TableMutationResult>(result: T): Extract<T, { ok: true }> {
    if (!result.ok) {
        throw new Error(`Expected ok result but failed with ${result.code}: ${result.message}`);
    }
    return result as Extract<T, { ok: true }>;
}

function requireSeat(table: TableRecord, guestId: string): InternalSeat {
    const seat = findSeatByGuest(table, guestId);
    if (seat === null) {
        throw new Error(`Guest ${guestId} is not seated.`);
    }
    return seat;
}

function requireSeatId(table: TableRecord, guestId: string): string {
    const seat = requireSeat(table, guestId);
    if (seat.seatId === null) {
        throw new Error(`Guest ${guestId} has no seat id.`);
    }
    return seat.seatId;
}

function requireRoundId(table: TableRecord): string {
    if (table.roundId === null) {
        throw new Error("Table has no round id.");
    }
    return table.roundId;
}

function requireDecisionId(seat: InternalSeat): string {
    if (seat.betDecisionId === null) {
        throw new Error("Seat has no bet decision id.");
    }
    return seat.betDecisionId;
}

function join(table: TableRecord, guestId: string, nowMs: number = T0, connectionId: string = `conn-${guestId}`) {
    return expectOk(seatGuest(table, guestId, connectionId, nowMs));
}

function bet(
    table: TableRecord,
    guestId: string,
    chips: number,
    nowMs: number,
    balanceCents: number = BALANCE,
): TableMutationResult {
    const seat = requireSeat(table, guestId);
    return placeBet(
        table,
        {
            guestId,
            seatId: requireSeatId(table, guestId),
            roundId: requireRoundId(table),
            decisionId: requireDecisionId(seat),
            betChips: chips,
        },
        balanceCents,
        nowMs,
    );
}

function pass(table: TableRecord, guestId: string, nowMs: number): TableMutationResult {
    const seat = requireSeat(table, guestId);
    return passBet(
        table,
        {
            guestId,
            seatId: requireSeatId(table, guestId),
            roundId: requireRoundId(table),
            decisionId: requireDecisionId(seat),
        },
        nowMs,
    );
}

function expectRejection(table: TableRecord, action: () => TableMutationResult, code: SeatActionErrorCode): void {
    const before = JSON.stringify(table);
    const result = action();
    expect(result.ok).toBe(false);
    if (!result.ok) {
        expect(result.code).toBe(code);
    }
    expect(JSON.stringify(table)).toBe(before);
}

describe("seating", () => {
    it("seats the first guest and opens the first betting window", () => {
        const table = makeTable();

        const result = expectOk(seatGuest(table, "guest-a", "conn-a", T0));

        expect(result.seatIndex).toBe(0);
        expect(result.isReconnect).toBe(false);
        expect(result.replacedConnectionId).toBeNull();
        expect(table.phase).toBe("Betting");
        expect(table.roundId).not.toBeNull();
        expect(table.roundNumber).toBe(1);
        expect(table.phaseDeadlineMs).toBe(T0 + 15_000);
        expect(result.nextDeadlineMs).toBe(T0 + 15_000);

        const seat = table.seats[0];
        expect(seat.seatId).toBe(result.seatId);
        expect(seat.status).toBe("occupied");
        expect(seat.betDecisionId).not.toBeNull();
    });

    it("fills seats in lowest-free-index order and gives a reused seat a new seat id", () => {
        const table = makeTable();
        join(table, "guest-a");
        join(table, "guest-b");
        const firstSeatId = requireSeatId(table, "guest-b");
        join(table, "guest-c");
        expect(table.seats[1].guestId).toBe("guest-b");

        expectOk(requestLeave(table, { guestId: "guest-b", seatId: requireSeatId(table, "guest-b") }, T0 + 1_000));
        const reused = join(table, "guest-d", T0 + 2_000);

        expect(reused.seatIndex).toBe(1);
        expect(reused.seatId).not.toBe(firstSeatId);
        expect(table.seats[1].guestId).toBe("guest-d");
    });

    it("rejects an eighth guest on a full seven-seat table without mutating it", () => {
        const table = makeTable();
        for (let index = 0; index < 7; index += 1) {
            join(table, `guest-${index}`);
        }
        const before = JSON.stringify(table);

        const result = seatGuest(table, "guest-8", "conn-8", T0 + 1_000);

        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("TABLE_BUSY");
        }
        expect(JSON.stringify(table)).toBe(before);
    });

    it("rejects the seventh guest on a full six-seat table without mutating it", () => {
        const table = makeTable({ maxSeats: 6 });
        for (let index = 0; index < 6; index += 1) {
            join(table, `guest-${index}`);
        }
        const before = JSON.stringify(table);

        const result = seatGuest(table, "guest-7", "conn-7", T0 + 1_000);

        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("TABLE_BUSY");
        }
        expect(JSON.stringify(table)).toBe(before);
    });

    it("lets a guest joining during Betting bet in the same window", () => {
        const table = makeTable();
        join(table, "guest-a");

        const joined = join(table, "guest-b", T0 + 1_000);

        const seat = requireSeat(table, "guest-b");
        expect(joined.seatIndex).toBe(1);
        expect(seat.status).toBe("occupied");
        expect(seat.isSittingOut).toBe(false);
        expect(seat.betDecisionId).not.toBeNull();

        expectOk(bet(table, "guest-b", 10, T0 + 2_000));
        expect(seat.betChips).toBe(10);
        expect(table.phase).toBe("Betting");
    });

    it("marks a guest joining during Dealing as sitting out until the next window opens", () => {
        const table = makeTable();
        join(table, "guest-a");
        expectOk(bet(table, "guest-a", 10, T0 + 1_000));
        expect(table.phase).toBe("Dealing");

        join(table, "guest-late", T0 + 2_000);
        const lateSeat = requireSeat(table, "guest-late");
        expect(lateSeat.isSittingOut).toBe(true);
        expect(lateSeat.betDecisionId).toBeNull();

        table.phase = "Idle";
        expectOk(seatGuest(table, "guest-late", "conn-late-new", T0 + 3_000));
        expect(lateSeat.isSittingOut).toBe(false);
        expect(lateSeat.betDecisionId).not.toBeNull();
        expect(table.phase).toBe("Betting");
    });

    it("reconnects a guest in place and reports the replaced connection", () => {
        const table = makeTable();
        const first = join(table, "guest-a", T0, "conn-1");

        const second = expectOk(seatGuest(table, "guest-a", "conn-2", T0 + 1_000));

        expect(second.seatIndex).toBe(first.seatIndex);
        expect(second.seatId).toBe(first.seatId);
        expect(second.isReconnect).toBe(true);
        expect(second.replacedConnectionId).toBe("conn-1");
        expect(table.seats[0].connectionId).toBe("conn-2");

        const third = expectOk(seatGuest(table, "guest-a", "conn-2", T0 + 2_000));
        expect(third.isReconnect).toBe(true);
        expect(third.replacedConnectionId).toBeNull();
    });

    it("restores a disconnected seat to occupied and clears disconnectedAtMs on reconnect", () => {
        const table = makeTable();
        join(table, "guest-a", T0, "conn-1");
        expectOk(markDisconnected(table, "guest-a", "conn-1", T0 + 500));
        expect(table.seats[0].status).toBe("disconnected");

        const result = expectOk(seatGuest(table, "guest-a", "conn-2", T0 + 1_000));

        expect(result.isReconnect).toBe(true);
        expect(table.seats[0].status).toBe("occupied");
        expect(table.seats[0].disconnectedAtMs).toBeNull();
        expect(table.seats[0].connectionId).toBe("conn-2");
    });
});

describe("betting window", () => {
    it("places a bet with the expected ledger delta and event", () => {
        const table = makeTable();
        join(table, "guest-a");
        const seat = requireSeat(table, "guest-a");
        const roundId = requireRoundId(table);
        const seatId = requireSeatId(table, "guest-a");

        const result = expectOk(bet(table, "guest-a", 10, T0 + 1_000));

        expect(seat.betChips).toBe(10);
        expect(seat.lastBetChips).toBe(10);
        expect(result.ledgerDeltas).toEqual([
            {
                entryId: buildLedgerEntryId({
                    tableId: "table-1",
                    roundId,
                    seatId,
                    handId: null,
                    kind: "bet",
                }),
                guestId: "guest-a",
                roundId,
                handId: null,
                kind: "bet",
                deltaCents: -100 * 10,
            },
        ]);
        const betEvent = result.events.find((event) => event.type === "bet_placed");
        expect(betEvent).toMatchObject({
            type: "bet_placed",
            seatIndex: 0,
            seatId,
            betChips: 10,
        });
    });

    it("rejects invalid bets without mutating the table", () => {
        const table = makeTable();
        join(table, "guest-a");
        join(table, "guest-b");
        const seatA = requireSeat(table, "guest-a");
        const seatB = requireSeat(table, "guest-b");
        const roundId = requireRoundId(table);

        table.phase = "Dealing";
        expectRejection(
            table,
            () =>
                placeBet(
                    table,
                    {
                        guestId: "guest-a",
                        seatId: requireSeatId(table, "guest-a"),
                        roundId,
                        decisionId: requireDecisionId(seatA),
                        betChips: 10,
                    },
                    BALANCE,
                    T0,
                ),
            "WRONG_PHASE",
        );
        table.phase = "Betting";

        expectRejection(
            table,
            () =>
                placeBet(
                    table,
                    {
                        guestId: "guest-missing",
                        seatId: requireSeatId(table, "guest-a"),
                        roundId,
                        decisionId: requireDecisionId(seatA),
                        betChips: 10,
                    },
                    BALANCE,
                    T0,
                ),
            "NOT_SEATED",
        );

        expectRejection(
            table,
            () =>
                placeBet(
                    table,
                    {
                        guestId: "guest-a",
                        seatId: requireSeatId(table, "guest-b"),
                        roundId,
                        decisionId: requireDecisionId(seatA),
                        betChips: 10,
                    },
                    BALANCE,
                    T0,
                ),
            "NOT_SEAT_OWNER",
        );

        expectRejection(
            table,
            () =>
                placeBet(
                    table,
                    {
                        guestId: "guest-a",
                        seatId: requireSeatId(table, "guest-a"),
                        roundId: "r-old",
                        decisionId: requireDecisionId(seatA),
                        betChips: 10,
                    },
                    BALANCE,
                    T0,
                ),
            "STALE_ROUND",
        );

        expectRejection(
            table,
            () =>
                placeBet(
                    table,
                    {
                        guestId: "guest-a",
                        seatId: requireSeatId(table, "guest-a"),
                        roundId,
                        decisionId: "d-old",
                        betChips: 10,
                    },
                    BALANCE,
                    T0,
                ),
            "STALE_DECISION",
        );

        const secondBetTable = makeTable();
        join(secondBetTable, "guest-a");
        join(secondBetTable, "guest-b");
        expectOk(bet(secondBetTable, "guest-a", 10, T0 + 1_000));
        expectRejection(secondBetTable, () => bet(secondBetTable, "guest-a", 10, T0 + 2_000), "ILLEGAL_ACTION");

        const belowMinimum = table.config.minBetChips - 1;
        expectRejection(
            table,
            () =>
                placeBet(
                    table,
                    {
                        guestId: "guest-a",
                        seatId: requireSeatId(table, "guest-a"),
                        roundId,
                        decisionId: requireDecisionId(seatA),
                        betChips: belowMinimum,
                    },
                    BALANCE,
                    T0,
                ),
            "BET_BELOW_MINIMUM",
        );

        expectRejection(
            table,
            () =>
                placeBet(
                    table,
                    {
                        guestId: "guest-a",
                        seatId: requireSeatId(table, "guest-a"),
                        roundId,
                        decisionId: requireDecisionId(seatA),
                        betChips: 5.5,
                    },
                    BALANCE,
                    T0,
                ),
            "INVALID_MESSAGE",
        );

        const betChips = table.config.minBetChips;
        expectRejection(
            table,
            () =>
                placeBet(
                    table,
                    {
                        guestId: "guest-a",
                        seatId: requireSeatId(table, "guest-a"),
                        roundId,
                        decisionId: requireDecisionId(seatA),
                        betChips,
                    },
                    chipsToCents(betChips) - 1,
                    T0,
                ),
            "INSUFFICIENT_FUNDS",
        );
        expect(seatB.guestId).toBe("guest-b");
    });

    it("keeps another seat's decision id valid when one guest bets", () => {
        const table = makeTable();
        join(table, "guest-a");
        join(table, "guest-b");
        const decisionB = requireDecisionId(requireSeat(table, "guest-b"));

        expectOk(bet(table, "guest-a", 10, T0 + 1_000));

        expect(requireSeat(table, "guest-b").betDecisionId).toBe(decisionB);
        expectOk(bet(table, "guest-b", 10, T0 + 2_000));
        expect(table.phase).toBe("Dealing");
    });

    it("closes early when all present seats have bet or passed", () => {
        const table = makeTable();
        join(table, "guest-a");
        join(table, "guest-b");

        expectOk(bet(table, "guest-a", 10, T0 + 1_000));
        expect(table.phase).toBe("Betting");

        const result = expectOk(pass(table, "guest-b", T0 + 2_000));

        expect(table.phase).toBe("Dealing");
        expect(requireSeat(table, "guest-a").isSittingOut).toBe(false);
        expect(requireSeat(table, "guest-b").isSittingOut).toBe(true);
        const phaseEvent = result.events.find((event) => event.type === "phase_changed");
        expect(phaseEvent).toMatchObject({ phase: "Dealing" });
        expect(table.phaseDeadlineMs).not.toBeNull();
    });

    it("ignores a disconnected seat when closing early", () => {
        const table = makeTable();
        join(table, "guest-a");
        join(table, "guest-b");
        expectOk(markDisconnected(table, "guest-b", "conn-guest-b", T0 + 1_000));

        expectOk(bet(table, "guest-a", 10, T0 + 2_000));

        expect(table.phase).toBe("Dealing");
    });

    it("deals at once when a bettor disconnects and the last undecided player then disconnects", () => {
        const table = makeTable();
        join(table, "guest-a");
        join(table, "guest-b");
        expectOk(bet(table, "guest-a", 10, T0 + 1_000));
        expectOk(markDisconnected(table, "guest-a", "conn-guest-a", T0 + 2_000));
        expect(table.phase).toBe("Betting");

        expectOk(markDisconnected(table, "guest-b", "conn-guest-b", T0 + 3_000));

        expect(table.phase).toBe("Dealing");
        expect(requireSeat(table, "guest-a").hands).toHaveLength(1);
        expect(requireSeat(table, "guest-b").isSittingOut).toBe(true);
    });

    it("deals at once when a bettor leaves and the last undecided player then disconnects", () => {
        const table = makeTable();
        join(table, "guest-a");
        join(table, "guest-b");
        expectOk(bet(table, "guest-a", 10, T0 + 1_000));
        expectOk(requestLeave(table, { guestId: "guest-a", seatId: requireSeatId(table, "guest-a") }, T0 + 2_000));
        expect(requireSeat(table, "guest-a").status).toBe("leaving");
        expect(table.phase).toBe("Betting");

        expectOk(markDisconnected(table, "guest-b", "conn-guest-b", T0 + 3_000));

        expect(table.phase).toBe("Dealing");
    });

    it("keeps waiting when every seat is disconnected and nobody has bet", () => {
        const table = makeTable();
        join(table, "guest-a");
        join(table, "guest-b");

        expectOk(markDisconnected(table, "guest-a", "conn-guest-a", T0 + 1_000));
        expectOk(markDisconnected(table, "guest-b", "conn-guest-b", T0 + 2_000));

        expect(table.phase).toBe("Betting");
    });

    it("closes at the 15-second deadline and counts the silent seat as missed", () => {
        const table = makeTable();
        join(table, "guest-a");
        join(table, "guest-b");
        expectOk(bet(table, "guest-a", 10, T0 + 1_000));

        const before = expectOk(advanceTimers(table, T0 + 14_999));
        expect(before.events).toHaveLength(0);
        expect(table.phase).toBe("Betting");
        expect(requireSeat(table, "guest-b").missedBetWindows).toBe(0);

        expectOk(advanceTimers(table, T0 + 15_000));

        expect(table.phase).toBe("Dealing");
        expect(requireSeat(table, "guest-b").missedBetWindows).toBe(1);
        expect(requireSeat(table, "guest-b").isSittingOut).toBe(true);
    });

    it("reopens a fresh window at the deadline when nobody bet", () => {
        const table = makeTable();
        join(table, "guest-a");
        const oldRoundId = requireRoundId(table);
        const oldDecisionId = requireDecisionId(requireSeat(table, "guest-a"));

        const result = expectOk(advanceTimers(table, T0 + 15_000));

        expect(table.phase).toBe("Betting");
        expect(table.roundId).not.toBe(oldRoundId);
        expect(table.roundNumber).toBe(2);
        expect(table.phaseDeadlineMs).toBe(T0 + 15_000 + 15_000);
        expect(requireSeat(table, "guest-a").betDecisionId).not.toBe(oldDecisionId);
        expect(requireSeat(table, "guest-a").betDecisionId).not.toBeNull();
        expect(result.ledgerDeltas).toHaveLength(0);
        expect(result.events.some((event) => event.type === "phase_changed" && event.phase === "Dealing")).toBe(false);
    });

    it("releases a seat after two consecutive missed windows and empties the table", () => {
        const table = makeTable();
        join(table, "guest-a");
        const oldSeatId = requireSeatId(table, "guest-a");
        expectOk(advanceTimers(table, T0 + 15_000));

        const result = expectOk(advanceTimers(table, T0 + 30_000));

        expect(table.seats[0].seatId).toBeNull();
        expect(table.seats[0].status).toBe("empty");
        expect(table.phase).toBe("Empty");
        expect(table.emptyCloseDeadlineMs).toBe(T0 + 30_000 + 60_000);
        expect(table.emptyCloseTimerId).not.toBeNull();
        const releasedEvent = result.events.find(
            (event) => event.type === "seat_updated" && event.seat.seatId === oldSeatId,
        );
        expect(releasedEvent).toMatchObject({ type: "seat_updated", seat: { status: "empty" } });
    });

    it("never evicts a seat that passes in five consecutive windows", () => {
        const table = makeTable();
        join(table, "guest-a");
        join(table, "guest-b");
        const seatIdA = requireSeatId(table, "guest-a");
        const seatIdB = requireSeatId(table, "guest-b");

        for (let window = 0; window < 5; window += 1) {
            const nowMs = T0 + window * 1_000;
            expectOk(pass(table, "guest-a", nowMs));
            expectOk(pass(table, "guest-b", nowMs));
            expect(table.phase).toBe("Betting");
        }

        expect(requireSeatId(table, "guest-a")).toBe(seatIdA);
        expect(requireSeatId(table, "guest-b")).toBe(seatIdB);
        expect(requireSeat(table, "guest-a").missedBetWindows).toBe(0);
        expect(requireSeat(table, "guest-b").missedBetWindows).toBe(0);
    });

    it("resets the missed-window count when the seat bets after missing a window", () => {
        const table = makeTable();
        join(table, "guest-a");
        join(table, "guest-b");
        expectOk(advanceTimers(table, T0 + 15_000));
        expect(requireSeat(table, "guest-a").missedBetWindows).toBe(1);

        expectOk(bet(table, "guest-a", 10, T0 + 16_000));

        expect(requireSeat(table, "guest-a").missedBetWindows).toBe(0);
        expect(requireSeat(table, "guest-b").missedBetWindows).toBe(1);
    });

    it("numbers every event seq consecutively and leaves table.seq at the last event", () => {
        const table = makeTable();
        const allEvents: TableEvent[] = [];
        const record = (result: TableMutationResult): void => {
            allEvents.push(...expectOk(result).events);
        };

        record(seatGuest(table, "guest-a", "conn-a", T0));
        record(seatGuest(table, "guest-b", "conn-b", T0));
        record(bet(table, "guest-a", 10, T0 + 1_000));
        record(pass(table, "guest-b", T0 + 2_000));
        record(requestLeave(table, { guestId: "guest-a", seatId: requireSeatId(table, "guest-a") }, T0 + 3_000));
        record(seatGuest(table, "guest-a", "conn-a2", T0 + 4_000));

        expect(allEvents.length).toBeGreaterThan(0);
        expect(allEvents.map((event) => event.seq)).toEqual(allEvents.map((_event, index) => index + 1));
        expect(table.seq).toBe(allEvents[allEvents.length - 1].seq);
    });
});

describe("leaving", () => {
    it("releases a seat without a live wager and starts the empty timer when it is the last seat", () => {
        const table = makeTable();
        join(table, "guest-a");

        const result = expectOk(
            requestLeave(table, { guestId: "guest-a", seatId: requireSeatId(table, "guest-a") }, T0),
        );

        expect(table.seats[0].seatId).toBeNull();
        expect(table.phase).toBe("Empty");
        expect(table.emptyCloseDeadlineMs).toBe(T0 + 60_000);
        expect(table.emptyCloseTimerId).not.toBeNull();
        expect(result.events.some((event) => event.type === "phase_changed" && event.phase === "Empty")).toBe(true);
    });

    it("keeps a seat with a live wager as leaving without refunding the bet", () => {
        const table = makeTable();
        join(table, "guest-a");
        join(table, "guest-b");
        expectOk(bet(table, "guest-a", 10, T0 + 1_000));

        const result = expectOk(
            requestLeave(table, { guestId: "guest-a", seatId: requireSeatId(table, "guest-a") }, T0 + 2_000),
        );

        const seat = requireSeat(table, "guest-a");
        expect(seat.status).toBe("leaving");
        expect(seat.betChips).toBe(10);
        expect(result.ledgerDeltas).toHaveLength(0);
        expect(result.events.some((event) => event.type === "seat_updated" && event.seat.status === "leaving")).toBe(
            true,
        );

        const second = expectOk(
            requestLeave(table, { guestId: "guest-a", seatId: requireSeatId(table, "guest-a") }, T0 + 3_000),
        );
        expect(second.events).toHaveLength(0);
        expect(second.ledgerDeltas).toHaveLength(0);
    });

    it("releases a leaving seat when the next betting window opens", () => {
        const table = makeTable();
        join(table, "guest-a");
        join(table, "guest-b");
        const oldSeatIdA = requireSeatId(table, "guest-a");
        table.phase = "Idle";
        requireSeat(table, "guest-a").status = "leaving";
        requireSeat(table, "guest-b").status = "disconnected";

        const result = expectOk(seatGuest(table, "guest-b", "conn-guest-b-new", T0 + 1_000));

        expect(table.seats[0].seatId).toBeNull();
        expect(table.phase).toBe("Betting");
        const releasedEvent = result.events.find(
            (event) =>
                event.type === "seat_updated" && event.seat.seatId === oldSeatIdA && event.seat.status === "empty",
        );
        expect(releasedEvent).toMatchObject({ type: "seat_updated", seat: { status: "empty" } });
    });
});

describe("disconnects", () => {
    it("ignores markDisconnected with a stale connection id", () => {
        const table = makeTable();
        join(table, "guest-a", T0, "conn-a");
        const before = JSON.stringify(table);

        const result = expectOk(markDisconnected(table, "guest-a", "stale-conn", T0 + 1_000));

        expect(result.events).toHaveLength(0);
        expect(result.ledgerDeltas).toHaveLength(0);
        expect(JSON.stringify(table)).toBe(before);
    });

    it("releases a disconnected seat without a wager when grace ends", () => {
        const table = makeTable({ bettingWindowMs: 60_000 });
        join(table, "guest-a");

        const disconnected = expectOk(markDisconnected(table, "guest-a", "conn-guest-a", T0));
        expect(disconnected.nextDeadlineMs).toBe(T0 + 30_000);
        expect(requireSeat(table, "guest-a").status).toBe("disconnected");

        expectOk(advanceTimers(table, T0 + 29_999));
        expect(requireSeat(table, "guest-a").status).toBe("disconnected");

        expectOk(advanceTimers(table, T0 + 30_000));
        expect(table.seats[0].seatId).toBeNull();
        expect(table.seats[0].status).toBe("empty");
    });

    it("turns a disconnected seat with a live wager into leaving when grace ends", () => {
        const table = makeTable({ bettingWindowMs: 60_000 });
        join(table, "guest-a");
        join(table, "guest-b");
        expectOk(bet(table, "guest-a", 10, T0 + 1_000));
        expect(table.phase).toBe("Betting");
        expectOk(markDisconnected(table, "guest-a", "conn-guest-a", T0 + 2_000));

        const result = expectOk(advanceTimers(table, T0 + 2_000 + 30_000));

        const seat = requireSeat(table, "guest-a");
        expect(seat.status).toBe("leaving");
        expect(seat.betChips).toBe(10);
        expect(result.ledgerDeltas).toHaveLength(0);
        expect(result.events.some((event) => event.type === "seat_updated" && event.seat.status === "leaving")).toBe(
            true,
        );
    });

    it("enters Idle when all seats disconnect through a no-bet deadline and reopens on reconnect", () => {
        const table = makeTable();
        join(table, "guest-a");
        join(table, "guest-b");
        expectOk(markDisconnected(table, "guest-a", "conn-guest-a", T0));
        expectOk(markDisconnected(table, "guest-b", "conn-guest-b", T0));

        expectOk(advanceTimers(table, T0 + 15_000));

        expect(table.phase).toBe("Idle");
        expect(table.phaseDeadlineMs).toBeNull();
        expect(countSeatedSeats(table)).toBe(2);
        expect(requireSeat(table, "guest-a").status).toBe("disconnected");

        expectOk(seatGuest(table, "guest-a", "conn-guest-a-new", T0 + 16_000));

        expect(table.phase).toBe("Betting");
        expect(table.roundId).not.toBeNull();
        expect(table.phaseDeadlineMs).toBe(T0 + 16_000 + 15_000);
    });
});

describe("empty table timer", () => {
    it("fires once the empty-table close delay elapses", () => {
        const table = makeTable();
        join(table, "guest-a");
        expectOk(requestLeave(table, { guestId: "guest-a", seatId: requireSeatId(table, "guest-a") }, T0));
        const timerId = table.emptyCloseTimerId;
        expect(timerId).not.toBeNull();

        const early = expectOk(advanceTimers(table, T0 + 59_999));
        expect(early).not.toHaveProperty("shouldCloseTable");

        const result = expectOk(advanceTimers(table, T0 + 60_000));

        expect(result.shouldCloseTable).toBe(true);
        expect(table.emptyCloseDeadlineMs).toBeNull();
        expect(table.emptyCloseTimerId).toBe(timerId);
    });

    it("cancels the empty timer when a guest joins before it fires", () => {
        const table = makeTable();
        join(table, "guest-a");
        expectOk(requestLeave(table, { guestId: "guest-a", seatId: requireSeatId(table, "guest-a") }, T0));

        join(table, "guest-b", T0 + 59_000);

        expect(table.phase).toBe("Betting");
        expect(table.emptyCloseTimerId).toBeNull();
        expect(table.emptyCloseDeadlineMs).toBeNull();
        const result = expectOk(advanceTimers(table, T0 + 61_000));
        expect(result).not.toHaveProperty("shouldCloseTable");
    });
});

describe("helpers", () => {
    it("computes the earliest pending deadline and null on a fresh table", () => {
        const fresh = makeTable();
        expect(computeNextDeadlineMs(fresh)).toBeNull();

        const table = makeTable({ bettingWindowMs: 60_000 });
        join(table, "guest-a");
        expect(computeNextDeadlineMs(table)).toBe(T0 + 60_000);

        expectOk(markDisconnected(table, "guest-a", "conn-guest-a", T0 + 1_000));
        expect(computeNextDeadlineMs(table)).toBe(T0 + 1_000 + 30_000);

        table.emptyCloseDeadlineMs = T0 + 20_000;
        expect(computeNextDeadlineMs(table)).toBe(T0 + 20_000);

        const emptyTable = makeTable();
        join(emptyTable, "guest-b");
        expectOk(requestLeave(emptyTable, { guestId: "guest-b", seatId: requireSeatId(emptyTable, "guest-b") }, T0));
        expect(computeNextDeadlineMs(emptyTable)).toBe(T0 + 60_000);
    });

    it("counts seated seats and reports whether a free seat exists", () => {
        const table = makeTable();
        expect(countSeatedSeats(table)).toBe(0);
        expect(hasFreeSeat(table)).toBe(true);

        join(table, "guest-a");
        expect(countSeatedSeats(table)).toBe(1);
        expect(hasFreeSeat(table)).toBe(true);

        for (let index = 1; index < 7; index += 1) {
            join(table, `guest-${index}`);
        }
        expect(countSeatedSeats(table)).toBe(7);
        expect(hasFreeSeat(table)).toBe(false);

        expectOk(requestLeave(table, { guestId: "guest-a", seatId: requireSeatId(table, "guest-a") }, T0));
        expect(countSeatedSeats(table)).toBe(6);
        expect(hasFreeSeat(table)).toBe(true);
    });
});
