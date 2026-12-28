// src/multiplayer/SeatRegistry.ts
import { ServerShoe } from "./ServerShoe";
import { SeatGuestResult, countSeatedSeats, findSeatByGuest, hasFreeSeat, seatGuest } from "./TableEngine";
import { TableMutationError } from "./TableShared";
import { TableConfig, TableRecord, createEmptyTableRecord } from "./TableTypes";
import { liveStakeCents } from "./TableViewBuilder";

const TABLE_ID_PREFIX = "table-";

export interface SeatRegistryConfig {
    maxTables: number;
    tableConfig: Partial<TableConfig>;
    createShoe: () => ServerShoe;
    /** Highest table number already used by saved tables or ledger entries; defaults to zero. */
    highestKnownTableNumber?: number | undefined;
}

/** A guest seated or reconnected at some table, with the table that now holds them. */
export type JoinOrReconnectResult = (Extract<SeatGuestResult, { ok: true }> & { tableId: string }) | TableMutationError;

/**
 * Site-wide table routing: one guest holds at most one seat anywhere, arrivals fill the fullest
 * table with room, and a new table opens only when none has space. It is a pure in-memory
 * coordinator; the service wraps persistence around each mutation.
 */
export class SeatRegistry {
    public readonly tables = new Map<string, TableRecord>();
    public readonly guestToTable = new Map<string, string>();

    private readonly config: SeatRegistryConfig;
    private highestTableNumber: number;

    public constructor(config: SeatRegistryConfig) {
        this.config = config;
        this.highestTableNumber = config.highestKnownTableNumber ?? 0;
        if (!Number.isSafeInteger(this.highestTableNumber) || this.highestTableNumber < 0) {
            throw new RangeError("Invalid highest known table number.");
        }
    }

    /**
     * Returns an existing guest to their seat first (a second tab replaces the first connection);
     * otherwise seats them at the fullest table with a vacancy, opening a table if allowed.
     */
    public joinOrReconnect(guestId: string, connectionId: string, nowMs: number): JoinOrReconnectResult {
        const existing = this.findGuestTable(guestId);
        if (existing !== null) {
            return this.seatAt(existing, guestId, connectionId, nowMs);
        }

        const target = this.findFullestTableWithRoom() ?? this.openTable();
        if (target === null) {
            return { ok: false, code: "TABLE_BUSY", message: "Every table is busy. Try again soon." };
        }
        return this.seatAt(target, guestId, connectionId, nowMs);
    }

    /** True when the guest holds a seat with a committed, unsettled wager. */
    public hasActiveWager(guestId: string): boolean {
        return this.getLiveStakeCents(guestId) > 0;
    }

    public getLiveStakeCents(guestId: string): number {
        const table = this.findGuestTable(guestId);
        if (table === null) return 0;
        const seat = findSeatByGuest(table, guestId);
        return seat === null ? 0 : liveStakeCents(table, seat);
    }

    /** The table that currently seats the guest, if any. */
    public getTableForGuest(guestId: string): TableRecord | null {
        return this.findGuestTable(guestId);
    }

    /** Rebuilds the routing index for a table loaded at startup, before any join is accepted. */
    public restoreTable(table: TableRecord): void {
        this.tables.set(table.tableId, table);
        const suffix = Number(table.tableId.slice(TABLE_ID_PREFIX.length));
        if (table.tableId.startsWith(TABLE_ID_PREFIX) && Number.isSafeInteger(suffix)) {
            this.highestTableNumber = Math.max(this.highestTableNumber, suffix);
        }
        this.syncGuestIndexForTable(table.tableId);
    }

    /** Drops index entries for guests the table released and adds entries for seated guests. */
    public syncGuestIndexForTable(tableId: string): void {
        const table = this.tables.get(tableId);
        for (const [guestId, mappedTableId] of [...this.guestToTable]) {
            if (mappedTableId === tableId && (table === undefined || findSeatByGuest(table, guestId) === null)) {
                this.guestToTable.delete(guestId);
            }
        }
        if (table === undefined) {
            return;
        }
        for (const seat of table.seats) {
            if (seat.seatId !== null && seat.guestId !== null) {
                this.guestToTable.set(seat.guestId, tableId);
            }
        }
    }

    /**
     * Removes a table once its empty timer has fired and nobody holds a seat. Returns false, and
     * keeps the table, when a guest joined in the meantime.
     */
    public retireTableIfEmpty(tableId: string, nowMs: number): boolean {
        const table = this.tables.get(tableId);
        if (table === undefined) {
            return false;
        }
        const timerFired =
            table.emptyCloseTimerId !== null &&
            (table.emptyCloseDeadlineMs === null || table.emptyCloseDeadlineMs <= nowMs);
        const isIndexed = [...this.guestToTable.values()].includes(tableId);
        if (table.phase !== "Empty" || countSeatedSeats(table) > 0 || !timerFired || isIndexed) {
            return false;
        }
        this.tables.delete(tableId);
        return true;
    }

    private seatAt(table: TableRecord, guestId: string, connectionId: string, nowMs: number): JoinOrReconnectResult {
        const result = seatGuest(table, guestId, connectionId, nowMs);
        if (!result.ok) {
            return result;
        }
        this.guestToTable.set(guestId, table.tableId);
        return { ...result, tableId: table.tableId };
    }

    private findGuestTable(guestId: string): TableRecord | null {
        const tableId = this.guestToTable.get(guestId);
        if (tableId === undefined) {
            return null;
        }
        const table = this.tables.get(tableId);
        if (table !== undefined && findSeatByGuest(table, guestId) !== null) {
            return table;
        }
        this.guestToTable.delete(guestId);
        return null;
    }

    private findFullestTableWithRoom(): TableRecord | null {
        let best: TableRecord | null = null;
        for (const table of this.tables.values()) {
            if (hasFreeSeat(table) && (best === null || countSeatedSeats(table) > countSeatedSeats(best))) {
                best = table;
            }
        }
        return best;
    }

    private openTable(): TableRecord | null {
        if (this.tables.size >= this.config.maxTables) {
            return null;
        }
        if (this.highestTableNumber === Number.MAX_SAFE_INTEGER) {
            throw new RangeError("No safe table numbers remain.");
        }
        this.highestTableNumber += 1;
        const tableId = `${TABLE_ID_PREFIX}${this.highestTableNumber}`;
        const table = createEmptyTableRecord(tableId, this.config.createShoe(), this.config.tableConfig);
        this.tables.set(tableId, table);
        return table;
    }
}
