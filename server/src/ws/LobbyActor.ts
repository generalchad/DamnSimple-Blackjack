import {
    FLOOR_TICK_MS,
    FloorEmote,
    FloorServerMessage,
    FloorSpot,
    FloorUpdate,
    FloorVisitor,
    StationActivity,
    isSameSpot,
} from "../../../DamnSimple-Blackjack/src/multiplayer/FloorProtocol";
import type { TimerScheduler } from "./TableActor";

/** How long a player waits between emotes, so that nobody can flood a room with them. */
export const EMOTE_INTERVAL_MS = 1_500;

/** One player's socket, as the lobby sees it. */
export interface FloorSocket {
    readonly guestId: string;
    send(message: FloorServerMessage): void;
    /** Sends text that was already turned into JSON, so that a room does that once for everyone in it. */
    sendText(text: string): void;
    /** True while earlier messages are still waiting for a slow connection. */
    isBacklogged(): boolean;
}

/** A player on the floor, in whichever room they are. */
export interface Visitor {
    readonly id: number;
    readonly look: number;
    readonly socket: FloorSocket;
    spot: FloorSpot;
    stationId: string | null;
    /** Null until they say which one. */
    character: string | null;
    /** Their seat at an online table, as the others were last told. */
    seatIndex: number | null;
    lastEmoteMs: number;
    /** Set when an update was skipped because the connection was slow. They then get the whole room again. */
    hasMissedUpdates: boolean;
}

export interface LobbyActorDependencies {
    readonly now: () => number;
    readonly scheduler: TimerScheduler;
    readonly readStations: () => readonly StationActivity[];
    /** Which seat a guest has at an online table, or null. */
    readonly readSeat: (guestId: string) => number | null;
}

function viewOf({ id, look, spot, stationId, character, seatIndex }: Visitor): FloorVisitor {
    return {
        id,
        look,
        ...spot,
        stationId,
        ...(character !== null && { character }),
        ...(seatIndex !== null && { seatIndex }),
    };
}

function isSameActivity(a: StationActivity | undefined, b: StationActivity): boolean {
    return a?.seatedCount === b.seatedCount && a.maxSeats === b.maxSeats && a.phase === b.phase;
}

/** Leaves out the lists that hold nothing. */
function compact(update: Required<FloorUpdate>): FloorUpdate | null {
    const filled = Object.entries(update).filter(([, list]) => list.length > 0);
    return filled.length === 0 ? null : (Object.fromEntries(filled) as FloorUpdate);
}

/**
 * One room of the shared casino floor. Everything that happens within a tick goes out as one message, the same
 * for all, so that the cost grows with the number of players and not with how fast they move.
 */
export class LobbyActor {
    private readonly visitors = new Map<number, Visitor>();
    private readonly changed = new Set<number>();
    private readonly moved = new Set<number>();
    private left: number[] = [];
    private emotes: [number, FloorEmote][] = [];
    private areStationsStale = false;
    private readonly sentStations = new Map<string, StationActivity>();
    private timer: unknown = null;

    public constructor(
        public readonly room: number,
        private readonly deps: LobbyActorDependencies,
    ) {
        this.rememberStations(deps.readStations());
    }

    public get size(): number {
        return this.visitors.size;
    }

    public enter(visitor: Visitor): void {
        this.visitors.set(visitor.id, visitor);
        visitor.seatIndex = this.deps.readSeat(visitor.socket.guestId);
        this.sendWholeRoom(visitor);
        this.changed.add(visitor.id);
        this.schedule();
    }

    public leave(visitor: Visitor): void {
        if (!this.visitors.delete(visitor.id)) {
            return;
        }
        this.changed.delete(visitor.id);
        this.moved.delete(visitor.id);
        this.emotes = this.emotes.filter(([id]) => id !== visitor.id);
        this.left.push(visitor.id);
        this.schedule();
    }

    public move(visitor: Visitor, spot: FloorSpot): void {
        if (!isSameSpot(visitor.spot, spot)) {
            const news = visitor.spot.level === spot.level ? this.moved : this.changed;
            visitor.spot = spot;
            news.add(visitor.id);
            this.schedule();
        }
    }

    public sit(visitor: Visitor, stationId: string | null): void {
        if (visitor.stationId !== stationId) {
            visitor.stationId = stationId;
            this.changed.add(visitor.id);
            this.schedule();
        }
    }

    public dress(visitor: Visitor, character: string): void {
        if (visitor.character !== character) {
            visitor.character = character;
            this.changed.add(visitor.id);
            this.schedule();
        }
    }

    public emote(visitor: Visitor, emote: FloorEmote): void {
        const nowMs = this.deps.now();
        if (nowMs - visitor.lastEmoteMs >= EMOTE_INTERVAL_MS) {
            visitor.lastEmoteMs = nowMs;
            this.emotes.push([visitor.id, emote]);
            this.schedule();
        }
    }

    /** Looks at the tables again on the next tick. */
    public noteTableChange(): void {
        this.areStationsStale = true;
        this.schedule();
    }

    public dispose(): void {
        if (this.timer !== null) {
            this.deps.scheduler.clear(this.timer);
            this.timer = null;
        }
        this.visitors.clear();
    }

    private schedule(): void {
        if (this.timer === null && this.visitors.size > 0) {
            this.timer = this.deps.scheduler.set(() => this.tick(), FLOOR_TICK_MS);
        }
    }

    private tick(): void {
        this.timer = null;
        const update = this.takeUpdate();
        const text = update === null ? null : JSON.stringify({ type: "floor_update", ...update });
        for (const visitor of this.visitors.values()) {
            if (visitor.socket.isBacklogged()) {
                visitor.hasMissedUpdates = true;
            } else if (visitor.hasMissedUpdates) {
                visitor.hasMissedUpdates = false;
                this.sendWholeRoom(visitor);
            } else if (text !== null) {
                visitor.socket.sendText(text);
            }
        }
        // Someone who fell behind must catch up even if nothing else happens.
        if ([...this.visitors.values()].some(({ hasMissedUpdates }) => hasMissedUpdates)) {
            this.schedule();
        }
    }

    private noteSeats(): void {
        for (const visitor of this.visitors.values()) {
            const seatIndex = this.deps.readSeat(visitor.socket.guestId);
            if (visitor.seatIndex !== seatIndex) {
                visitor.seatIndex = seatIndex;
                this.changed.add(visitor.id);
            }
        }
    }

    private takeUpdate(): FloorUpdate | null {
        if (this.areStationsStale) {
            this.noteSeats();
        }
        const inRoom = (ids: Iterable<number>): Visitor[] =>
            [...ids].map((id) => this.visitors.get(id)).filter((visitor) => visitor !== undefined);
        const update = compact({
            changed: inRoom(this.changed).map(viewOf),
            moved: inRoom(this.moved)
                .filter(({ id }) => !this.changed.has(id))
                .map(({ id, spot }) => [id, spot.x, spot.z, spot.heading] as const),
            left: this.left,
            emotes: this.emotes,
            stations: this.areStationsStale ? this.takeStationChanges() : [],
        });
        this.changed.clear();
        this.moved.clear();
        this.left = [];
        this.emotes = [];
        this.areStationsStale = false;
        return update;
    }

    private takeStationChanges(): StationActivity[] {
        const news = this.deps
            .readStations()
            .filter((activity) => !isSameActivity(this.sentStations.get(activity.stationId), activity));
        this.rememberStations(news);
        return news;
    }

    private rememberStations(stations: readonly StationActivity[]): void {
        for (const activity of stations) {
            this.sentStations.set(activity.stationId, activity);
        }
    }

    private sendWholeRoom({ id, socket }: Visitor): void {
        socket.send({
            type: "floor_state",
            guestId: socket.guestId,
            room: this.room,
            visitorId: id,
            visitors: [...this.visitors.values()].map(viewOf),
            stations: this.deps.readStations(),
            serverNowMs: this.deps.now(),
        });
    }
}
