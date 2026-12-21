import type BetterSqlite3 from "better-sqlite3";
import { RandomIntFn } from "../../../DamnSimple-Blackjack/src/multiplayer/ServerShoe";
import { deserializeTable, serializeTable } from "../../../DamnSimple-Blackjack/src/multiplayer/TableSerializer";
import { LedgerDelta, TableRecord } from "../../../DamnSimple-Blackjack/src/multiplayer/TableTypes";
import { GameDatabase } from "./Database";

type PreparedStatement = BetterSqlite3.Statement<unknown[]>;

/** A request id recorded with the response sent for it, so a retry replays the same answer. */
export interface ProcessedRequestRecord {
    requestId: string;
    guestId: string;
    responseJson: string;
}

export interface CommitTableMutationParams {
    table: TableRecord;
    ledgerDeltas: readonly LedgerDelta[];
    processedRequest?: ProcessedRequestRecord | undefined;
    /** Removes the table row instead of saving it, as when an empty table retires. */
    deleteTable?: boolean | undefined;
    nowMs: number;
}

export interface CommitTableMutationResult {
    /** The balance of every guest named in `ledgerDeltas`, after the commit. */
    updatedBalances: Map<string, number>;
}

interface TableRow {
    state_json: string;
}

interface BalanceRow {
    balance_half_chips: number;
}

interface HighestKnownTableNumberRow {
    highestKnownTableNumber: number;
}

/**
 * Saves a table change, its ledger entries, the guest balance changes and the request record
 * in one transaction. The caller sends nothing to a socket until `commitTableMutation` returns,
 * so an accepted action is never lost to a crash and a credit is never applied twice.
 */
export class TablePersistence {
    private readonly database: GameDatabase;

    private readonly selectProcessedRequestStatement: PreparedStatement;
    private readonly insertProcessedRequestStatement: PreparedStatement;
    private readonly insertLedgerEntryStatement: PreparedStatement;
    private readonly updateBalanceStatement: PreparedStatement;
    private readonly selectBalanceStatement: PreparedStatement;
    private readonly upsertTableStatement: PreparedStatement;
    private readonly deleteTableStatement: PreparedStatement;
    private readonly selectTablesStatement: PreparedStatement;
    private readonly selectHighestKnownTableNumberStatement: PreparedStatement;
    private readonly pruneProcessedRequestsStatement: PreparedStatement;

    public constructor(database: GameDatabase) {
        this.database = database;
        const connection = database.connection;
        this.selectProcessedRequestStatement = connection.prepare(
            "SELECT response_json FROM processed_requests WHERE guest_id = ? AND request_id = ?",
        );
        this.insertProcessedRequestStatement = connection.prepare(
            "INSERT INTO processed_requests (request_id, guest_id, response_json, created_at) VALUES (?, ?, ?, ?)",
        );
        this.insertLedgerEntryStatement = connection.prepare(
            "INSERT INTO ledger_entries (entry_id, guest_id, table_id, round_id, hand_id, kind, delta_half_chips, " +
                "created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        );
        this.updateBalanceStatement = connection.prepare(
            "UPDATE guests SET balance_half_chips = balance_half_chips + ? WHERE guest_id = ?",
        );
        this.selectBalanceStatement = connection.prepare("SELECT balance_half_chips FROM guests WHERE guest_id = ?");
        this.upsertTableStatement = connection.prepare(
            "INSERT INTO tables (table_id, state_json, seq, updated_at) VALUES (?, ?, ?, ?) " +
                "ON CONFLICT(table_id) DO UPDATE SET state_json = excluded.state_json, seq = excluded.seq, " +
                "updated_at = excluded.updated_at",
        );
        this.deleteTableStatement = connection.prepare("DELETE FROM tables WHERE table_id = ?");
        this.selectTablesStatement = connection.prepare("SELECT state_json FROM tables ORDER BY rowid ASC");
        this.selectHighestKnownTableNumberStatement = connection.prepare(
            "SELECT COALESCE(MAX(CAST(substr(table_id, 7) AS INTEGER)), 0) AS highestKnownTableNumber " +
                "FROM (SELECT table_id FROM tables UNION ALL SELECT table_id FROM ledger_entries) " +
                "WHERE table_id GLOB 'table-[0-9]*' " +
                "AND substr(table_id, 7) NOT GLOB '*[^0-9]*'",
        );
        this.pruneProcessedRequestsStatement = connection.prepare(
            "DELETE FROM processed_requests WHERE created_at < ?",
        );
    }

    /** The response recorded for a request this guest already committed, or null. */
    public getProcessedRequest(requestId: string, guestId: string): string | null {
        const row = this.selectProcessedRequestStatement.get(guestId, requestId) as
            { response_json: string } | undefined;
        return row === undefined ? null : row.response_json;
    }

    /**
     * Commits everything one mutation changed. Any failure, including a negative balance, a
     * repeated ledger entry or a repeated request id for the same guest, rolls the whole commit
     * back and rethrows.
     */
    public commitTableMutation(params: CommitTableMutationParams): CommitTableMutationResult {
        const { table, ledgerDeltas, processedRequest, nowMs } = params;
        return this.database.transaction((): CommitTableMutationResult => {
            if (processedRequest !== undefined) {
                this.insertProcessedRequestStatement.run(
                    processedRequest.requestId,
                    processedRequest.guestId,
                    processedRequest.responseJson,
                    nowMs,
                );
            }

            const affectedGuestIds = new Set<string>();
            for (const delta of ledgerDeltas) {
                this.insertLedgerEntryStatement.run(
                    delta.entryId,
                    delta.guestId,
                    table.tableId,
                    delta.roundId,
                    delta.handId,
                    delta.kind,
                    delta.deltaHalfChips,
                    nowMs,
                );
                const update = this.updateBalanceStatement.run(delta.deltaHalfChips, delta.guestId);
                if (update.changes !== 1) {
                    throw new Error(`Unknown guest in ledger delta ${delta.entryId}`);
                }
                affectedGuestIds.add(delta.guestId);
            }

            if (params.deleteTable === true) {
                this.deleteTableStatement.run(table.tableId);
            } else {
                this.upsertTableStatement.run(table.tableId, serializeTable(table), table.seq, nowMs);
            }

            const updatedBalances = new Map<string, number>();
            for (const guestId of affectedGuestIds) {
                const row = this.selectBalanceStatement.get(guestId) as BalanceRow;
                updatedBalances.set(guestId, row.balance_half_chips);
            }
            return { updatedBalances };
        });
    }

    /** Every saved table, oldest first, rebuilt with the given shuffle source. */
    public loadAllTables(randomInt: RandomIntFn): TableRecord[] {
        const rows = this.selectTablesStatement.all() as TableRow[];
        return rows.map((row) => deserializeTable(row.state_json, randomInt));
    }

    /** A retired table loses its snapshot but its number still identifies bets in the ledger. */
    public getHighestKnownTableNumber(): number {
        const row = this.selectHighestKnownTableNumberStatement.get() as HighestKnownTableNumberRow;
        return row.highestKnownTableNumber;
    }

    /** Deletes request records older than the cutoff and returns how many were removed. */
    public pruneOldProcessedRequests(olderThanMs: number): number {
        return this.pruneProcessedRequestsStatement.run(olderThanMs).changes;
    }
}
