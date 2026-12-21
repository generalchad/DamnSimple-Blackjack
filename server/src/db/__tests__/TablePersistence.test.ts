import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ServerShoe } from "../../../../DamnSimple-Blackjack/src/multiplayer/ServerShoe";
import { placeBet, seatGuest } from "../../../../DamnSimple-Blackjack/src/multiplayer/TableEngine";
import {
    LedgerDelta,
    TableRecord,
    createEmptyTableRecord,
} from "../../../../DamnSimple-Blackjack/src/multiplayer/TableTypes";
import { GameDatabase, IN_MEMORY_DB_PATH } from "../Database";
import { GuestRepository } from "../GuestRepository";
import { TablePersistence } from "../TablePersistence";

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const STARTING_HALF_CHIPS = 2_000;
const NOW = 5_000_000;

let database: GameDatabase;
let persistence: TablePersistence;
let guestId: string;

function openFixtures(path: string): void {
    database = GameDatabase.open(path);
    persistence = new TablePersistence(database);
}

function createGuest(startingHalfChips = STARTING_HALF_CHIPS): string {
    const repository = new GuestRepository(database, { sessionTtlMs: SESSION_TTL_MS, now: () => NOW });
    return repository.createGuestWithSession(startingHalfChips).guest.guestId;
}

function betDelta(entryId: string, deltaHalfChips: number, forGuest = guestId): LedgerDelta {
    return { entryId, guestId: forGuest, roundId: "r-1", handId: null, kind: "bet", deltaHalfChips };
}

function seatedTable(tableId = "table-1"): TableRecord {
    const table = createEmptyTableRecord(
        tableId,
        ServerShoe.fromFixedDraws([], () => 0),
    );
    seatGuest(table, guestId, "conn-1", NOW);
    return table;
}

function balanceOf(id: string): number {
    const row = database.connection
        .prepare("SELECT balance_half_chips AS b FROM guests WHERE guest_id = ?")
        .get(id) as {
        b: number;
    };
    return row.b;
}

function count(table: "ledger_entries" | "tables" | "processed_requests"): number {
    return (database.connection.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number }).c;
}

beforeEach(() => {
    openFixtures(IN_MEMORY_DB_PATH);
    guestId = createGuest();
});

afterEach(() => {
    database.close();
});

describe("getHighestKnownTableNumber", () => {
    it("compares active and retired table numbers numerically and ignores unrelated ids", () => {
        expect(persistence.getHighestKnownTableNumber()).toBe(0);
        const retired = seatedTable("table-10");
        persistence.commitTableMutation({ table: retired, ledgerDeltas: [betDelta("old-bet", -20)], nowMs: NOW });
        persistence.commitTableMutation({ table: retired, ledgerDeltas: [], deleteTable: true, nowMs: NOW });
        for (const id of ["table-9", "table-99x", "other-123"]) {
            persistence.commitTableMutation({ table: seatedTable(id), ledgerDeltas: [], nowMs: NOW });
        }
        expect(persistence.getHighestKnownTableNumber()).toBe(10);

        persistence.commitTableMutation({ table: seatedTable("table-11"), ledgerDeltas: [], nowMs: NOW });
        expect(persistence.getHighestKnownTableNumber()).toBe(11);
    });
});

describe("commitTableMutation", () => {
    it("saves the table, the ledger entry and the new balance together", () => {
        const table = seatedTable();

        const result = persistence.commitTableMutation({
            table,
            ledgerDeltas: [betDelta("entry-1", -20)],
            nowMs: NOW,
        });

        expect(result.updatedBalances.get(guestId)).toBe(STARTING_HALF_CHIPS - 20);
        expect(balanceOf(guestId)).toBe(STARTING_HALF_CHIPS - 20);
        expect(count("ledger_entries")).toBe(1);
        expect(persistence.loadAllTables(() => 0).map((saved) => saved.tableId)).toEqual(["table-1"]);
    });

    it("rolls everything back when a delta would make the balance negative", () => {
        const table = seatedTable();

        expect(() =>
            persistence.commitTableMutation({
                table,
                ledgerDeltas: [betDelta("entry-1", -20), betDelta("entry-2", -STARTING_HALF_CHIPS)],
                processedRequest: { requestId: "req-1", guestId, responseJson: "{}" },
                nowMs: NOW,
            }),
        ).toThrow();

        expect(balanceOf(guestId)).toBe(STARTING_HALF_CHIPS);
        expect(count("ledger_entries")).toBe(0);
        expect(count("tables")).toBe(0);
        expect(count("processed_requests")).toBe(0);
    });

    it("never applies the same ledger entry twice", () => {
        const table = seatedTable();
        persistence.commitTableMutation({ table, ledgerDeltas: [betDelta("entry-1", -20)], nowMs: NOW });

        expect(() =>
            persistence.commitTableMutation({ table, ledgerDeltas: [betDelta("entry-1", -20)], nowMs: NOW }),
        ).toThrow();

        expect(balanceOf(guestId)).toBe(STARTING_HALF_CHIPS - 20);
        expect(count("ledger_entries")).toBe(1);
    });

    it("rejects a delta for an unknown guest without saving the table", () => {
        const table = seatedTable();

        expect(() =>
            persistence.commitTableMutation({
                table,
                ledgerDeltas: [betDelta("entry-1", 20, "ghost")],
                nowMs: NOW,
            }),
        ).toThrow();

        expect(count("tables")).toBe(0);
    });

    it("deletes the table row when asked", () => {
        const table = seatedTable();
        persistence.commitTableMutation({ table, ledgerDeltas: [], nowMs: NOW });

        persistence.commitTableMutation({ table, ledgerDeltas: [], deleteTable: true, nowMs: NOW });

        expect(count("tables")).toBe(0);
    });
});

describe("processed requests", () => {
    it("replays the stored response for the same guest and request id", () => {
        const table = seatedTable();
        expect(persistence.getProcessedRequest("req-1", guestId)).toBeNull();

        persistence.commitTableMutation({
            table,
            ledgerDeltas: [betDelta("entry-1", -20)],
            processedRequest: { requestId: "req-1", guestId, responseJson: '{"seq":3}' },
            nowMs: NOW,
        });

        expect(persistence.getProcessedRequest("req-1", guestId)).toBe('{"seq":3}');
        expect(persistence.getProcessedRequest("req-1", "someone-else")).toBeNull();
    });

    it("refuses to record a request twice and leaves balances alone", () => {
        const table = seatedTable();
        const processedRequest = { requestId: "req-1", guestId, responseJson: "{}" };
        persistence.commitTableMutation({ table, ledgerDeltas: [], processedRequest, nowMs: NOW });

        expect(() =>
            persistence.commitTableMutation({
                table,
                ledgerDeltas: [betDelta("entry-9", -20)],
                processedRequest,
                nowMs: NOW,
            }),
        ).toThrow();

        expect(balanceOf(guestId)).toBe(STARTING_HALF_CHIPS);
    });

    it("allows different guests to commit the same request id independently", () => {
        const secondGuestId = createGuest();
        const table = seatedTable();

        persistence.commitTableMutation({
            table,
            ledgerDeltas: [betDelta("entry-a", -20, guestId)],
            processedRequest: { requestId: "req-1", guestId, responseJson: '{"guest":"a"}' },
            nowMs: NOW,
        });
        persistence.commitTableMutation({
            table,
            ledgerDeltas: [betDelta("entry-b", -40, secondGuestId)],
            processedRequest: { requestId: "req-1", guestId: secondGuestId, responseJson: '{"guest":"b"}' },
            nowMs: NOW,
        });

        expect(persistence.getProcessedRequest("req-1", guestId)).toBe('{"guest":"a"}');
        expect(persistence.getProcessedRequest("req-1", secondGuestId)).toBe('{"guest":"b"}');
        expect(balanceOf(guestId)).toBe(STARTING_HALF_CHIPS - 20);
        expect(balanceOf(secondGuestId)).toBe(STARTING_HALF_CHIPS - 40);
    });

    it("prunes only records older than the cutoff", () => {
        const table = seatedTable();
        persistence.commitTableMutation({
            table,
            ledgerDeltas: [],
            processedRequest: { requestId: "old", guestId, responseJson: "{}" },
            nowMs: 1_000,
        });
        persistence.commitTableMutation({
            table,
            ledgerDeltas: [],
            processedRequest: { requestId: "new", guestId, responseJson: "{}" },
            nowMs: 9_000,
        });

        expect(persistence.pruneOldProcessedRequests(5_000)).toBe(1);

        expect(persistence.getProcessedRequest("old", guestId)).toBeNull();
        expect(persistence.getProcessedRequest("new", guestId)).toBe("{}");
    });
});

describe("restart restore", () => {
    it("reloads the exact table and shoe after the database file is reopened", () => {
        database.close();
        const directory = mkdtempSync(join(tmpdir(), "dsb-persistence-"));
        const path = join(directory, "test.sqlite");
        try {
            openFixtures(path);
            guestId = createGuest();
            const table = seatedTable();
            const seat = table.seats[0];
            placeBet(
                table,
                {
                    guestId,
                    seatId: seat.seatId as string,
                    roundId: table.roundId as string,
                    decisionId: seat.betDecisionId as string,
                    betChips: 10,
                },
                STARTING_HALF_CHIPS,
                NOW,
            );
            persistence.commitTableMutation({ table, ledgerDeltas: [betDelta("entry-1", -20)], nowMs: NOW });
            const expectedShoe = table.shoe.serialize();
            database.close();

            openFixtures(path);
            const [restored] = persistence.loadAllTables(() => 0);

            expect(restored.phase).toBe("Dealing");
            expect(restored.shoe.serialize()).toEqual(expectedShoe);
            expect(restored.dealerCards).toHaveLength(2);
            expect(restored.seats[0].betChips).toBe(10);
            expect(balanceOf(guestId)).toBe(STARTING_HALF_CHIPS - 20);
        } finally {
            database.close();
            rmSync(directory, { recursive: true, force: true });
        }
    });
});
