import { createHash } from "node:crypto";
import { FloorLayout, FloorStation } from "../../../DamnSimple-Blackjack/src/casino/floor/FloorLayout";
import { outlineContains } from "../../../DamnSimple-Blackjack/src/casino/floor/FloorOutline";
import { hasOnlineTables } from "../../../DamnSimple-Blackjack/src/casino/floor/StationKinds";
import {
    FloorClientMessage,
    StationActivity,
    floorPointOf,
    toFloorSpot,
} from "../../../DamnSimple-Blackjack/src/multiplayer/FloorProtocol";
import type { SeatRegistry } from "../../../DamnSimple-Blackjack/src/multiplayer/SeatRegistry";
import { countSeatedSeats, findSeatByGuest } from "../../../DamnSimple-Blackjack/src/multiplayer/TableGame";
import { FloorSocket, LobbyActor, Visitor } from "./LobbyActor";
import type { TimerScheduler } from "./TableActor";

/** New arrivals fill a room up to here. */
export const ROOM_ARRIVALS = 24;
/** Players on their way back to a room still fit in up to here, so that a dropped connection does not part friends. */
export const ROOM_CAPACITY = 32;
/** How many browser tabs of one guest can be on the floor at once. */
const MAX_VISITS_PER_GUEST = 4;

/** The game that can be played online at a station, or null if there is none. */
function gameAt({ kind }: FloorStation): string | null {
    return hasOnlineTables(kind) ? kind : null;
}

/** What a visitor does on the floor itself. Sitting down at a table is the gateway's work. */
export type FloorDeed = Extract<
    FloorClientMessage,
    { type: "floor_move" | "floor_sit" | "floor_emote" | "floor_character" }
>;

export interface FloorLobbyDependencies {
    readonly layout: Pick<FloorLayout, "spawn" | "stations" | "rooms">;
    readonly registry: SeatRegistry;
    readonly maxSeats: number;
    /** The most players on the floor at once. Zero turns the lobby off. */
    readonly maxVisitors: number;
    readonly now: () => number;
    readonly scheduler: TimerScheduler;
}

/** A number for a guest's colour and emblem, too short to tell which guest it came from. */
export function lookOf(guestId: string): number {
    return createHash("sha256").update(guestId).digest().readUInt16BE(0);
}

/** The shared casino floor: every room of it, and who is in which. */
export class FloorLobby {
    private readonly rooms = new Map<number, LobbyActor>();
    private readonly roomOf = new Map<Visitor, LobbyActor>();
    private nextVisitorId = 1;

    public constructor(private readonly deps: FloorLobbyDependencies) {}

    public get isOpen(): boolean {
        return this.deps.maxVisitors > 0;
    }

    public get visitorCount(): number {
        return this.roomOf.size;
    }

    public get roomCount(): number {
        return this.rooms.size;
    }

    /**
     * Lets a player in, or returns null when the floor is full. A player with a seat always gets in, and into the
     * room of their table.
     */
    public enter(socket: FloorSocket, preferredRoom: number | null): Visitor | null {
        const seatRoom = this.deps.registry.getTableForGuest(socket.guestId)?.place?.room ?? null;
        const visits = [...this.roomOf.keys()].filter((visitor) => visitor.socket.guestId === socket.guestId).length;
        const isFull = this.roomOf.size >= this.deps.maxVisitors || visits >= MAX_VISITS_PER_GUEST;
        if (!this.isOpen || (isFull && seatRoom === null)) {
            return null;
        }
        const { position, heading } = this.deps.layout.spawn;
        const visitor: Visitor = {
            id: this.nextVisitorId,
            look: lookOf(socket.guestId),
            socket,
            spot: toFloorSpot(position, heading, 0),
            stationId: null,
            character: null,
            seatIndex: null,
            lastEmoteMs: -Infinity,
            hasMissedUpdates: false,
        };
        this.nextVisitorId += 1;
        this.place(visitor, seatRoom ?? this.chooseRoom(preferredRoom));
        return visitor;
    }

    public leave(visitor: Visitor): void {
        const room = this.roomOf.get(visitor);
        if (room === undefined) {
            return;
        }
        this.roomOf.delete(visitor);
        room.leave(visitor);
        if (room.size === 0) {
            room.dispose();
            this.rooms.delete(room.room);
        }
    }

    public getRoomNumber(visitor: Visitor): number | null {
        return this.roomOf.get(visitor)?.room ?? null;
    }

    /** Takes a player to the room of the table they sat down at. */
    public moveToRoom(visitor: Visitor, room: number): void {
        if (this.getRoomNumber(visitor) !== room) {
            this.leave(visitor);
            this.place(visitor, room);
        }
    }

    public act(visitor: Visitor, message: FloorDeed): void {
        const room = this.roomOf.get(visitor);
        if (room === undefined) {
            return;
        }
        switch (message.type) {
            case "floor_move": {
                const { x, z, heading, level } = message;
                const point = floorPointOf(message);
                if (this.deps.layout.rooms.some(({ outline }) => outlineContains(outline, point))) {
                    room.move(visitor, { x, z, heading, level });
                }
                return;
            }
            case "floor_sit":
                if (message.stationId === null || this.findStation(message.stationId) !== null) {
                    room.sit(visitor, message.stationId);
                }
                return;
            case "floor_emote":
                room.emote(visitor, message.emote);
                return;
            case "floor_character":
                room.dress(visitor, message.character);
        }
    }

    /** The online game that is played at a station, with every station it is played at. Null if it has none. */
    public findOnlineGame(stationId: string): { game: string; stationIds: string[] } | null {
        const station = this.findStation(stationId);
        const game = station === null ? null : gameAt(station);
        if (game === null) {
            return null;
        }
        const alike = this.deps.layout.stations.filter((other) => gameAt(other) === game);
        return { game, stationIds: alike.map(({ id }) => id) };
    }

    /** Tells a room that something changed at one of its tables. */
    public noteTableChange(room: number): void {
        this.rooms.get(room)?.noteTableChange();
    }

    public dispose(): void {
        for (const room of this.rooms.values()) {
            room.dispose();
        }
        this.rooms.clear();
        this.roomOf.clear();
    }

    private findStation(stationId: string): FloorStation | null {
        return this.deps.layout.stations.find(({ id }) => id === stationId) ?? null;
    }

    private place(visitor: Visitor, number: number): void {
        const { now, scheduler } = this.deps;
        const room =
            this.rooms.get(number) ??
            new LobbyActor(number, {
                now,
                scheduler,
                readStations: () => this.readStations(number),
                readSeat: (guestId) => this.readSeat(guestId),
            });
        this.rooms.set(number, room);
        this.roomOf.set(visitor, room);
        room.enter(visitor);
    }

    /** The room the player was in if they still fit, or else the one with the most company. */
    private chooseRoom(preferred: number | null): number {
        const previous = preferred === null ? undefined : this.rooms.get(preferred);
        if (previous !== undefined && previous.size < ROOM_CAPACITY) {
            return previous.room;
        }
        const company = this.countCompany();
        const [best] = [...company]
            .filter(([number]) => (this.rooms.get(number)?.size ?? 0) < ROOM_ARRIVALS)
            .sort(([a, sizeOfA], [b, sizeOfB]) => sizeOfB - sizeOfA || a - b);
        if (best !== undefined) {
            return best[0];
        }
        let number = 1;
        while (company.has(number)) {
            number += 1;
        }
        return number;
    }

    /**
     * How many players each room has. After a restart a room can have seats held for players who are not back yet,
     * so those count too.
     */
    private countCompany(): Map<number, number> {
        const company = new Map([...this.rooms.values()].map(({ room, size }) => [room, size]));
        for (const table of this.deps.registry.tables.values()) {
            if (table.place !== null) {
                const { room } = table.place;
                company.set(room, Math.max(company.get(room) ?? 0, countSeatedSeats(table)));
            }
        }
        return company;
    }

    private readSeat(guestId: string): number | null {
        const table = this.deps.registry.getTableForGuest(guestId);
        return table === null ? null : (findSeatByGuest(table, guestId)?.seatIndex ?? null);
    }

    private readStations(room: number): StationActivity[] {
        const { layout, registry, maxSeats } = this.deps;
        return layout.stations
            .filter((station) => gameAt(station) !== null)
            .map(({ id: stationId, kind }) => {
                const table = registry.getTableAt({ room, stationId });
                return table === null
                    ? { stationId, seatedCount: 0, maxSeats: registry.seatCountOf(kind) ?? maxSeats, phase: "Empty" }
                    : {
                          stationId,
                          seatedCount: countSeatedSeats(table),
                          maxSeats: table.seats.length,
                          phase: table.phase,
                      };
            });
    }
}
