import { randomUUID } from "node:crypto";
import { RawData, WebSocket } from "ws";
import { applyEventToSnapshot } from "../../../DamnSimple-Blackjack/src/multiplayer/OnlineSnapshotReducer";
import type { FloorServerMessage, TablePlace } from "../../../DamnSimple-Blackjack/src/multiplayer/FloorProtocol";
import {
    ClientMessage,
    PROTOCOL_VERSION,
    PrivatePlayerState,
    PublicSeatView,
    PublicTableSnapshot,
    SeatActionErrorCode,
    ServerMessage,
} from "../../../DamnSimple-Blackjack/src/multiplayer/Protocol";
import { chipsToCents, maxWholeChipBet } from "../../../DamnSimple-Blackjack/src/core/Money";
import { SESSION_COOKIE_NAME, parseSessionCookie } from "../../src/http/SessionCookie";

const MIN_BET_CHIPS = 10;
const MAX_BET_CHIPS = 50;
const HIT_BELOW_SCORE = 17;
const SPLIT_CHANCE = 0.75;
const DOUBLE_CHANCE = 0.25;
const INSURANCE_CHANCE = 0.3;
const MIN_RECONNECT_DELAY_MS = 100;
const MAX_RECONNECT_DELAY_MS = 1_500;
/** A bot that keeps being refused is stuck, so it fails instead of flooding the server. */
const MAX_ACTION_ERRORS_PER_BOT = 10;
/** Other bots can take an offered seat first, so a bot asks again a few times. */
const MAX_SEAT_OFFERS = 30;

type ActionMessage = Extract<ClientMessage, { requestId: string }>;
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type ActionBody = DistributiveOmit<ActionMessage, "requestId" | "roundId" | "seatId">;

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

export interface LoadBotOptions {
    readonly name: string;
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

interface LiveRound {
    readonly tableId: string;
    readonly roundId: string;
    readonly balanceBeforeCents: number;
}

function increment<K>(counts: Map<K, number>, key: K): void {
    counts.set(key, (counts.get(key) ?? 0) + 1);
}

function rawToString(data: RawData): string {
    return Array.isArray(data)
        ? Buffer.concat(data).toString("utf8")
        : Buffer.from(data as ArrayBuffer).toString("utf8");
}

/** Winnings minus stakes for one settled seat, from the figures the server broadcast. */
function netCentsOf(seat: PublicSeatView): number {
    const handsNet = seat.hands.reduce(
        (total, hand) => total + (hand.payoutCents ?? 0) - chipsToCents(hand.betChips),
        0,
    );
    return handsNet + (seat.insurancePayoutCents ?? 0) - seat.insuranceCents;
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

/**
 * One scripted player on a real WebSocket. It plays from the state the server sends, drops its
 * connection now and then, and checks that its seat and balance survive.
 */
export class LoadBot {
    private readonly options: LoadBotOptions;
    private socket: WebSocket | null = null;
    private snapshot: PublicTableSnapshot | null = null;
    private privateState: PrivatePlayerState | null = null;
    private pending: { message: ActionMessage; sentAtMs: number } | null = null;
    private waiter: Waiter | null = null;
    private failure: Error | null = null;
    private stage: "idle" | "joining" | "playing" | "leaving" | "gone" = "idle";
    private wasRefused = false;
    private reconnectTimer: NodeJS.Timeout | null = null;
    private seatBeforeDrop: { tableId: string; seatId: string } | null = null;
    private dropPlan: "afterBet" | "onTurn" | null = null;
    private liveRound: LiveRound | null = null;
    private expectedBalanceCents: number | null = null;
    private roundsPlayed = 0;
    private actionErrorCount = 0;
    /** Without the floor, or once it is full, a bot goes straight to any table, as a browser does. */
    private usesFloor: boolean;
    private place: { stationId: string; room: number | null } | null = null;
    private seatOffers = 0;

    public constructor(options: LoadBotOptions) {
        this.options = options;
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

    private finishStage(): void {
        const waiter = this.waiter;
        this.waiter = null;
        waiter?.resolve();
    }

    private fail(reason: string): void {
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
                this.handleMessage(JSON.parse(rawToString(data)) as ServerMessage);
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
            const { stationId } = stations[Math.floor(Math.random() * stations.length)];
            this.joinStation({ stationId, room });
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

    private sendAction(body: ActionBody): void {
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

    private handleMessage(message: ServerMessage): void {
        const { stats } = this.options;
        switch (message.type) {
            case "welcome":
                stats.tableIds.add(message.tableId);
                break;
            case "snapshot":
                this.handleSnapshot(message.snapshot);
                break;
            case "event":
                if (this.snapshot !== null) {
                    this.snapshot = applyEventToSnapshot(this.snapshot, message.event);
                }
                if (message.event.type === "round_settled") {
                    this.observeSettlement(message.event.roundId, message.event.seats);
                }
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

    private handleSnapshot(snapshot: PublicTableSnapshot): void {
        this.snapshot = snapshot;
        if (snapshot.phase === "Settlement") {
            this.observeSettlement(snapshot.roundId, snapshot.seats);
        } else if (this.liveRound !== null && snapshot.roundId !== this.liveRound.roundId) {
            this.liveRound = null;
            this.roundsPlayed += 1;
            this.options.stats.missedSettlements += 1;
        }
    }

    private observeSettlement(roundId: string, seats: readonly PublicSeatView[]): void {
        const round = this.liveRound;
        const seat = seats.find((candidate) => candidate.seatId === this.privateState?.seatId);
        if (round === null || round.roundId !== roundId || seat === undefined) {
            return;
        }
        const netCents = netCentsOf(seat);
        this.liveRound = null;
        this.roundsPlayed += 1;
        this.expectedBalanceCents = round.balanceBeforeCents + netCents;
        this.options.stats.settlements.push({
            guestId: this.options.session.guestId,
            tableId: round.tableId,
            roundId,
            netCents,
        });
    }

    private handlePrivateState(state: PrivatePlayerState): void {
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
        if (pending.message.type === "place_bet" && this.dropPlan === "afterBet") {
            this.dropConnection();
        }
    }

    private handleActionError(code: SeatActionErrorCode, reason: string): void {
        increment(this.options.stats.actionErrors, code);
        this.actionErrorCount += 1;
        const refused = this.pending?.message.type;
        this.pending = null;
        if (refused === "place_bet") {
            this.liveRound = null;
        }
        if (refused === "leave_table" || this.actionErrorCount > MAX_ACTION_ERRORS_PER_BOT) {
            this.fail(`${refused ?? "message"} was refused: ${code} ${reason}`);
            return;
        }
        // A deadline can pass while a message is in flight; fresh state lets the bot choose again.
        this.send({ type: "request_snapshot" });
    }

    private decide(): void {
        if (this.stage !== "playing" || this.pending !== null || this.privateState === null) {
            return;
        }
        if (this.roundsPlayed >= this.options.rounds) {
            this.finishStage();
            return;
        }
        const legal = this.privateState.legalActions;
        if (legal.canBet) {
            this.placeBet(this.privateState);
        } else if (legal.canPass) {
            // Betting is open but the balance is below the table minimum.
            this.options.stats.wentBroke += 1;
            this.finishStage();
        } else if (legal.canDeclineInsurance) {
            const isTaking = legal.canTakeInsurance && Math.random() < INSURANCE_CHANCE;
            this.actOnHand(isTaking ? "take_insurance" : "decline_insurance");
        } else if (legal.canStand) {
            this.takeTurn(this.privateState);
        }
    }

    private placeBet(state: PrivatePlayerState): void {
        if (state.betDecisionId === null || this.snapshot === null) {
            this.fail("may bet but has no betting decision id");
            return;
        }
        const limit = Math.min(MAX_BET_CHIPS, maxWholeChipBet(state.balanceCents));
        const betChips = MIN_BET_CHIPS + Math.floor(Math.random() * (limit - MIN_BET_CHIPS + 1));
        this.liveRound = {
            tableId: state.tableId,
            roundId: this.snapshot.roundId,
            balanceBeforeCents: state.balanceCents,
        };
        if (Math.random() < this.options.disconnectRate) {
            this.dropPlan = Math.random() < 0.5 ? "afterBet" : "onTurn";
        }
        this.sendAction({ type: "place_bet", decisionId: state.betDecisionId, betChips });
    }

    private takeTurn(state: PrivatePlayerState): void {
        if (this.dropPlan === "onTurn") {
            this.dropConnection();
            return;
        }
        const legal = state.legalActions;
        const handId = this.snapshot?.actingHandId;
        const seat = this.snapshot?.seats.find((candidate) => candidate.seatId === state.seatId);
        const score = seat?.hands.find((hand) => hand.handId === handId)?.score ?? 0;
        if (legal.canSplit && Math.random() < SPLIT_CHANCE) {
            this.actOnHand("split");
        } else if (legal.canDouble && Math.random() < DOUBLE_CHANCE) {
            this.actOnHand("double_down");
        } else if (legal.canHit && score < HIT_BELOW_SCORE) {
            this.actOnHand("hit");
        } else {
            this.actOnHand("stand");
        }
    }

    private actOnHand(type: "take_insurance" | "decline_insurance" | "hit" | "stand" | "double_down" | "split"): void {
        const seat = this.snapshot?.seats.find((candidate) => candidate.seatId === this.privateState?.seatId);
        const isInsurance = type === "take_insurance" || type === "decline_insurance";
        const handId = isInsurance ? seat?.hands[0]?.handId : this.snapshot?.actingHandId;
        if (handId === undefined || handId === null) {
            this.fail(`has no hand for ${type}`);
            return;
        }
        this.sendAction({ type, handId });
    }

    /** Cuts the connection without a close handshake, as a lost network does, then comes back. */
    private dropConnection(): void {
        if (this.privateState === null || this.socket === null) {
            return;
        }
        this.dropPlan = null;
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
