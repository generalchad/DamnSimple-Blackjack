// src/multiplayer/SeatRegistry.ts
import type { StationRefusal, TablePlace } from "./FloorProtocol";
import { ServerShoe } from "./ServerShoe";
import { SeatGuestResult, countSeatedSeats, findSeatByGuest, hasFreeSeat, seatGuest } from "./TableEngine";
import { TableMutationError } from "./TableShared";
import { TableConfig, TableRecord, createEmptyTableRecord } from "./TableTypes";
import { liveStakeCents } from "./TableViewBuilder";

const TABLE_ID_PREFIX = "table-";
const BUSY_MESSAGE = "Every table is busy. Try again soon.";

export interface SeatRegistryConfig {
    maxTables: number;
    tableConfig: Partial<TableConfig>;
    createShoe: () => ServerShoe;
    /** Highest table number already used by saved tables or ledger entries; defaults to zero. */
    highestKnownTableNumber?: number | undefined;
}

/** A guest seated or reconnected at some table, with the table that now holds them. */
export type JoinOrReconnectResult = (Extract<SeatGuestResult, { ok: true }> & { tableId: string }) | TableMutationError;

/** Why a guest cannot sit down at a station, with a table that would take them if there is one. */
export interface StationRefusalResult {
    ok: false;
    reason: StationRefusal;
    message: string;
    offer: TablePlace | null;
}

/** A table at a place, or the empty place where one may open. */
type StationTarget = { ok: true; table: TableRecord | null } | StationRefusalResult;

function isSamePlace(a: TablePlace | null, b: TablePlace): boolean {
    return a !== null && a.room === b.room && a.stationId === b.stationId;
}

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
        const target = this.findJoinTarget(guestId) ?? this.openTable(null);
        if (target === null) {
            return { ok: false, code: "TABLE_BUSY", message: BUSY_MESSAGE };
        }
        return this.seatAt(target, guestId, connectionId, nowMs);
    }

    /** The open table that `joinOrReconnect` would pick, or null if it would have to open one. */
    public findJoinTarget(guestId: string): TableRecord | null {
        return this.findGuestTable(guestId) ?? this.findFullestTableWithRoom();
    }

    /** The table that stands at a place, if one is open there. */
    public getTableAt(place: TablePlace): TableRecord | null {
        for (const table of this.tables.values()) {
            if (isSamePlace(table.place, place)) {
                return table;
            }
        }
        return null;
    }

    /**
     * Works out which table a guest who sits down at a place gets. It changes nothing, so the caller can save the
     * table first.
     * @param stationIds Every station with the same game, which another table may be offered at.
     */
    public findStationTarget(guestId: string, place: TablePlace, stationIds: readonly string[]): StationTarget {
        const held = this.findGuestTable(guestId);
        if (held !== null) {
            // A table with no place on today's floor can be shown anywhere, so the guest gets it where they are.
            const isElsewhere =
                held.place !== null && !isSamePlace(held.place, place) && stationIds.includes(held.place.stationId);
            return isElsewhere
                ? {
                      ok: false,
                      reason: "seated_elsewhere",
                      message: "Your seat is at another table.",
                      offer: held.place,
                  }
                : { ok: true, table: held };
        }
        const table = this.getTableAt(place);
        if (table === null ? this.canOpenTable() : hasFreeSeat(table)) {
            return { ok: true, table };
        }
        const offer = this.findOffer(place.room, stationIds);
        return offer === null
            ? { ok: false, reason: "busy", message: BUSY_MESSAGE, offer }
            : { ok: false, reason: "full", message: "This table is full.", offer };
    }

    /** Seats a guest at a place where `findStationTarget` found room, opening a table if none stands there. */
    public joinStation(
        guestId: string,
        connectionId: string,
        place: TablePlace,
        target: TableRecord | null,
        nowMs: number,
    ): JoinOrReconnectResult {
        const table = target ?? this.openTable(place);
        return table === null
            ? { ok: false, code: "TABLE_BUSY", message: BUSY_MESSAGE }
            : this.seatAt(table, guestId, connectionId, nowMs);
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

    /** Somewhere else to sit: in the same room if possible, then with the most company, then at a new table. */
    private findOffer(room: number, stationIds: readonly string[]): TablePlace | null {
        const isOnFloor = ({ place }: TableRecord): boolean => place !== null && stationIds.includes(place.stationId);
        const table =
            this.findFullestTableWithRoom((candidate) => isOnFloor(candidate) && candidate.place?.room === room) ??
            this.findFullestTableWithRoom(isOnFloor);
        if (table !== null) {
            return table.place;
        }
        if (!this.canOpenTable() || stationIds.length === 0) {
            return null;
        }
        // One room more than there are tables always has a place to spare.
        const rooms = [room, ...Array.from({ length: this.tables.size + 1 }, (_, index) => index + 1)];
        for (const candidate of rooms) {
            const stationId = stationIds.find((id) => this.getTableAt({ room: candidate, stationId: id }) === null);
            if (stationId !== undefined) {
                return { room: candidate, stationId };
            }
        }
        return null;
    }

    private findFullestTableWithRoom(isWanted: (table: TableRecord) => boolean = () => true): TableRecord | null {
        let best: TableRecord | null = null;
        for (const table of this.tables.values()) {
            if (!isWanted(table)) {
                continue;
            }
            if (hasFreeSeat(table) && (best === null || countSeatedSeats(table) > countSeatedSeats(best))) {
                best = table;
            }
        }
        return best;
    }

    private canOpenTable(): boolean {
        return this.tables.size < this.config.maxTables;
    }

    private openTable(place: TablePlace | null): TableRecord | null {
        if (!this.canOpenTable()) {
            return null;
        }
        if (this.highestTableNumber === Number.MAX_SAFE_INTEGER) {
            throw new RangeError("No safe table numbers remain.");
        }
        this.highestTableNumber += 1;
        const tableId = `${TABLE_ID_PREFIX}${this.highestTableNumber}`;
        const table = createEmptyTableRecord(tableId, this.config.createShoe(), this.config.tableConfig, place);
        this.tables.set(tableId, table);
        return table;
    }
}
