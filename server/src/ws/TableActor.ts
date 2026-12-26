import { randomInt as cryptoRandomInt } from "node:crypto";
import {
    PROTOCOL_VERSION,
    SeatActionErrorCode,
    ServerMessage,
    TableClientMessage,
} from "../../../DamnSimple-Blackjack/src/multiplayer/Protocol";
import { RandomIntFn } from "../../../DamnSimple-Blackjack/src/multiplayer/ServerShoe";
import {
    advanceTimers,
    findSeatByGuest,
    markDisconnected,
    passBet,
    placeBet,
    requestLeave,
    visitCashier,
} from "../../../DamnSimple-Blackjack/src/multiplayer/TableEngine";
import {
    TurnRequest,
    declineInsurance,
    playerDouble,
    playerHit,
    playerSplit,
    playerStand,
    takeInsurance,
} from "../../../DamnSimple-Blackjack/src/multiplayer/TableRoundFlow";
import { deserializeTable, serializeTable } from "../../../DamnSimple-Blackjack/src/multiplayer/TableSerializer";
import { computeNextDeadlineMs } from "../../../DamnSimple-Blackjack/src/multiplayer/TableShared";
import type { JoinOrReconnectResult } from "../../../DamnSimple-Blackjack/src/multiplayer/SeatRegistry";
import { TableMutationResult, TableRecord } from "../../../DamnSimple-Blackjack/src/multiplayer/TableTypes";
import {
    buildPrivatePlayerState,
    buildPublicSnapshot,
} from "../../../DamnSimple-Blackjack/src/multiplayer/TableViewBuilder";
import { CONCIERGE_COOLDOWN_MS, type GuestRepository } from "../db/GuestRepository";
import type { TablePersistence } from "../db/TablePersistence";
import type { RedactedLogger } from "../RedactedLogger";

/** WebSocket close codes the service uses beyond the standard ones. */
export const CLOSE_SESSION_REPLACED = 4000;
export const CLOSE_VERSION_MISMATCH = 4001;
export const CLOSE_SEAT_RELEASED = 4002;
export const CLOSE_TABLE_BUSY = 4003;

const MAX_TIMER_DELAY_MS = 2 ** 31 - 1;
const CLOSE_NORMAL = 1000;

/** One live socket of a seated guest, as the actor sees it. */
export interface ActorConnection {
    readonly connectionId: string;
    readonly guestId: string;
    send(message: ServerMessage): void;
    close(code: number, reason: string): void;
}

export interface TimerScheduler {
    set(callback: () => void, delayMs: number): unknown;
    clear(handle: unknown): void;
}

/** Real timers that never keep the process alive on their own. */
export const SYSTEM_SCHEDULER: TimerScheduler = {
    set: (callback, delayMs) => {
        const handle = setTimeout(callback, Math.min(Math.max(delayMs, 0), MAX_TIMER_DELAY_MS));
        handle.unref();
        return handle;
    },
    clear: (handle) => clearTimeout(handle as NodeJS.Timeout),
};

export interface TableActorDependencies {
    readonly persistence: TablePersistence;
    readonly guests: GuestRepository;
    readonly logger: RedactedLogger;
    readonly now: () => number;
    readonly scheduler?: TimerScheduler | undefined;
    readonly randomInt?: RandomIntFn | undefined;
    /** Called after every commit so the registry can drop guests the table released. */
    readonly syncGuestIndex: (tableId: string) => void;
    /** Asks the registry to drop an empty table; true means it did. */
    readonly retireTable: (tableId: string, nowMs: number) => boolean;
    readonly onTableClosed: (tableId: string) => void;
}

type ActionMessage = Exclude<TableClientMessage, { type: "hello" } | { type: "ping" } | { type: "request_snapshot" }>;

type MutationOutcome =
    | { ok: true; result: Extract<TableMutationResult, { ok: true }> }
    | { ok: false; code: SeatActionErrorCode; message: string };

function isActionMessage(message: TableClientMessage): message is ActionMessage {
    return message.type !== "hello" && message.type !== "ping" && message.type !== "request_snapshot";
}

/**
 * The single writer for one table. Every join, action, disconnect and deadline runs through
 * `serialize`, commits to the database first, and only then acknowledges and broadcasts.
 */
export class TableActor {
    private readonly deps: TableActorDependencies;
    private readonly scheduler: TimerScheduler;
    private readonly randomInt: RandomIntFn;
    private readonly connections = new Map<string, ActorConnection>();
    private readonly pending: Array<() => void> = [];
    private running = false;
    private timer: unknown = null;
    private disposed = false;

    public constructor(
        public readonly table: TableRecord,
        deps: TableActorDependencies,
    ) {
        this.deps = deps;
        this.scheduler = deps.scheduler ?? SYSTEM_SCHEDULER;
        this.randomInt = deps.randomInt ?? ((maxExclusive) => cryptoRandomInt(maxExclusive));
    }

    public get tableId(): string {
        return this.table.tableId;
    }

    /** Saves the table as it stands, for a restored table or one just opened, and arms its timer. */
    public persistAndArm(): void {
        this.serialize(() => {
            const nowMs = this.deps.now();
            this.deps.persistence.commitTableMutation({ table: this.table, ledgerDeltas: [], nowMs });
            this.armTimer();
        });
    }

    /** Restores this actor's in-memory table from a serialized pre-mutation snapshot. */
    public restoreSnapshot(backup: string): void {
        Object.assign(this.table, deserializeTable(backup, this.randomInt));
    }

    /** Attaches a connection to a seat the registry just assigned or confirmed. */
    public onJoined(
        result: Extract<JoinOrReconnectResult, { ok: true }>,
        connection: ActorConnection,
        onCommitFailed?: () => void,
    ): void {
        this.serialize(() => {
            const nowMs = this.deps.now();
            try {
                this.deps.persistence.commitTableMutation({ table: this.table, ledgerDeltas: [], nowMs });
            } catch (error) {
                onCommitFailed?.();
                this.deps.logger.error("Could not save a table join", { tableId: this.tableId, error: String(error) });
                connection.close(1011, "internal_error");
                return;
            }
            this.deps.syncGuestIndex(this.tableId);

            if (result.replacedConnectionId !== null) {
                this.replaceConnection(result.replacedConnectionId);
            }
            this.connections.set(connection.connectionId, connection);
            connection.send({
                type: "welcome",
                protocolVersion: PROTOCOL_VERSION,
                guestId: connection.guestId,
                tableId: this.tableId,
                serverNowMs: nowMs,
            });
            this.sendSnapshotAndPrivateState(connection, nowMs);
            for (const event of result.events) {
                for (const other of this.connections.values()) {
                    if (other.connectionId !== connection.connectionId) {
                        other.send({ type: "event", event });
                    }
                }
            }
            this.pushPrivateStates(nowMs, connection.connectionId);
            this.armTimer();
        });
    }

    /** Applies one authenticated client message. The guest id always comes from the connection. */
    public handleClientMessage(connection: ActorConnection, message: TableClientMessage): void {
        this.serialize(() => {
            const nowMs = this.deps.now();
            if (message.type === "ping") {
                connection.send({ type: "pong", serverNowMs: nowMs });
                return;
            }
            if (message.type === "request_snapshot") {
                this.sendSnapshotAndPrivateState(connection, nowMs);
                return;
            }
            if (!isActionMessage(message)) {
                return;
            }
            this.runAction(connection, message, nowMs);
        });
    }

    /** Marks the guest disconnected when the closed socket still owns the seat. */
    public handleDisconnect(connectionId: string): void {
        this.serialize(() => {
            const connection = this.connections.get(connectionId);
            if (connection === undefined) {
                return;
            }
            this.connections.delete(connectionId);
            const nowMs = this.deps.now();
            const outcome = this.applyMutation(() =>
                markDisconnected(this.table, connection.guestId, connectionId, nowMs),
            );
            if (outcome.ok) {
                this.afterCommit(outcome.result, null, nowMs);
            }
        });
    }

    /** Sends a fresh private state to a guest whose balance changed outside the table. */
    public refreshPrivateState(guestId: string): void {
        this.serialize(() => {
            const nowMs = this.deps.now();
            for (const connection of this.connections.values()) {
                if (connection.guestId === guestId) {
                    this.sendPrivateState(connection, nowMs);
                }
            }
        });
    }

    /** Runs whatever deadline has passed: phase timers, disconnect grace and the empty-table timer. */
    public tick(): void {
        this.serialize(() => {
            if (this.timer !== null) {
                this.scheduler.clear(this.timer);
                this.timer = null;
            }
            if (this.disposed) {
                return;
            }
            const nowMs = this.deps.now();
            const outcome = this.applyMutation(() => advanceTimers(this.table, nowMs));
            if (!outcome.ok) {
                this.armTimer();
                return;
            }
            this.afterCommit(outcome.result, null, nowMs);
            if (outcome.result.shouldCloseTable === true) {
                this.closeIfEmpty(nowMs);
            }
        });
    }

    /** Stops the timer and drops every connection reference; the sockets belong to the caller. */
    public dispose(): void {
        this.disposed = true;
        if (this.timer !== null) {
            this.scheduler.clear(this.timer);
            this.timer = null;
        }
        this.connections.clear();
    }

    private serialize(operation: () => void): void {
        this.pending.push(operation);
        if (this.running) {
            return;
        }
        this.running = true;
        try {
            for (let next = this.pending.shift(); next !== undefined; next = this.pending.shift()) {
                next();
            }
        } finally {
            this.running = false;
        }
    }

    private runAction(connection: ActorConnection, message: ActionMessage, nowMs: number): void {
        const cached = this.deps.persistence.getProcessedRequest(message.requestId, connection.guestId);
        if (cached !== null) {
            connection.send(JSON.parse(cached) as ServerMessage);
            return;
        }
        const outcome = this.applyMutation(() => this.dispatch(connection.guestId, message, nowMs), {
            guestId: connection.guestId,
            requestId: message.requestId,
        });
        if (!outcome.ok) {
            connection.send({
                type: "action_error",
                requestId: message.requestId,
                code: outcome.code,
                message: outcome.message,
                serverNowMs: nowMs,
            });
            return;
        }
        this.afterCommit(outcome.result, { connection, requestId: message.requestId }, nowMs);
    }

    private dispatch(guestId: string, message: ActionMessage, nowMs: number): TableMutationResult {
        const balance = this.deps.guests.getGuest(guestId)?.balanceCents ?? 0;
        switch (message.type) {
            case "place_bet":
                return placeBet(
                    this.table,
                    {
                        guestId,
                        seatId: message.seatId,
                        roundId: message.roundId,
                        decisionId: message.decisionId,
                        betChips: message.betChips,
                    },
                    balance,
                    nowMs,
                );
            case "pass_bet":
                return passBet(
                    this.table,
                    { guestId, seatId: message.seatId, roundId: message.roundId, decisionId: message.decisionId },
                    nowMs,
                );
            case "visit_cashier":
                return visitCashier(this.table, { guestId, seatId: message.seatId }, nowMs);
            case "leave_table":
                return requestLeave(this.table, { guestId, seatId: message.seatId }, nowMs);
            default: {
                const turn: TurnRequest = {
                    guestId,
                    seatId: message.seatId,
                    roundId: message.roundId,
                    handId: message.handId,
                };
                switch (message.type) {
                    case "take_insurance":
                        return takeInsurance(this.table, turn, balance, nowMs);
                    case "decline_insurance":
                        return declineInsurance(this.table, turn, nowMs);
                    case "hit":
                        return playerHit(this.table, turn, nowMs);
                    case "stand":
                        return playerStand(this.table, turn, nowMs);
                    case "double_down":
                        return playerDouble(this.table, turn, balance, nowMs);
                    default:
                        return playerSplit(this.table, turn, balance, nowMs);
                }
            }
        }
    }

    /**
     * Runs a pure table mutation and commits it. A commit that fails puts the in-memory table
     * back to what it was, so memory never runs ahead of the database.
     */
    private applyMutation(
        operation: () => TableMutationResult,
        request?: { guestId: string; requestId: string },
    ): MutationOutcome {
        const backup = serializeTable(this.table);
        const result = operation();
        if (!result.ok) {
            return result;
        }
        const nowMs = this.deps.now();
        const ack: ServerMessage | null =
            request === undefined
                ? null
                : { type: "action_ack", requestId: request.requestId, seq: this.table.seq, serverNowMs: nowMs };
        try {
            this.deps.persistence.commitTableMutation({
                table: this.table,
                ledgerDeltas: result.ledgerDeltas,
                processedRequest:
                    request === undefined || ack === null
                        ? undefined
                        : { requestId: request.requestId, guestId: request.guestId, responseJson: JSON.stringify(ack) },
                nowMs,
            });
        } catch (error) {
            this.restoreSnapshot(backup);
            this.deps.logger.error("Table commit failed and was rolled back", {
                tableId: this.tableId,
                error: String(error),
            });
            return { ok: false, code: "ILLEGAL_ACTION", message: "That action could not be processed. Try again." };
        }
        return { ok: true, result };
    }

    /** Everything that leaves the process happens here, after the commit succeeded. */
    private afterCommit(
        result: Extract<TableMutationResult, { ok: true }>,
        requester: { connection: ActorConnection; requestId: string } | null,
        nowMs: number,
    ): void {
        this.deps.syncGuestIndex(this.tableId);
        if (requester !== null) {
            requester.connection.send({
                type: "action_ack",
                requestId: requester.requestId,
                seq: this.table.seq,
                serverNowMs: nowMs,
            });
        }
        for (const event of result.events) {
            for (const connection of this.connections.values()) {
                connection.send({ type: "event", event });
            }
        }
        this.pushPrivateStates(nowMs, null);
        this.armTimer();
    }

    private pushPrivateStates(nowMs: number, skipConnectionId: string | null): void {
        for (const connection of [...this.connections.values()]) {
            if (connection.connectionId === skipConnectionId) {
                continue;
            }
            if (findSeatByGuest(this.table, connection.guestId) === null) {
                this.connections.delete(connection.connectionId);
                connection.close(CLOSE_NORMAL, "left_table");
                continue;
            }
            this.sendPrivateState(connection, nowMs);
        }
    }

    private sendSnapshotAndPrivateState(connection: ActorConnection, nowMs: number): void {
        connection.send({ type: "snapshot", snapshot: buildPublicSnapshot(this.table, nowMs) });
        this.sendPrivateState(connection, nowMs);
    }

    private sendPrivateState(connection: ActorConnection, nowMs: number): void {
        if (findSeatByGuest(this.table, connection.guestId) === null) {
            return;
        }
        const guest = this.deps.guests.getGuest(connection.guestId);
        const state = buildPrivatePlayerState(
            this.table,
            connection.guestId,
            guest?.balanceCents ?? 0,
            {
                hasRecoveryCode: this.deps.guests.hasRecoveryCode(connection.guestId),
                resetCooldownEndsAtMs: this.deps.guests.getChipResetCooldownEndsAtMs(connection.guestId),
                conciergeCooldownEndsAtMs: this.deps.guests.getChipResetCooldownEndsAtMs(
                    connection.guestId,
                    CONCIERGE_COOLDOWN_MS,
                ),
            },
            nowMs,
        );
        connection.send({ type: "private_state", state });
    }

    private replaceConnection(connectionId: string): void {
        const old = this.connections.get(connectionId);
        if (old === undefined) {
            return;
        }
        this.connections.delete(connectionId);
        old.send({ type: "session_replaced", serverNowMs: this.deps.now() });
        old.close(CLOSE_SESSION_REPLACED, "session_replaced");
    }

    private armTimer(): void {
        if (this.timer !== null) {
            this.scheduler.clear(this.timer);
            this.timer = null;
        }
        if (this.disposed) {
            return;
        }
        const next = computeNextDeadlineMs(this.table);
        if (next === null) {
            return;
        }
        this.timer = this.scheduler.set(() => this.tick(), next - this.deps.now());
    }

    private closeIfEmpty(nowMs: number): void {
        if (!this.deps.retireTable(this.tableId, nowMs)) {
            return;
        }
        try {
            this.deps.persistence.commitTableMutation({
                table: this.table,
                ledgerDeltas: [],
                deleteTable: true,
                nowMs,
            });
        } catch (error) {
            this.deps.logger.error("Could not delete a retired table", { tableId: this.tableId, error: String(error) });
        }
        this.dispose();
        this.deps.onTableClosed(this.tableId);
    }
}
