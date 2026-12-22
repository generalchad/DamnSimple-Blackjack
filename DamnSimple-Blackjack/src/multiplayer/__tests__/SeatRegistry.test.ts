import { ServerShoe } from "../ServerShoe";
import { SeatRegistry } from "../SeatRegistry";
import { advanceTimers, findSeatByGuest, placeBet, requestLeave } from "../TableEngine";
import { createEmptyTableRecord, TableRecord } from "../TableTypes";

const T0 = 1_000_000;
const SEVEN_SEAT_TABLES = 2;

function makeRegistry(
    maxTables = 10,
    seatsForTable: (index: number) => 6 | 7 = () => 7,
    highestKnownTableNumber?: number,
): SeatRegistry {
    let created = 0;
    return new SeatRegistry({
        maxTables,
        // Table config is read when a table opens, so the seat count follows creation order.
        get tableConfig() {
            return { maxSeats: seatsForTable(created++) };
        },
        createShoe: () => ServerShoe.fromFixedDraws([]),
        highestKnownTableNumber,
    });
}

function join(registry: SeatRegistry, guestId: string, nowMs = T0): string {
    const result = registry.joinOrReconnect(guestId, `conn-${guestId}`, nowMs);
    if (!result.ok) {
        throw new Error(`${guestId} could not join: ${result.code}`);
    }
    return result.tableId;
}

function seatedCount(registry: SeatRegistry, tableId: string): number {
    const table = registry.tables.get(tableId) as TableRecord;
    return table.seats.filter((seat) => seat.seatId !== null).length;
}

function leave(registry: SeatRegistry, guestId: string, nowMs = T0): void {
    const table = registry.getTableForGuest(guestId) as TableRecord;
    const seat = findSeatByGuest(table, guestId);
    const result = requestLeave(table, { guestId, seatId: seat?.seatId as string }, nowMs);
    expect(result.ok).toBe(true);
    registry.syncGuestIndexForTable(table.tableId);
}

describe("joinOrReconnect routing", () => {
    it("fills tables of 7, 7 and 6 for 20 simultaneous arrivals", () => {
        const registry = makeRegistry(10, (index) => (index === SEVEN_SEAT_TABLES ? 6 : 7));
        const tableIds = Array.from({ length: 20 }, (_, index) => join(registry, `guest-${index}`));

        expect(registry.tables.size).toBe(3);
        expect([...registry.tables.keys()].map((id) => seatedCount(registry, id))).toEqual([7, 7, 6]);
        expect(new Set(tableIds).size).toBe(3);
        expect(tableIds.slice(0, 7).every((id) => id === "table-1")).toBe(true);
    });

    it("opens table B for the eighth guest and lets the ninth fill a vacancy on table A", () => {
        const registry = makeRegistry();
        for (let index = 0; index < 7; index += 1) {
            join(registry, `guest-${index}`);
        }
        const eighth = join(registry, "guest-7");
        expect(eighth).toBe("table-2");

        leave(registry, "guest-0");
        const ninth = join(registry, "guest-8");

        expect(ninth).toBe("table-1");
        expect(seatedCount(registry, "table-1")).toBe(7);
        expect(seatedCount(registry, "table-2")).toBe(1);
    });

    it("prefers the fullest table with room and breaks ties by creation order", () => {
        const registry = makeRegistry();
        for (let index = 0; index < 8; index += 1) {
            join(registry, `guest-${index}`);
        }
        leave(registry, "guest-0");
        leave(registry, "guest-1");
        expect(seatedCount(registry, "table-1")).toBe(5);

        expect(join(registry, "newcomer")).toBe("table-1");
    });

    it("returns a reconnecting guest to the same seat", () => {
        const registry = makeRegistry();
        const first = registry.joinOrReconnect("guest-a", "conn-1", T0);
        const second = registry.joinOrReconnect("guest-a", "conn-1", T0 + 1_000);

        expect(first.ok && second.ok).toBe(true);
        if (first.ok && second.ok) {
            expect(second.tableId).toBe(first.tableId);
            expect(second.seatId).toBe(first.seatId);
            expect(second.isReconnect).toBe(true);
            expect(second.replacedConnectionId).toBeNull();
        }
    });

    it("reports the replaced connection when a second tab takes over", () => {
        const registry = makeRegistry();
        registry.joinOrReconnect("guest-a", "tab-1", T0);

        const result = registry.joinOrReconnect("guest-a", "tab-2", T0 + 1_000);

        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.replacedConnectionId).toBe("tab-1");
        }
        expect(registry.tables.size).toBe(1);
    });

    it("never seats a guest at a second table", () => {
        const registry = makeRegistry();
        for (let index = 0; index < 7; index += 1) {
            join(registry, `guest-${index}`);
        }
        join(registry, "guest-7");

        const again = join(registry, "guest-0");

        expect(again).toBe("table-1");
        expect(seatedCount(registry, "table-1")).toBe(7);
        expect(seatedCount(registry, "table-2")).toBe(1);
    });

    it("returns TABLE_BUSY at the table cap without changing any table", () => {
        const registry = makeRegistry(1);
        for (let index = 0; index < 7; index += 1) {
            join(registry, `guest-${index}`);
        }

        const result = registry.joinOrReconnect("guest-7", "conn-7", T0);

        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("TABLE_BUSY");
        }
        expect(registry.tables.size).toBe(1);
        expect(registry.guestToTable.has("guest-7")).toBe(false);
    });

    it("forgets a guest the engine released so they can join anew", () => {
        const registry = makeRegistry();
        join(registry, "guest-a");
        const table = registry.getTableForGuest("guest-a") as TableRecord;
        table.seats[0] = { ...table.seats[0], seatId: null, guestId: null, status: "empty" };

        expect(registry.getTableForGuest("guest-a")).toBeNull();
        expect(join(registry, "guest-a")).toBe("table-1");
    });
});

describe("wagers and restore", () => {
    it("reports an active wager only while a bet is live", () => {
        const registry = makeRegistry();
        join(registry, "guest-a");
        join(registry, "guest-b");
        const table = registry.getTableForGuest("guest-a") as TableRecord;
        const seat = findSeatByGuest(table, "guest-a");
        expect(registry.hasActiveWager("guest-a")).toBe(false);

        const bet = placeBet(
            table,
            {
                guestId: "guest-a",
                seatId: seat?.seatId as string,
                roundId: table.roundId as string,
                decisionId: seat?.betDecisionId as string,
                betChips: 10,
            },
            100_000,
            T0,
        );

        expect(bet.ok).toBe(true);
        expect(registry.hasActiveWager("guest-a")).toBe(true);
        expect(registry.hasActiveWager("guest-b")).toBe(false);
        expect(registry.hasActiveWager("unknown")).toBe(false);
    });

    it("rebuilds the guest index and table counter from restored tables", () => {
        const source = makeRegistry();
        join(source, "guest-a");
        join(source, "guest-b");
        const restored = makeRegistry();

        restored.restoreTable(source.tables.get("table-1") as TableRecord);

        expect(restored.getTableForGuest("guest-a")?.tableId).toBe("table-1");
        expect(restored.getTableForGuest("guest-b")?.tableId).toBe("table-1");
        const other = createEmptyTableRecord("table-9", ServerShoe.fromFixedDraws([]));
        restored.restoreTable(other);
        for (let index = 0; index < 20; index += 1) {
            join(restored, `fresh-${index}`);
        }
        expect(restored.tables.has("table-10")).toBe(true);
    });
});

describe("table numbering across restarts", () => {
    it("starts at table-1 with no known table number", () => {
        const registry = makeRegistry();

        expect(join(registry, "guest-a")).toBe("table-1");
    });

    it("starts above the highest known table number and keeps counting", () => {
        const registry = makeRegistry(10, () => 7, 10);

        for (let index = 0; index < 7; index += 1) {
            expect(join(registry, `guest-${index}`)).toBe("table-11");
        }
        expect(join(registry, "guest-7")).toBe("table-12");
    });

    it("keeps restored table numbers monotonic when suffixes arrive out of order", () => {
        const restored = makeRegistry(10, () => 7, 7);
        restored.restoreTable(createEmptyTableRecord("table-9", ServerShoe.fromFixedDraws([])));
        restored.restoreTable(createEmptyTableRecord("table-3", ServerShoe.fromFixedDraws([])));
        for (let index = 0; index < 14; index += 1) {
            join(restored, `guest-${index}`);
        }

        expect([...restored.tables.keys()].sort()).toEqual(["table-3", "table-9"]);
        expect(join(restored, "guest-14")).toBe("table-10");
    });

    it("prefers an existing guest's seat over opening a higher-numbered table", () => {
        const source = makeRegistry();
        join(source, "guest-a");
        const restored = makeRegistry(10, () => 7, 10);
        restored.restoreTable(source.tables.get("table-1") as TableRecord);

        const result = restored.joinOrReconnect("guest-a", "conn-new", T0 + 1_000);

        expect(result).toMatchObject({ ok: true, tableId: "table-1", isReconnect: true });
        for (let index = 0; index < 6; index += 1) {
            join(restored, `guest-${index}`);
        }
        expect(join(restored, "guest-6")).toBe("table-11");
    });

    it("rejects unsafe table numbers instead of repeating an id", () => {
        expect(() => makeRegistry(10, () => 7, Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);

        const registry = makeRegistry(10, () => 7, Number.MAX_SAFE_INTEGER - 1);
        for (let index = 0; index < 7; index += 1) {
            expect(join(registry, `guest-${index}`)).toBe(`table-${Number.MAX_SAFE_INTEGER}`);
        }
        expect(() => join(registry, "guest-7")).toThrow(RangeError);
    });
});

describe("retirement", () => {
    it("retires an empty table after the close timer and returns the site to zero tables", () => {
        const registry = makeRegistry();
        join(registry, "guest-a");
        leave(registry, "guest-a", T0);
        const table = registry.tables.get("table-1") as TableRecord;
        expect(registry.retireTableIfEmpty("table-1", T0)).toBe(false);

        const result = advanceTimers(table, T0 + table.config.emptyTableCloseMs);
        expect(result.ok && result.shouldCloseTable).toBe(true);

        expect(registry.retireTableIfEmpty("table-1", T0 + table.config.emptyTableCloseMs)).toBe(true);
        expect(registry.tables.size).toBe(0);
    });

    it("keeps a table that a guest joined before the timer was honoured", () => {
        const registry = makeRegistry();
        join(registry, "guest-a");
        leave(registry, "guest-a", T0);
        const table = registry.tables.get("table-1") as TableRecord;
        advanceTimers(table, T0 + table.config.emptyTableCloseMs);

        join(registry, "guest-b", T0 + table.config.emptyTableCloseMs + 1);

        expect(registry.retireTableIfEmpty("table-1", T0 + table.config.emptyTableCloseMs + 2)).toBe(false);
        expect(registry.tables.size).toBe(1);
    });
});
