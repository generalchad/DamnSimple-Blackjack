import { existsSync, linkSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { serializeTable } from "../../../DamnSimple-Blackjack/src/multiplayer/TableSerializer";
import { placeBet, seatGuest } from "../../../DamnSimple-Blackjack/src/multiplayer/TableEngine";
import { createEmptyTableRecord, TableRecord } from "../../../DamnSimple-Blackjack/src/multiplayer/TableTypes";
import { backupDatabase, parseBackupArgs } from "../../scripts/backup-db";
import { GameDatabase } from "../db/Database";
import { GuestRepository } from "../db/GuestRepository";
import { TablePersistence } from "../db/TablePersistence";
import { createTempDir, fixedShoe, parseCard, removeTempDir } from "./e2eHelpers";

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const NOW = 2_000_000;

let tempDir = "";
const openedDatabases: GameDatabase[] = [];

function openTracked(path: string): GameDatabase {
    const database = GameDatabase.open(path);
    openedDatabases.push(database);
    return database;
}

function readLedgerRows(database: GameDatabase): unknown[] {
    return database.connection
        .prepare(
            "SELECT entry_id, guest_id, table_id, round_id, hand_id, kind, delta_cents, created_at " +
                "FROM ledger_entries ORDER BY entry_id ASC",
        )
        .all();
}

function readRecoveryRows(database: GameDatabase): unknown[] {
    return database.connection
        .prepare("SELECT guest_id, code_hash, created_at, rotated_at FROM recovery_codes ORDER BY guest_id ASC")
        .all();
}

beforeEach(() => {
    tempDir = createTempDir();
});

afterEach(() => {
    try {
        for (const database of openedDatabases.splice(0).reverse()) {
            try {
                database.close();
            } catch {
                // Keep closing remaining handles so Windows temp-dir cleanup is not blocked.
            }
        }
    } finally {
        removeTempDir(tempDir);
    }
});

describe("backupDatabase", () => {
    it("backs up a live WAL database with guests, sessions, recovery codes, ledger, and a mid-round table", async () => {
        const sourcePath = join(tempDir, "source.sqlite");
        const destPath = join(tempDir, "backups", "nested", "backup.sqlite");

        const sourceDatabase = openTracked(sourcePath);
        sourceDatabase.connection.pragma("wal_autocheckpoint = 0");
        sourceDatabase.connection.pragma("wal_checkpoint(TRUNCATE)");
        const sourceGuests = new GuestRepository(sourceDatabase, {
            sessionTtlMs: SESSION_TTL_MS,
            now: () => NOW,
        });
        const sourcePersistence = new TablePersistence(sourceDatabase);

        const alice = sourceGuests.createGuestWithSession(120_000);
        const bob = sourceGuests.createGuestWithSession(90000);
        const carol = sourceGuests.createGuestWithSession(49950);
        const aliceRecoveryCode = sourceGuests.generateRecoveryCode(alice.guest.guestId);

        const table = createEmptyTableRecord(
            "table-main",
            fixedShoe(["10s", "9h", "8d", "7c", "6s", "5h", "As", "Kd"]),
        );
        const aliceSeat = seatGuest(table, alice.guest.guestId, "conn-alice", NOW);
        const bobSeat = seatGuest(table, bob.guest.guestId, "conn-bob", NOW);
        expect(aliceSeat.ok).toBe(true);
        expect(bobSeat.ok).toBe(true);
        if (!aliceSeat.ok || !bobSeat.ok) {
            throw new Error("Failed to seat test guests.");
        }

        const aliceBet = placeBet(
            table,
            {
                guestId: alice.guest.guestId,
                seatId: aliceSeat.seatId,
                roundId: table.roundId as string,
                decisionId: table.seats[aliceSeat.seatIndex].betDecisionId as string,
                betChips: 25,
            },
            alice.guest.balanceCents,
            NOW,
        );
        const bobBet = placeBet(
            table,
            {
                guestId: bob.guest.guestId,
                seatId: bobSeat.seatId,
                roundId: table.roundId as string,
                decisionId: table.seats[bobSeat.seatIndex].betDecisionId as string,
                betChips: 10,
            },
            bob.guest.balanceCents,
            NOW,
        );
        expect(aliceBet.ok).toBe(true);
        expect(bobBet.ok).toBe(true);
        if (!aliceBet.ok || !bobBet.ok) {
            throw new Error("Failed to place test bets.");
        }

        sourcePersistence.commitTableMutation({
            table,
            ledgerDeltas: [...aliceBet.ledgerDeltas, ...bobBet.ledgerDeltas],
            nowMs: NOW,
        });

        expect(table.phase).toBe("Dealing");
        expect(table.seq).toBeGreaterThan(0);
        expect(table.dealerCards).toHaveLength(2);
        expect(table.dealerHoleCardId).toBe(table.dealerCards[0].id);
        expect(table.dealerCards[0].faceUp).toBe(false);
        expect(table.dealerCards[1].faceUp).toBe(true);
        expect(table.seats[aliceSeat.seatIndex].betChips).toBe(25);
        expect(table.seats[bobSeat.seatIndex].betChips).toBe(10);
        expect(table.seats[aliceSeat.seatIndex].hands[0].cards).toHaveLength(2);
        expect(table.seats[bobSeat.seatIndex].hands[0].cards).toHaveLength(2);

        const expectedSourceLedger = readLedgerRows(sourceDatabase);
        expect(expectedSourceLedger).toHaveLength(2);
        const expectedRecoveryRows = readRecoveryRows(sourceDatabase);
        expect(expectedRecoveryRows).toHaveLength(1);
        const expectedTableState = serializeTable(table);
        const expectedShoeState = table.shoe.serialize();

        const walPath = `${sourcePath}-wal`;
        expect(existsSync(walPath)).toBe(true);
        expect(statSync(walPath).size).toBeGreaterThan(0);

        const result = await backupDatabase(sourcePath, destPath);

        expect(result.integrityCheck).toBe("ok");
        expect(result.sourcePath).toBe(resolve(sourcePath));
        expect(result.destPath).toBe(resolve(destPath));

        const restoredDatabase = openTracked(destPath);
        expect(restoredDatabase.connection.pragma("integrity_check", { simple: true })).toBe("ok");
        const restoredGuests = new GuestRepository(restoredDatabase, {
            sessionTtlMs: SESSION_TTL_MS,
            now: () => NOW,
        });
        const restoredPersistence = new TablePersistence(restoredDatabase);

        for (const issued of [alice, bob, carol]) {
            expect(restoredGuests.getGuest(issued.guest.guestId)?.balanceCents).toBe(
                sourceGuests.getGuest(issued.guest.guestId)?.balanceCents,
            );
        }
        expect(restoredGuests.getGuest(alice.guest.guestId)?.balanceCents).toBe(117_500);
        expect(restoredGuests.getGuest(bob.guest.guestId)?.balanceCents).toBe(89_000);
        expect(restoredGuests.getGuest(carol.guest.guestId)?.balanceCents).toBe(49950);

        for (const issued of [alice, bob, carol]) {
            const validated = restoredGuests.validateAndRenewSession(issued.rawSessionToken);
            expect(validated?.guest.guestId).toBe(issued.guest.guestId);
        }

        expect(readLedgerRows(restoredDatabase)).toEqual(expectedSourceLedger);
        expect(readRecoveryRows(restoredDatabase)).toEqual(expectedRecoveryRows);
        expect(restoredGuests.hasRecoveryCode(alice.guest.guestId)).toBe(true);

        const restoredTables = restoredPersistence.loadAllTables(() => 0);
        expect(restoredTables).toHaveLength(1);
        const restoredTable = restoredTables[0] as TableRecord;
        expect(restoredTable.tableId).toBe(table.tableId);
        expect(restoredTable.seq).toBe(table.seq);
        expect(restoredTable.dealerCards).toEqual(table.dealerCards);
        expect(restoredTable.dealerHoleCardId).toBe(table.dealerHoleCardId);
        expect(restoredTable.seats).toEqual(table.seats);
        expect(restoredTable.shoe.serialize()).toEqual(expectedShoeState);
        expect(serializeTable(restoredTable)).toBe(expectedTableState);

        const nextSourceCards = Array.from({ length: 5 }, () => table.shoe.draw([]));
        const nextRestoredCards = Array.from({ length: 5 }, () => restoredTable.shoe.draw([]));
        expect(nextRestoredCards).toEqual(nextSourceCards);
        expect(nextRestoredCards.slice(0, 2)).toEqual([parseCard("As"), parseCard("Kd")]);

        const redeemed = restoredGuests.redeemRecoveryCode(aliceRecoveryCode);
        expect(redeemed?.guest.guestId).toBe(alice.guest.guestId);
        expect(redeemed?.guest.balanceCents).toBe(117_500);
        expect(redeemed?.newRecoveryCode).not.toBe(aliceRecoveryCode);
        expect(restoredGuests.validateAndRenewSession(redeemed?.rawSessionToken ?? "")?.guest.guestId).toBe(
            alice.guest.guestId,
        );
        expect(restoredGuests.redeemRecoveryCode(aliceRecoveryCode)).toBeNull();
    });

    it("rejects a missing source file", async () => {
        const sourcePath = join(tempDir, "missing.sqlite");
        const destPath = join(tempDir, "backup.sqlite");

        await expect(backupDatabase(sourcePath, destPath)).rejects.toThrow(/not found/i);
        expect(existsSync(destPath)).toBe(false);
    });

    it("rejects backing up a database onto itself or an existing file", async () => {
        const sourcePath = join(tempDir, "same.sqlite");
        const sourceDatabase = openTracked(sourcePath);
        const guests = new GuestRepository(sourceDatabase, { sessionTtlMs: SESSION_TTL_MS, now: () => NOW });
        const created = guests.createGuestWithSession(25000);

        await expect(backupDatabase(sourcePath, join(tempDir, ".", "same.sqlite"))).rejects.toThrow(/must differ/i);
        if (process.platform === "win32") {
            await expect(backupDatabase(sourcePath, sourcePath.toUpperCase())).rejects.toThrow(/must differ/i);
        }

        const hardLinkPath = join(tempDir, "hardlink.sqlite");
        linkSync(sourcePath, hardLinkPath);
        await expect(backupDatabase(sourcePath, hardLinkPath)).rejects.toThrow(/already exists/i);

        const existingDest = join(tempDir, "existing.sqlite");
        writeFileSync(existingDest, "sentinel-backup-bytes", "utf8");
        await expect(backupDatabase(sourcePath, existingDest)).rejects.toThrow(/already exists/i);
        expect(readFileSync(existingDest, "utf8")).toBe("sentinel-backup-bytes");
        expect(guests.getGuest(created.guest.guestId)?.balanceCents).toBe(25000);
        expect(readdirSync(tempDir).filter((name) => name.includes(".tmp-"))).toEqual([]);
    });

    it("rejects empty source and destination paths", async () => {
        await expect(backupDatabase("", join(tempDir, "dest.sqlite"))).rejects.toThrow(/sourcePath/);
        await expect(backupDatabase(join(tempDir, "source.sqlite"), "")).rejects.toThrow(/destPath/);
    });
});

describe("parseBackupArgs", () => {
    it("defaults --db to DB_PATH and accepts an explicit --out", () => {
        expect(parseBackupArgs(["--out", "copy.sqlite"], { DB_PATH: "live.sqlite" })).toEqual({
            dbPath: "live.sqlite",
            outPath: "copy.sqlite",
        });
    });

    it("lets an explicit --db override DB_PATH", () => {
        expect(parseBackupArgs(["--db", "other.sqlite", "--out", "copy.sqlite"], { DB_PATH: "live.sqlite" })).toEqual({
            dbPath: "other.sqlite",
            outPath: "copy.sqlite",
        });
    });

    it("rejects a missing --out flag or value", () => {
        expect(() => parseBackupArgs(["--db", "live.sqlite"], {})).toThrow(/--out/);
        expect(() => parseBackupArgs(["--db", "live.sqlite", "--out"], {})).toThrow(/Missing value for --out/);
        expect(() => parseBackupArgs(["--db", "live.sqlite", "--out", "--db"], {})).toThrow(/Missing value for --out/);
    });

    it("rejects an unknown flag without echoing its value", () => {
        expect(() => parseBackupArgs(["--out", "copy.sqlite", "--bogus-secret"], {})).toThrow(/^Unknown argument\./);
        expect(() => parseBackupArgs(["--out", "copy.sqlite", "--bogus-secret"], {})).not.toThrow(/bogus-secret/);
        expect(() => parseBackupArgs(["extra-secret"], { DB_PATH: "live.sqlite" })).toThrow(/^Unknown argument\./);
        expect(() => parseBackupArgs(["extra-secret"], { DB_PATH: "live.sqlite" })).not.toThrow(/extra-secret/);
    });

    it("rejects a missing db path when DB_PATH is unset", () => {
        expect(() => parseBackupArgs(["--out", "copy.sqlite"], {})).toThrow(/DB_PATH/);
        expect(() => parseBackupArgs(["--db", "live.sqlite", "--out", "copy.sqlite"], {})).not.toThrow();
    });
});
