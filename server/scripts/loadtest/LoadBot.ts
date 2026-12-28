import { randomInt, randomUUID } from "node:crypto";
import { RawData, WebSocket } from "ws";
import { CASINO_FLOOR } from "../../../DamnSimple-Blackjack/src/casino/floor/CasinoFloor";
import type { FloorServerMessage, TablePlace } from "../../../DamnSimple-Blackjack/src/multiplayer/FloorProtocol";
import {
    ClientMessage,
    PROTOCOL_VERSION,
    PrivateSeatState,
    SeatActionErrorCode,
    ServerMessage,
    TableViews,
} from "../../../DamnSimple-Blackjack/src/multiplayer/Protocol";
import { SESSION_COOKIE_NAME, parseSessionCookie } from "../../src/http/SessionCookie";

const MIN_RECONNECT_DELAY_MS = 100;
const MAX_RECONNECT_DELAY_MS = 1_500;
/** A bot that keeps being refused is stuck, so it fails instead of flooding the server. */
const MAX_ACTION_ERRORS_PER_BOT = 10;
/** Other bots can take an offered seat first, so a bot asks again a few times. */
const MAX_SEAT_OFFERS = 30;

export type ActionMessage = Extract<ClientMessage, { requestId: string }>;
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type ActionBody = DistributiveOmit<ActionMessage, "requestId" | "roundId" | "seatId">;

export interface Endpoint {
    /** Base URL without a trailing slash. */
    readonly httpUrl: string;
    readonly origin: string;
}

export interface BotSession {
    readonly guestId: string;
    readonly cookieHeader: string;
    /** Whether the server has a shared floor, which players walk before they sit down. */
    readonly hasFloor?: boolean;
}

/** What one player was told a round won or lost, for comparison with the server's ledger. */
export interface ObservedSettlement {
    readonly guestId: string;
    readonly tableId: string;
    readonly roundId: string;
    readonly netCents: number;
}

/** Everything the bots record, shared by all bots of one phase. */
export class BotStats {
    public readonly ackLatenciesMs: number[] = [];
    public readonly actionCounts = new Map<ActionMessage["type"], number>();
    public readonly actionErrors = new Map<SeatActionErrorCode, number>();
    public readonly tableIds = new Set<string>();
    public readonly settlements: ObservedSettlement[] = [];
    public readonly balanceMismatches: string[] = [];
    public disconnects = 0;
    public reconnects = 0;
    /** Rounds that settled while the bot was offline, so it never saw the result. */
    public missedSettlements = 0;
    public wentBroke = 0;
}

/** The games that bots can play. */
export type LoadTestGame = "blackjack" | "craps";

export interface LoadBotOptions {
    readonly name: string;
    readonly game: LoadTestGame;
    readonly endpoint: Endpoint;
    readonly session: BotSession;
    readonly stats: BotStats;
    readonly rounds: number;
    readonly disconnectRate: number;
    /** Divides reconnect delays, to match a server clock that runs fast. */
    readonly speed: number;
}

interface Waiter {
    readonly resolve: () => void;
    readonly reject: (error: Error) => void;
}

function increment<K>(counts: Map<K, number>, key: K): void {
    counts.set(key, (counts.get(key) ?? 0) + 1);
}

function rawToString(data: RawData): string {
    return Array.isArray(data)
        ? Buffer.concat(data).toString("utf8")
        : Buffer.from(data as ArrayBuffer).toString("utf8");
}

/** Creates a guest through the public API, as a browser's first visit does. */
export async function createBotSession(endpoint: Endpoint): Promise<BotSession> {
    const response = await fetch(`${endpoint.httpUrl}/api/session`, {
        method: "POST",
        headers: { Origin: endpoint.origin },
    });
    if (!response.ok) {
        throw new Error(`Guest creation failed with HTTP ${response.status}.`);
    }
    const token = parseSessionCookie(response.headers.get("set-cookie") ?? undefined);
    if (token === null) {
        throw new Error("Guest creation returned no session cookie.");
    }
    const payload = (await response.json()) as { guestId: string; hasFloor?: boolean };
    return {
        guestId: payload.guestId,
        cookieHeader: `${SESSION_COOKIE_NAME}=${token}`,
        hasFloor: payload.hasFloor === true,
    };
}

function gameAt(stationId: string): string | undefined {
    return CASINO_FLOOR.stations.find(({ id }) => id === stationId)?.kind;
}

/** The least a bot needs to know of any game's table. */
export interface BotViews extends TableViews {
    readonly snapshot: { readonly phase: string; readonly roundId: string };
    readonly privateState: PrivateSeatState;
}

/**
 * One scripted player on a real WebSocket. It plays from the state the server sends, drops its
 * connection now and then, and checks that its seat and balance survive. How to play is for each game's bot.
 */
export abstract class LoadBot<Views extends BotViews = BotViews> {
    protected snapshot: Views["snapshot"] | null = null;
    protected privateState: Views["privateState"] | null = null;
    /** What the wallet must hold in the next private state, once a round has settled. */
    protected expectedBalanceCents: number | null = null;
    protected roundsPlayed = 0;
    private socket: WebSocket | null = null;
    private pending: { message: ActionMessage; sentAtMs: number } | null = null;
    private waiter: Waiter | null = null;
    private failure: Error | null = null;
    private stage: "idle" | "joining" | "playing" | "leaving" | "gone" = "idle";
    private wasRefused = false;
    private reconnectTimer: NodeJS.Timeout | null = null;
    private seatBeforeDrop: { tableId: string; seatId: string } | null = null;
    private actionErrorCount = 0;
    /** Without the floor, or once it is full, a bot goes straight to any table, as a browser does. */
    private usesFloor: boolean;
    private place: { stationId: string; room: number | null } | null = null;
    private seatOffers = 0;

    public constructor(protected readonly options: LoadBotOptions) {
        this.usesFloor = options.session.hasFloor === true;
    }

    /** Where the bot is, for a message about a run that stalled. */
    public describe(): string {
        const phase = this.snapshot?.phase ?? "no table";
        return `${this.options.name}: ${this.stage}, ${this.roundsPlayed}/${this.options.rounds} rounds, ${phase}`;
    }

    /** Takes a seat. Resolves with "busy" when the server has no room. */
    public async join(): Promise<"seated" | "busy"> {
        const joined = this.enter("joining");
        this.openSocket();
        await joined;
        return this.wasRefused ? "busy" : "seated";
    }

    /** Plays until the configured number of rounds has settled or the bot is out of chips. */
    public async play(): Promise<void> {
        const played = this.enter("playing");
        this.decide();
        await played;
    }

    /** Leaves the table and resolves once the server has closed the connection. */
    public async leave(): Promise<void> {
        const left = this.enter("leaving");
        this.sendAction({ type: "leave_table" });
        await left;
    }

    /** Drops the connection for good, for cleanup after a failed run. A bot yet to join never will. */
    public abort(): void {
        this.failure ??= new Error(`${this.options.name}: aborted`);
        this.stage = "gone";
        if (this.reconnectTimer !== null) {
            clearTimeout(this.reconnectTimer);
        }
        this.socket?.terminate();
    }

    /** Takes in the whole table, on arrival or when asked for. */
    protected abstract handleSnapshot(snapshot: Views["snapshot"]): void;
    protected abstract handleEvent(event: Views["event"]): void;
    /** Makes the next move, if there is one to make. It is called whenever the server has sent something new. */
    protected abstract decide(): void;
    protected abstract handleAccepted(type: ActionMessage["type"]): void;
    protected abstract handleRefused(type: ActionMessage["type"] | undefined): void;

    /** Whether the bot can make a move now. */
    protected get isFree(): boolean {
        return this.stage === "playing" && this.pending === null && this.seatBeforeDrop === null;
    }

    /** Starts a stage and returns the promise that settles when it ends. Throws once the bot has failed. */
    private enter(stage: "joining" | "playing" | "leaving"): Promise<void> {
        if (this.failure !== null) {
            throw this.failure;
        }
        this.stage = stage;
        return new Promise((resolve, reject) => {
            this.waiter = { resolve, reject };
        });
    }

    protected finishStage(): void {
        const waiter = this.waiter;
        this.waiter = null;
        waiter?.resolve();
    }

    protected fail(reason: string): void {
        if (this.failure !== null || this.stage === "gone") {
            return;
        }
        this.failure = new Error(`${this.options.name}: ${reason}`);
        const waiter = this.waiter;
        this.waiter = null;
        this.abort();
        waiter?.reject(this.failure);
    }

    private openSocket(): void {
        const { endpoint, session } = this.options;
        const socket = new WebSocket(`${endpoint.httpUrl.replace(/^http/, "ws")}/ws`, {
            headers: { Cookie: session.cookieHeader, Origin: endpoint.origin },
        });
        this.socket = socket;
        const floor = this.usesFloor ? { floor: { room: this.place?.room ?? null } } : {};
        socket.on("open", () => this.send({ type: "hello", protocolVersion: PROTOCOL_VERSION, ...floor }));
        socket.on("message", (data) => {
            // A dropped socket can still deliver frames that were already buffered.
            if (socket === this.socket) {
                this.handleMessage(JSON.parse(rawToString(data)) as ServerMessage<Views>);
            }
        });
        socket.on("error", (error) => {
            if (socket === this.socket) {
                this.fail(`socket error: ${error.message}`);
            }
        });
        socket.on("close", (code) => {
            if (socket === this.socket) {
                this.handleClose(code);
            }
        });
    }

    private joinStation(place: { stationId: string; room: number | null }): void {
        this.place = place;
        this.send({ type: "join_station", ...place });
    }

    private handleFloorState({ stations, room }: Extract<FloorServerMessage, { type: "floor_state" }>): void {
        if (this.place === null) {
            const tables = stations.filter(({ stationId }) => gameAt(stationId) === this.options.game);
            if (tables.length === 0) {
                this.fail(`found no table for ${this.options.game} on the floor`);
                return;
            }
            this.joinStation({ stationId: tables[randomInt(tables.length)].stationId, room });
        } else if (this.privateState === null || this.seatBeforeDrop !== null) {
            this.joinStation(this.place);
        }
    }

    private handleRefusal(offer: TablePlace | null, reason: string): void {
        this.seatOffers += 1;
        if (this.stage !== "joining") {
            this.fail(`was refused its own seat: ${reason}`);
        } else if (offer === null) {
            this.wasRefused = true;
            this.socket?.close();
        } else if (this.seatOffers > MAX_SEAT_OFFERS) {
            this.fail(`was offered ${this.seatOffers} seats and got none`);
        } else {
            this.joinStation(offer);
        }
    }

    private handleClose(code: number): void {
        const isExpected = this.wasRefused || (this.stage === "leaving" && this.pending === null);
        if (!isExpected) {
            this.fail(`connection closed unexpectedly with code ${code}`);
            return;
        }
        this.stage = "gone";
        this.finishStage();
    }

    private send(message: ClientMessage): void {
        this.socket?.send(JSON.stringify(message));
    }

    protected sendAction(body: ActionBody): void {
        if (this.snapshot === null || this.privateState === null) {
            this.fail(`cannot send ${body.type} before joining`);
            return;
        }
        const message = {
            ...body,
            requestId: randomUUID(),
            roundId: this.snapshot.roundId,
            seatId: this.privateState.seatId,
        } as ActionMessage;
        this.pending = { message, sentAtMs: performance.now() };
        this.send(message);
    }

    private handleMessage(message: ServerMessage<Views>): void {
        const { stats } = this.options;
        switch (message.type) {
            case "welcome":
                stats.tableIds.add(message.tableId);
                break;
            case "snapshot":
                this.handleSnapshot(message.snapshot);
                break;
            case "event":
                this.handleEvent(message.event);
                break;
            case "private_state":
                this.handlePrivateState(message.state);
                break;
            case "action_ack":
                this.handleAck(message.requestId);
                break;
            case "action_error":
                this.handleActionError(message.code, message.message);
                break;
            case "table_busy":
                this.wasRefused = true;
                if (this.stage !== "joining") {
                    this.fail("was told the server is full while reconnecting to its own seat");
                }
                break;
            case "session_replaced":
            case "version_mismatch":
                this.fail(`received ${message.type}`);
                break;
            case "floor_state":
                this.handleFloorState(message);
                break;
            case "station_refused":
                this.handleRefusal(message.offer, message.reason);
                break;
            case "station_closed":
                if (this.stage === "leaving" && this.pending === null) {
                    this.socket?.close();
                } else {
                    this.fail(`the table let it go: ${message.code} ${message.reason}`);
                }
                break;
            case "floor_full": {
                if (this.options.game !== "blackjack") {
                    this.fail("found the floor full, and only Blackjack has tables away from it");
                    break;
                }
                const full = this.socket;
                this.usesFloor = false;
                this.openSocket();
                full?.close();
                break;
            }
            case "floor_update":
            case "pong":
                break;
        }
    }

    private handlePrivateState(state: Views["privateState"]): void {
        this.privateState = state;
        const before = this.seatBeforeDrop;
        if (before !== null) {
            this.seatBeforeDrop = null;
            if (state.tableId !== before.tableId || state.seatId !== before.seatId) {
                this.fail(`lost seat ${before.tableId}/${before.seatId} during a short disconnect`);
                return;
            }
            this.options.stats.reconnects += 1;
        }
        const expected = this.expectedBalanceCents;
        if (expected !== null) {
            this.expectedBalanceCents = null;
            if (state.balanceCents !== expected) {
                this.options.stats.balanceMismatches.push(
                    `${this.options.name} expected ${expected} cents after settlement, has ${state.balanceCents}`,
                );
            }
        }
        if (this.stage === "joining") {
            this.finishStage();
        } else {
            this.decide();
        }
    }

    private handleAck(requestId: string): void {
        const pending = this.pending;
        if (pending === null || pending.message.requestId !== requestId) {
            return;
        }
        this.pending = null;
        this.options.stats.ackLatenciesMs.push(performance.now() - pending.sentAtMs);
        increment(this.options.stats.actionCounts, pending.message.type);
        this.handleAccepted(pending.message.type);
    }

    private handleActionError(code: SeatActionErrorCode, reason: string): void {
        increment(this.options.stats.actionErrors, code);
        this.actionErrorCount += 1;
        const refused = this.pending?.message.type;
        this.pending = null;
        this.handleRefused(refused);
        if (refused === "leave_table" || this.actionErrorCount > MAX_ACTION_ERRORS_PER_BOT) {
            this.fail(`${refused ?? "message"} was refused: ${code} ${reason}`);
            return;
        }
        // A deadline can pass while a message is in flight; fresh state lets the bot choose again.
        this.send({ type: "request_snapshot" });
    }

    /** Cuts the connection without a close handshake, as a lost network does, then comes back. */
    protected dropConnection(): void {
        if (this.privateState === null || this.socket === null) {
            return;
        }
        this.options.stats.disconnects += 1;
        this.seatBeforeDrop = { tableId: this.privateState.tableId, seatId: this.privateState.seatId };
        const socket = this.socket;
        this.socket = null;
        socket.terminate();
        const delayMs = MIN_RECONNECT_DELAY_MS + Math.random() * (MAX_RECONNECT_DELAY_MS - MIN_RECONNECT_DELAY_MS);
        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            this.openSocket();
        }, delayMs / this.options.speed);
    }
}
