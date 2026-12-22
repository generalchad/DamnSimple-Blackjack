import BetterSqlite3 from "better-sqlite3";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GameDatabase, IN_MEMORY_DB_PATH } from "../Database";
import { MIGRATIONS, Migration } from "../migrations";

let tempDir = "";
const openedDatabases: GameDatabase[] = [];

beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "dsb-db-"));
});

afterEach(() => {
    for (const database of openedDatabases.splice(0)) {
        database.close();
    }
    rmSync(tempDir, { recursive: true, force: true });
});

function openTracked(path: string, migrations?: readonly Migration[]): GameDatabase {
    const database = migrations === undefined ? GameDatabase.open(path) : GameDatabase.open(path, migrations);
    openedDatabases.push(database);
    return database;
}

function listTables(connection: BetterSqlite3.Database): string[] {
    const rows = connection
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
        .all() as Array<{ name: string }>;
    return rows.map((row) => row.name);
}

function insertGuest(database: GameDatabase, guestId: string, balanceCents = 1000): void {
    database.connection
        .prepare("INSERT INTO guests (guest_id, balance_cents, created_at, last_seen_at) VALUES (?, ?, ?, ?)")
        .run(guestId, balanceCents, 1000, 1000);
}

function countGuests(database: GameDatabase): number {
    const row = database.connection.prepare("SELECT COUNT(*) AS count FROM guests").get() as { count: number };
    return row.count;
}

describe("GameDatabase", () => {
    it("opens in memory with the full schema and records every migration", () => {
        const database = openTracked(IN_MEMORY_DB_PATH);

        expect(listTables(database.connection)).toEqual([
            "guests",
            "ledger_entries",
            "processed_requests",
            "recovery_codes",
            "schema_migrations",
            "sessions",
            "tables",
        ]);
        expect(database.getAppliedMigrationVersions()).toEqual([1, 2, 3]);
    });

    it("creates missing parent directories for a file database", () => {
        const databasePath = join(tempDir, "nested", "deeper", "game.sqlite");

        openTracked(databasePath);

        expect(existsSync(databasePath)).toBe(true);
    });

    it("applies connection pragmas in order for a file database", () => {
        const database = openTracked(join(tempDir, "pragmas.sqlite"));

        expect(database.connection.pragma("journal_mode", { simple: true })).toBe("wal");
        expect(database.connection.pragma("foreign_keys", { simple: true })).toBe(1);
        expect(database.connection.pragma("synchronous", { simple: true })).toBe(2);
        expect(database.connection.pragma("busy_timeout", { simple: true })).toBe(5000);
    });

    it("reopens an existing file idempotently and keeps its data", () => {
        const databasePath = join(tempDir, "reopen.sqlite");
        const first = openTracked(databasePath);
        insertGuest(first, "guest-1", 2100);
        first.close();

        const second = openTracked(databasePath);
        const row = second.connection.prepare("SELECT balance_cents FROM guests WHERE guest_id = ?").get("guest-1") as
            { balance_cents: number } | undefined;

        expect(second.getAppliedMigrationVersions()).toEqual([1, 2, 3]);
        expect(row?.balance_cents).toBe(2100);
    });

    it("enforces foreign keys", () => {
        const database = openTracked(IN_MEMORY_DB_PATH);

        expect(() =>
            database.connection
                .prepare(
                    "INSERT INTO sessions (session_token_hash, guest_id, created_at, expires_at, last_renewed_at) " +
                        "VALUES (?, ?, ?, ?, ?)",
                )
                .run("token-hash", "unknown-guest", 1000, 2000, 1000),
        ).toThrow(/FOREIGN KEY/i);
    });

    it("enforces non-negative cent balances", () => {
        const database = openTracked(IN_MEMORY_DB_PATH);

        expect(() => insertGuest(database, "negative-insert", -1)).toThrow(/CHECK constraint failed/);

        insertGuest(database, "guest-1", 0);
        expect(() =>
            database.connection.prepare("UPDATE guests SET balance_cents = -1 WHERE guest_id = ?").run("guest-1"),
        ).toThrow(/CHECK constraint failed/);
    });

    it("commits a transaction and returns its value on success", () => {
        const database = openTracked(IN_MEMORY_DB_PATH);

        const result = database.transaction(() => {
            insertGuest(database, "guest-1");
            return "committed";
        });

        expect(result).toBe("committed");
        expect(countGuests(database)).toBe(1);
    });

    it("rolls back every write and rethrows the original error when a transaction fails", () => {
        const database = openTracked(IN_MEMORY_DB_PATH);
        const failure = new Error("write failed");
        let caught: unknown;

        try {
            database.transaction(() => {
                insertGuest(database, "guest-1");
                database.connection
                    .prepare("INSERT INTO tables (table_id, state_json, seq, updated_at) VALUES (?, ?, ?, ?)")
                    .run("table-1", "{}", 1, 1000);
                throw failure;
            });
        } catch (error) {
            caught = error;
        }

        expect(caught).toBe(failure);
        expect(countGuests(database)).toBe(0);
        const tableCount = database.connection.prepare("SELECT COUNT(*) AS count FROM tables").get() as {
            count: number;
        };
        expect(tableCount.count).toBe(0);
    });

    it("creates all expected indexes", () => {
        const database = openTracked(IN_MEMORY_DB_PATH);
        const rows = database.connection
            .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%' ORDER BY name")
            .all() as Array<{ name: string }>;

        expect(rows.map((row) => row.name)).toEqual([
            "idx_ledger_entries_guest_created",
            "idx_processed_requests_created",
            "idx_sessions_guest_id",
        ]);
    });

    it("refuses to open a database newer than the server build", () => {
        const databasePath = join(tempDir, "future.sqlite");
        const raw = new BetterSqlite3(databasePath);
        try {
            raw.exec(
                "CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL)",
            );
            raw.prepare("INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)").run(
                99,
                "future",
                1000,
            );
        } finally {
            raw.close();
        }

        expect(() => GameDatabase.open(databasePath)).toThrow(/newer than/);
    });

    it("rejects invalid migration lists before touching the schema", () => {
        const databasePath = join(tempDir, "untouched.sqlite");
        const seed = new BetterSqlite3(databasePath);
        try {
            seed.exec("CREATE TABLE marker (id INTEGER PRIMARY KEY)");
        } finally {
            seed.close();
        }

        const gapMigrations: readonly Migration[] = [
            { version: 1, name: "one", sql: "CREATE TABLE one (id INTEGER PRIMARY KEY);" },
            { version: 3, name: "three", sql: "CREATE TABLE three (id INTEGER PRIMARY KEY);" },
        ];
        const startingAtTwo: readonly Migration[] = [
            { version: 2, name: "two", sql: "CREATE TABLE two (id INTEGER PRIMARY KEY);" },
        ];

        expect(() => GameDatabase.open(databasePath, gapMigrations)).toThrow(/expected version 2/);
        expect(() => GameDatabase.open(databasePath, startingAtTwo)).toThrow(/expected version 1/);

        const verify = new BetterSqlite3(databasePath);
        try {
            expect(listTables(verify)).toEqual(["marker"]);
        } finally {
            verify.close();
        }
    });

    it("turns half-chip balances and ledger entries into exact cents", () => {
        const databasePath = join(tempDir, "migrate-half-chips.sqlite");
        const halfChips = openTracked(databasePath, MIGRATIONS.slice(0, 2));
        const guest = halfChips.connection.prepare(
            "INSERT INTO guests (guest_id, balance_half_chips, created_at, last_seen_at) VALUES (?, ?, 1, 1)",
        );
        guest.run("even", 2000);
        guest.run("half-dollar", 1961);
        guest.run("broke", 0);
        const entry = halfChips.connection.prepare(
            "INSERT INTO ledger_entries (entry_id, guest_id, table_id, round_id, hand_id, kind, delta_half_chips, " +
                "created_at) VALUES (?, 'half-dollar', 't-1', 'r-1', NULL, ?, ?, 1)",
        );
        entry.run("bet", "bet", -30);
        entry.run("insurance", "insurance", -15);
        entry.run("payout", "hand_payout", 75);
        halfChips.close();

        const cents = openTracked(databasePath);

        expect(
            cents.connection.prepare("SELECT guest_id, balance_cents FROM guests ORDER BY balance_cents").all(),
        ).toEqual([
            { guest_id: "broke", balance_cents: 0 },
            { guest_id: "half-dollar", balance_cents: 98_050 },
            { guest_id: "even", balance_cents: 100_000 },
        ]);
        expect(
            cents.connection.prepare("SELECT entry_id, delta_cents FROM ledger_entries ORDER BY delta_cents").all(),
        ).toEqual([
            { entry_id: "bet", delta_cents: -1500 },
            { entry_id: "insurance", delta_cents: -750 },
            { entry_id: "payout", delta_cents: 3750 },
        ]);
        expect(() => cents.connection.prepare("UPDATE guests SET balance_cents = -1").run()).toThrow();
    });

    it("rolls back a failing migration and propagates the error", () => {
        const databasePath = join(tempDir, "failing.sqlite");
        const migrations: readonly Migration[] = [
            { version: 1, name: "first", sql: "CREATE TABLE first (id INTEGER PRIMARY KEY);" },
            { version: 2, name: "broken", sql: "CREATE TABLE broken (id INTEGER PRIMARY KEY;" },
        ];

        expect(() => GameDatabase.open(databasePath, migrations)).toThrow();

        const verify = new BetterSqlite3(databasePath);
        try {
            expect(listTables(verify)).toEqual(["first", "schema_migrations"]);
            const rows = verify.prepare("SELECT version FROM schema_migrations ORDER BY version ASC").all() as Array<{
                version: number;
            }>;
            expect(rows.map((row) => row.version)).toEqual([1]);
        } finally {
            verify.close();
        }
    });

    it("migrates a v1 database to v2 with composite per-guest processed_requests key", () => {
        const databasePath = join(tempDir, "migrate-v1-v2.sqlite");
        const v1Database = openTracked(databasePath, MIGRATIONS.slice(0, 1));
        expect(v1Database.getAppliedMigrationVersions()).toEqual([1]);
        v1Database.connection
            .prepare(
                "INSERT INTO processed_requests (request_id, guest_id, response_json, created_at) VALUES (?, ?, ?, ?)",
            )
            .run("req-1", "guest-a", '{"seq":1}', 1000);
        v1Database.close();

        const v2Database = openTracked(databasePath);
        expect(v2Database.getAppliedMigrationVersions()).toEqual([1, 2, 3]);

        const existing = v2Database.connection
            .prepare("SELECT response_json FROM processed_requests WHERE guest_id = ? AND request_id = ?")
            .get("guest-a", "req-1") as { response_json: string } | undefined;
        expect(existing?.response_json).toBe('{"seq":1}');

        const columns = v2Database.connection.prepare("PRAGMA table_info(processed_requests)").all() as Array<{
            name: string;
            pk: number;
        }>;
        const pkByColumn = Object.fromEntries(columns.map((column) => [column.name, column.pk]));
        expect(pkByColumn.guest_id).toBe(1);
        expect(pkByColumn.request_id).toBe(2);

        const indexes = v2Database.connection
            .prepare(
                "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'processed_requests' AND name NOT LIKE 'sqlite_%'",
            )
            .all() as Array<{ name: string }>;
        expect(indexes.map((index) => index.name)).toEqual(["idx_processed_requests_created"]);

        const insert = v2Database.connection.prepare(
            "INSERT INTO processed_requests (request_id, guest_id, response_json, created_at) VALUES (?, ?, ?, ?)",
        );
        expect(() => insert.run("req-1", "guest-b", '{"seq":2}', 2000)).not.toThrow();
        expect(() => insert.run("req-1", "guest-a", '{"seq":3}', 3000)).toThrow(/UNIQUE constraint failed/);
    });

    it("allows close to be called twice", () => {
        const database = openTracked(IN_MEMORY_DB_PATH);
        database.close();

        expect(() => database.close()).not.toThrow();
        expect(database.connection.open).toBe(false);
    });
});
