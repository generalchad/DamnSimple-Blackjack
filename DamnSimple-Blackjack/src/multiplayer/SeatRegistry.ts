// src/multiplayer/SeatRegistry.ts
import type { StationRefusal, TablePlace } from "./FloorProtocol";
import { OnlineTable, TABLE_GAMES } from "./OnlineGames";
import {
    FIRST_GAME,
    NewTableSetup,
    SeatGuestResult,
    TableGame,
    TableGames,
    countSeatedSeats,
    findSeatByGuest,
    getTableGame,
    hasFreeSeat,
} from "./TableGame";

const TABLE_ID_PREFIX = "table-";
const BUSY_MESSAGE = "Every table is busy. Try again soon.";

export interface SeatRegistryConfig extends NewTableSetup {
    maxTables: number;
    games?: TableGames | undefined;
    /** Highest table number already used by saved tables or ledger entries; defaults to zero. */
    highestKnownTableNumber?: number | undefined;
}

/** A guest seated or reconnected at some table, with the table that now holds them. */
export type JoinOrReconnectResult =
    (Extract<SeatGuestResult, { ok: true }> & { tableId: string }) | Extract<SeatGuestResult, { ok: false }>;

/** Why a guest cannot sit down at a station, with a table that would take them if there is one. */
export interface StationRefusalResult {
    ok: false;
    reason: StationRefusal;
    message: string;
    offer: TablePlace | null;
}

/** A table at a place, or the empty place where one may open. */
type StationTarget = { ok: true; table: OnlineTable | null } | StationRefusalResult;

function isSamePlace(a: TablePlace | null, b: TablePlace): boolean {
    return a !== null && a.room === b.room && a.stationId === b.stationId;
}

/**
 * Site-wide table routing: one guest holds at most one seat anywhere, arrivals fill the fullest
 * table with room, and a new table opens only when none has space. It is a pure in-memory
 * coordinator; the service wraps persistence around each mutation.
 */
export class SeatRegistry {
    public readonly tables = new Map<string, OnlineTable>();
    public readonly guestToTable = new Map<string, string>();

    private readonly config: SeatRegistryConfig;
    private readonly games: TableGames;
    private highestTableNumber: number;

    public constructor(config: SeatRegistryConfig) {
        this.config = config;
        this.games = config.games ?? TABLE_GAMES;
        this.highestTableNumber = config.highestKnownTableNumber ?? 0;
        if (!Number.isSafeInteger(this.highestTableNumber) || this.highestTableNumber < 0) {
            throw new RangeError("Invalid highest known table number.");
        }
    }

    /**
     * Returns an existing guest to their seat first (a second tab replaces the first connection);
     * otherwise seats them at the fullest table with a vacancy, opening a table if allowed. This is for a page from
     * before the shared floor, which can only show the first game.
     */
    public joinOrReconnect(guestId: string, connectionId: string, nowMs: number): JoinOrReconnectResult {
        const target = this.findJoinTarget(guestId) ?? this.openTable(null, FIRST_GAME);
        if (target === null || target.game !== FIRST_GAME) {
            return { ok: false, code: "TABLE_BUSY", message: BUSY_MESSAGE };
        }
        return this.seatAt(target, guestId, connectionId, nowMs);
    }

    /** The open table that `joinOrReconnect` would pick, or null if it would have to open one. */
    public findJoinTarget(guestId: string): OnlineTable | null {
        return this.findGuestTable(guestId) ?? this.findFullestTableWithRoom(FIRST_GAME);
    }

    /** The table that stands at a place, if one is open there. */
    public getTableAt(place: TablePlace): OnlineTable | null {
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
     * @param game The game that is played there.
     */
    public findStationTarget(
        guestId: string,
        place: TablePlace,
        stationIds: readonly string[],
        game: string = FIRST_GAME,
    ): StationTarget {
        const held = this.findGuestTable(guestId);
        if (held !== null) {
            // A table with no place on today's floor can be shown anywhere with its game, so the guest gets it where
            // they are.
            const isElsewhere =
                held.game !== game ||
                (held.place !== null && !isSamePlace(held.place, place) && stationIds.includes(held.place.stationId));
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
        if (table === null ? this.canOpenTable() : table.game === game && hasFreeSeat(table)) {
            return { ok: true, table };
        }
        const offer = this.findOffer(game, place.room, stationIds);
        return offer === null
            ? { ok: false, reason: "busy", message: BUSY_MESSAGE, offer }
            : { ok: false, reason: "full", message: "This table is full.", offer };
    }

    /** Seats a guest at a place where `findStationTarget` found room, opening a table if none stands there. */
    public joinStation(
        guestId: string,
        connectionId: string,
        place: TablePlace,
        target: OnlineTable | null,
        nowMs: number,
        game: string = FIRST_GAME,
    ): JoinOrReconnectResult {
        const table = target ?? this.openTable(place, game);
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
        return table === null ? 0 : this.gameOf(table).getLiveStakeCents(table, guestId);
    }

    /** How many seats a table of a game has, or null if the service's settings say so. */
    public seatCountOf(game: string): number | null {
        return getTableGame(this.games, game).seatCount ?? null;
    }

    /** The game that is played at a table. */
    public gameOf(table: OnlineTable): TableGame {
        return getTableGame(this.games, table.game);
    }

    /** The table that currently seats the guest, if any. */
    public getTableForGuest(guestId: string): OnlineTable | null {
        return this.findGuestTable(guestId);
    }

    /** Rebuilds the routing index for a table loaded at startup, before any join is accepted. */
    public restoreTable(table: OnlineTable): void {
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

    private seatAt(table: OnlineTable, guestId: string, connectionId: string, nowMs: number): JoinOrReconnectResult {
        const result = this.gameOf(table).seatGuest(table, guestId, connectionId, nowMs);
        if (!result.ok) {
            return result;
        }
        this.guestToTable.set(guestId, table.tableId);
        return { ...result, tableId: table.tableId };
    }

    private findGuestTable(guestId: string): OnlineTable | null {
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
    private findOffer(game: string, room: number, stationIds: readonly string[]): TablePlace | null {
        const isOnFloor = ({ place }: OnlineTable): boolean => place !== null && stationIds.includes(place.stationId);
        const table =
            this.findFullestTableWithRoom(
                game,
                (candidate) => isOnFloor(candidate) && candidate.place?.room === room,
            ) ?? this.findFullestTableWithRoom(game, isOnFloor);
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

    private findFullestTableWithRoom(
        game: string,
        isWanted: (table: OnlineTable) => boolean = () => true,
    ): OnlineTable | null {
        let best: OnlineTable | null = null;
        for (const table of this.tables.values()) {
            if (table.game !== game || !isWanted(table)) {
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

    private openTable(place: TablePlace | null, game: string): OnlineTable | null {
        if (!this.canOpenTable()) {
            return null;
        }
        if (this.highestTableNumber === Number.MAX_SAFE_INTEGER) {
            throw new RangeError("No safe table numbers remain.");
        }
        this.highestTableNumber += 1;
        const tableId = `${TABLE_ID_PREFIX}${this.highestTableNumber}`;
        const table = getTableGame(this.games, game).createTable(tableId, place, this.config) as OnlineTable;
        this.tables.set(tableId, table);
        return table;
    }
}
