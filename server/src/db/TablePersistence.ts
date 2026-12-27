import type BetterSqlite3 from "better-sqlite3";
import type { RandomInt } from "../../../DamnSimple-Blackjack/src/core/RandomInt";
import { OnlineTable, TABLE_GAMES } from "../../../DamnSimple-Blackjack/src/multiplayer/OnlineGames";
import {
    LedgerDelta,
    TableGames,
    deserializeGameTable,
    getTableGame,
} from "../../../DamnSimple-Blackjack/src/multiplayer/TableGame";
import { GameDatabase } from "./Database";

type PreparedStatement = BetterSqlite3.Statement<unknown[]>;

/** A request id recorded with the response sent for it, so a retry replays the same answer. */
export interface ProcessedRequestRecord {
    requestId: string;
    guestId: string;
    responseJson: string;
}

export interface CommitTableMutationParams {
    table: OnlineTable;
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
    balance_cents: number;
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
    private readonly games: TableGames;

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

    public constructor(database: GameDatabase, games: TableGames = TABLE_GAMES) {
        this.database = database;
        this.games = games;
        const connection = database.connection;
        this.selectProcessedRequestStatement = connection.prepare(
            "SELECT response_json FROM processed_requests WHERE guest_id = ? AND request_id = ?",
        );
        this.insertProcessedRequestStatement = connection.prepare(
            "INSERT INTO processed_requests (request_id, guest_id, response_json, created_at) VALUES (?, ?, ?, ?)",
        );
        this.insertLedgerEntryStatement = connection.prepare(
            "INSERT INTO ledger_entries (entry_id, guest_id, table_id, round_id, hand_id, kind, delta_cents, " +
                "created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        );
        this.updateBalanceStatement = connection.prepare(
            "UPDATE guests SET balance_cents = balance_cents + ? WHERE guest_id = ?",
        );
        this.selectBalanceStatement = connection.prepare("SELECT balance_cents FROM guests WHERE guest_id = ?");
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
                    delta.deltaCents,
                    nowMs,
                );
                const update = this.updateBalanceStatement.run(delta.deltaCents, delta.guestId);
                if (update.changes !== 1) {
                    throw new Error(`Unknown guest in ledger delta ${delta.entryId}`);
                }
                affectedGuestIds.add(delta.guestId);
            }

            if (params.deleteTable === true) {
                this.deleteTableStatement.run(table.tableId);
            } else {
                const json = getTableGame(this.games, table.game).serialize(table);
                this.upsertTableStatement.run(table.tableId, json, table.seq, nowMs);
            }

            const updatedBalances = new Map<string, number>();
            for (const guestId of affectedGuestIds) {
                const row = this.selectBalanceStatement.get(guestId) as BalanceRow;
                updatedBalances.set(guestId, row.balance_cents);
            }
            return { updatedBalances };
        });
    }

    /** Every saved table, oldest first, each rebuilt by its own game. */
    public loadAllTables(randomInt: RandomInt): OnlineTable[] {
        const rows = this.selectTablesStatement.all() as TableRow[];
        return rows.map((row) => deserializeGameTable(this.games, row.state_json, randomInt) as OnlineTable);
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
