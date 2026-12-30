import {
    FloorClientMessage,
    FloorServerMessage,
    FloorSpot,
    FloorUpdate,
    FloorVisitor,
    isSameSpot,
    StationActivity,
    StationRefusal,
    TablePlace,
    toFloorSpot,
} from "../multiplayer/FloorProtocol";
import { ClientMessage, CLOSE_SESSION_REPLACED, PROTOCOL_VERSION, ServerMessage } from "../multiplayer/Protocol";
import { Logger } from "../utils/Logger";
import { buildWebSocketUrl } from "./ClientConfig";
import {
    DEFAULT_TIMERS,
    defaultWebSocketFactory,
    pageOrigin,
    TimerFunctions,
    WEBSOCKET_CLOSED,
    WEBSOCKET_CONNECTING,
    WEBSOCKET_OPEN,
    WebSocketLike,
    WebSocketMessageEventLike,
} from "./OnlineClient";
import { bootstrapOnlineSession, OnlineSession } from "./OnlineHttpClient";

const RETRY_MS: readonly number[] = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000, 60_000];
const FULL_RETRY_MS = 60_000;
/**
 * Without a floor after this many sockets, the browser is likely to drop the session cookie. Every further try
 * would leave another guest behind on the server.
 */
const MAX_FAILED_SOCKETS = 3;
/** A little slower than the lobby's own pace, so that walking never comes near the server's message limit. */
const REPORT_INTERVAL_MS = 250;

/** The table a player asks to sit at. `room` is only known for a table that the server offered. */
export interface WantedPlace {
    readonly stationId: string;
    readonly room: number | null;
}

/** Why a player did not get the seat they asked for, and one they can have instead. */
export interface SeatRefusal {
    readonly reason: StationRefusal;
    readonly offer: TablePlace | null;
}

/** What the casino floor tells the other players on it, and hears about them. */
export interface SharedFloor {
    /** Cheap enough for every frame: it sends only what is new, a few times a second. */
    reportPlace(point: { x: number; z: number }, heading: number, level: number): void;
    /** Says at which station the player sits, alone or not. Null once they are on their feet. */
    reportSeat(stationId: string | null): void;
    /** Says which character the player is. */
    reportCharacter(character: string): void;
    /** Everybody else in the player's room, by an id that lasts for one visit. */
    readonly visitors: ReadonlyMap<number, FloorVisitor>;
    /** What goes on at an online table, or null while that is not known. */
    getActivity(stationId: string): StationActivity | null;
    onActivityChange(listener: () => void): () => void;
}

export interface FloorConnectionOptions {
    readonly serviceUrl: string;
    readonly fetchFn?: typeof fetch;
    readonly webSocketFactory?: (url: string) => WebSocketLike;
    readonly timers?: TimerFunctions;
}

/**
 * The player's place on the shared casino floor. It keeps itself connected and never shows a problem, because the
 * floor works just as well alone. While a player sits at an online table, that table's messages share the socket.
 */
export class FloorConnection implements SharedFloor {
    private readonly timers: TimerFunctions;
    private socket: WebSocketLike | null = null;
    /** Whom the socket belongs to. The page's cookie can change to another guest while it is open. */
    private guestId: string | null = null;
    /** True once the server has let the player onto the floor. */
    private isOnFloor = false;
    /** True from being turned away until the floor has a place again. */
    private isFull = false;
    private room: number | null = null;
    private table: TableChannel | null = null;

    private failedTries = 0;
    private failedSockets = 0;
    private retryTimer: unknown = null;
    /** Goes up with every attempt, so that a slow answer to an old one is ignored. */
    private attempt = 0;

    private spot: FloorSpot | null = null;
    private sentSpot: FloorSpot | null = null;
    private lastReportMs = -Infinity;
    private stationId: string | null = null;
    private character: string | null = null;

    /** The player's own id among the visitors. */
    private ownId: number | null = null;
    private readonly others = new Map<number, FloorVisitor>();
    private readonly activity = new Map<string, StationActivity>();
    private readonly activityListeners = new Set<() => void>();

    public constructor(private readonly options: FloorConnectionOptions) {
        this.timers = options.timers ?? DEFAULT_TIMERS;
    }

    /** Joins the shared floor, now and again after every lost connection. Never rejects. */
    public async start(): Promise<void> {
        this.cancelRetry();
        this.attempt += 1;
        const { attempt } = this;
        const session = await bootstrapOnlineSession(this.options.serviceUrl, this.options.fetchFn);
        if (attempt !== this.attempt) {
            return;
        }
        if (!session.ok) {
            this.retryLater();
        } else if (session.hasFloor) {
            this.openSocket(session.guestId);
        }
    }

    /**
     * Opens a socket to one table, which `OnlineClient` can use like any other. Returns null when the player is not
     * on the shared floor and cannot get there, so that the table needs a real socket of its own.
     */
    public openTable(
        place: WantedPlace,
        session: OnlineSession,
        onRefused: (refusal: SeatRefusal) => void,
    ): WebSocketLike | null {
        if (!session.hasFloor || this.isFull) {
            return null;
        }
        this.table?.close();
        if (this.socket === null || this.guestId !== session.guestId) {
            this.closeSocket();
            this.openSocket(session.guestId);
        }
        const table = new TableChannel(place, onRefused, {
            send: (text) => this.sendText(text),
            release: () => {
                if (this.table === table) {
                    this.table = null;
                }
            },
        });
        this.table = table;
        if (this.isOnFloor) {
            // Later, as a real socket does: its owner has yet to listen to it.
            queueMicrotask(() => table.open());
        }
        return table;
    }

    public get visitors(): ReadonlyMap<number, FloorVisitor> {
        return this.others;
    }

    public reportPlace(point: { x: number; z: number }, heading: number, level: number): void {
        this.spot = toFloorSpot(point, heading, level);
        const nowMs = this.timers.now();
        if (this.isOnFloor && nowMs - this.lastReportMs >= REPORT_INTERVAL_MS) {
            this.sendSpot();
        }
    }

    public reportSeat(stationId: string | null): void {
        if (this.stationId !== stationId) {
            this.stationId = stationId;
            this.send({ type: "floor_sit", stationId });
        }
    }

    public reportCharacter(character: string): void {
        this.character = character;
        this.send({ type: "floor_character", character });
    }

    public getActivity(stationId: string): StationActivity | null {
        return this.activity.get(stationId) ?? null;
    }

    public onActivityChange(listener: () => void): () => void {
        this.activityListeners.add(listener);
        return () => {
            this.activityListeners.delete(listener);
        };
    }

    private sendSpot(): void {
        const { spot, sentSpot } = this;
        if (spot !== null && (sentSpot === null || !isSameSpot(spot, sentSpot))) {
            this.lastReportMs = this.timers.now();
            this.sentSpot = spot;
            this.send({ type: "floor_move", ...spot });
        }
    }

    private send(message: FloorClientMessage): void {
        if (this.isOnFloor) {
            this.sendText(JSON.stringify(message));
        }
    }

    private sendText(text: string): void {
        try {
            this.socket?.send(text);
        } catch (error) {
            Logger.warn("[FloorConnection] A message could not be sent:", error);
        }
    }

    private openSocket(guestId: string): void {
        this.cancelRetry();
        this.attempt += 1;
        const { serviceUrl, webSocketFactory = defaultWebSocketFactory } = this.options;
        const socket = webSocketFactory(buildWebSocketUrl(serviceUrl, pageOrigin()));
        this.socket = socket;
        this.guestId = guestId;
        socket.onopen = () => {
            const hello: ClientMessage = {
                type: "hello",
                protocolVersion: PROTOCOL_VERSION,
                floor: { room: this.room },
            };
            this.sendText(JSON.stringify(hello));
        };
        socket.onmessage = ({ data }) => this.receive(data);
        socket.onerror = () => this.handleLoss();
        socket.onclose = ({ code }) => this.handleLoss(code);
    }

    private closeSocket(): void {
        const { socket } = this;
        this.socket = null;
        this.isOnFloor = false;
        this.sentSpot = null;
        if (socket !== null) {
            socket.onopen = null;
            socket.onmessage = null;
            socket.onerror = null;
            socket.onclose = null;
            try {
                socket.close();
            } catch {
                // It may never have opened.
            }
        }
        this.others.clear();
        if (this.activity.size > 0) {
            this.activity.clear();
            this.notifyActivity();
        }
    }

    private handleLoss(code?: number): void {
        this.failedSockets = this.isOnFloor || this.isFull ? 0 : this.failedSockets + 1;
        this.closeSocket();
        const { table } = this;
        this.table = null;
        // Another tab took over this guest's session, and coming back would take it away again.
        const isOver = code === CLOSE_SESSION_REPLACED || this.failedSockets >= MAX_FAILED_SOCKETS;
        if (!isOver) {
            this.retryLater();
        }
        table?.drop();
    }

    private retryLater(): void {
        const delayMs = this.isFull ? FULL_RETRY_MS : RETRY_MS[Math.min(this.failedTries, RETRY_MS.length - 1)];
        this.failedTries += 1;
        this.cancelRetry();
        this.retryTimer = this.timers.setTimeout(() => void this.start(), delayMs);
    }

    private cancelRetry(): void {
        if (this.retryTimer !== null) {
            this.timers.clearTimeout(this.retryTimer);
            this.retryTimer = null;
        }
    }

    private receive(data: unknown): void {
        const message = readServerMessage(data);
        if (message === null) {
            return;
        }
        switch (message.type) {
            case "floor_state":
                this.arrive(message);
                break;
            case "floor_update":
                this.followVisitors(message);
                if (message.stations !== undefined) {
                    this.learnActivity(message.stations);
                }
                break;
            case "floor_full":
                this.isFull = true;
                break;
            case "station_refused":
                this.table?.refuse(message);
                break;
            case "station_closed":
                this.table?.drop();
                break;
            case "version_mismatch": {
                // Only a reload helps, so a table that waits hears why, and the floor stays quiet.
                const { table } = this;
                this.table = null;
                this.closeSocket();
                table?.receive(message.type, data);
                break;
            }
            default:
                this.table?.receive(message.type, data);
        }
    }

    /** The server sends the whole room on arrival, and again whenever it takes the player to another one. */
    private arrive({
        guestId,
        room,
        visitorId,
        visitors,
        stations,
    }: Extract<FloorServerMessage, { type: "floor_state" }>): void {
        this.guestId = guestId;
        this.ownId = visitorId;
        this.others.clear();
        this.followVisitors({ changed: visitors });
        this.room = room;
        const isNew = !this.isOnFloor;
        this.isOnFloor = true;
        this.isFull = false;
        this.failedTries = 0;
        this.failedSockets = 0;
        this.activity.clear();
        this.learnActivity(stations);
        if (isNew) {
            this.sendSpot();
            if (this.character !== null) {
                this.send({ type: "floor_character", character: this.character });
            }
            if (this.stationId !== null) {
                this.send({ type: "floor_sit", stationId: this.stationId });
            }
            this.table?.open();
        }
    }

    private followVisitors({ changed = [], moved = [], left = [] }: FloorUpdate): void {
        for (const visitor of changed) {
            if (visitor.id !== this.ownId) {
                this.others.set(visitor.id, visitor);
            }
        }
        for (const [id, x, z, heading] of moved) {
            const visitor = this.others.get(id);
            if (visitor !== undefined) {
                this.others.set(id, { ...visitor, x, z, heading });
            }
        }
        left.forEach((id) => this.others.delete(id));
    }

    private learnActivity(stations: readonly StationActivity[]): void {
        for (const station of stations) {
            this.activity.set(station.stationId, station);
        }
        this.notifyActivity();
    }

    private notifyActivity(): void {
        for (const listener of this.activityListeners) {
            listener();
        }
    }
}

interface TableChannelLink {
    send(text: string): void;
    /** Called once, when the channel closes from either end. */
    release(): void;
}

/** One table's share of the floor's socket. To `OnlineClient` it looks and behaves like a socket of its own. */
class TableChannel implements WebSocketLike {
    public readyState = WEBSOCKET_CONNECTING;
    public onopen: (() => void) | null = null;
    public onmessage: ((event: WebSocketMessageEventLike) => void) | null = null;
    public onerror: ((event?: unknown) => void) | null = null;
    public onclose: ((event: { code?: number; reason?: string }) => void) | null = null;
    private hasAsked = false;
    /** Until the table says welcome, its messages could be the last ones from the table before. */
    private isWelcome = false;

    constructor(
        private readonly place: WantedPlace,
        private readonly onRefused: (refusal: SeatRefusal) => void,
        private readonly link: TableChannelLink,
    ) {}

    public open(): void {
        if (this.readyState === WEBSOCKET_CONNECTING) {
            this.readyState = WEBSOCKET_OPEN;
            this.onopen?.();
        }
    }

    public send(data: string): void {
        if (this.readyState !== WEBSOCKET_OPEN) {
            throw new Error("The table is not connected.");
        }
        const { type } = JSON.parse(data) as ClientMessage;
        if (type === "hello") {
            this.hasAsked = true;
            const { stationId, room } = this.place;
            const join: ClientMessage = { type: "join_station", stationId, room };
            this.link.send(JSON.stringify(join));
        } else {
            this.link.send(data);
        }
    }

    public receive(type: ServerMessage["type"], data: unknown): void {
        if (type === "welcome") {
            this.isWelcome = true;
        } else if (type === "action_error" && !this.isWelcome) {
            // The server did not take the request for a seat, so its owner has to ask again.
            this.drop();
            return;
        }
        if (this.isWelcome || isAnswerToHello(type)) {
            this.onmessage?.({ data });
        }
    }

    public refuse(refusal: Extract<FloorServerMessage, { type: "station_refused" }>): void {
        if (refusal.stationId !== this.place.stationId || this.isWelcome) {
            return;
        }
        const { reason, offer, message, serverNowMs } = refusal;
        const busy: ServerMessage = { type: "table_busy", message, serverNowMs };
        this.onmessage?.({ data: JSON.stringify(busy) });
        this.onRefused({ reason, offer });
    }

    /** The owner is done with the table. As with a real socket, the server keeps the seat for a while. */
    public close(): void {
        if (this.readyState === WEBSOCKET_CLOSED) {
            return;
        }
        this.readyState = WEBSOCKET_CLOSED;
        this.link.release();
        if (this.hasAsked) {
            const leave: ClientMessage = { type: "leave_station" };
            this.link.send(JSON.stringify(leave));
        }
    }

    /** The table or the whole connection is gone. */
    public drop(): void {
        if (this.readyState !== WEBSOCKET_CLOSED) {
            this.readyState = WEBSOCKET_CLOSED;
            this.link.release();
            this.onclose?.({});
        }
    }
}

function isAnswerToHello(type: ServerMessage["type"]): boolean {
    return type === "table_busy" || type === "session_replaced" || type === "version_mismatch";
}

function readServerMessage(data: unknown): ServerMessage | null {
    if (typeof data !== "string") {
        return null;
    }
    try {
        return JSON.parse(data) as ServerMessage | null;
    } catch {
        return null;
    }
}
