import { Constants } from "../../Constants";
import { TableEvent, TablePhase } from "../../multiplayer/Protocol";
import { ModelChange } from "./MultiSeatModel";

/** Gap between successive cards leaving the shoe during a staggered deal. */
export const DEAL_CADENCE_MS = 120;
/** Backlog after which queued deals snap instead of replaying late. */
export const CATCH_UP_LAG_MS = 600;
/** Lets a just-dealt player card land before the dealer's hole card turns. */
export const PLAYER_CARD_LEAD_IN_MS = 450;
export const DEALER_FLIP_PACING_MS = Constants.FLIP_DURATION_MS + 100;
export const DEALER_DRAW_PACING_MS = Constants.DEAL_DURATION_MS + 30;
/** Leaves the server's settlement display time free to read the result. */
export const MAX_DEALER_PACING_SPAN_MS = 3500;
export const MIN_SETTLEMENT_REMAINING_MS = 1000;

export function isRoundResetPhase(phase: TablePhase): boolean {
    return phase === "Betting" || phase === "Idle" || phase === "Empty";
}

/** Snapping is the exception: a hidden tab, a new round, or a snapshot replacing the view. */
export function shouldSnapOnTableEvent(
    event: TableEvent,
    changes: readonly ModelChange[],
    isDocumentHidden: boolean,
): boolean {
    return (
        isDocumentHidden ||
        (event.type === "phase_changed" && isRoundResetPhase(event.phase)) ||
        changes.some((change) => change.kind === "reset")
    );
}

/** The same budget for every event type, so a routine mid-round event cannot shrink it. */
export function maxPendingDealQueueMs(maxSeats: number): number {
    return (maxSeats * 2 + 2) * DEAL_CADENCE_MS + CATCH_UP_LAG_MS;
}

export interface PacerTimers {
    setTimeout(callback: () => void, delayMs: number): unknown;
    clearTimeout(handle: unknown): void;
    now(): number;
}

export interface OnlineEventPacerOptions {
    onDeliver: (event: TableEvent, snap: boolean) => void;
    timers?: PacerTimers;
    isHidden?: () => boolean;
    getServerNowMs?: () => number;
}

interface QueuedEvent {
    event: TableEvent;
    scheduledAtMs: number;
}

const DEFAULT_TIMERS: PacerTimers = {
    setTimeout: (callback, delayMs) => globalThis.setTimeout(callback, delayMs),
    clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
    now: () => Date.now(),
};

function defaultIsHidden(): boolean {
    return typeof document !== "undefined" && document.visibilityState === "hidden";
}

function isDealerDraw(event: TableEvent): boolean {
    return event.type === "card_dealt" && event.seatIndex === null && event.handId === null;
}

/**
 * Delivers table events in order, spacing out the dealer's hole-card flip and draws that the
 * server emits in one synchronous burst. Nothing is dropped or reordered; a hidden tab, a new
 * round or a late settlement flushes the queue with `snap = true`.
 */
export class OnlineEventPacer {
    private readonly onDeliver: (event: TableEvent, snap: boolean) => void;
    private readonly timers: PacerTimers;
    private readonly isHidden: () => boolean;
    private readonly getServerNowMs: (() => number) | undefined;
    private queue: QueuedEvent[] = [];
    private timer: unknown | null = null;
    private inDealerSequence = false;
    private nextDealerStepAtMs = 0;
    private lastPlayerDealAtMs: number | null = null;

    public constructor(options: OnlineEventPacerOptions) {
        this.onDeliver = options.onDeliver;
        this.timers = options.timers ?? DEFAULT_TIMERS;
        this.isHidden = options.isHidden ?? defaultIsHidden;
        this.getServerNowMs = options.getServerNowMs;
    }

    public getPendingCount(): number {
        return this.queue.length;
    }

    public enqueue(event: TableEvent): void {
        const now = this.timers.now();
        if (this.isHidden() || (event.type === "phase_changed" && isRoundResetPhase(event.phase))) {
            this.flushAndSnap();
            this.onDeliver(event, true);
            return;
        }
        if (this.queue.length === 0 && !this.inDealerSequence) {
            if (this.deliverUnpaced(event, now)) {
                return;
            }
        }
        this.scheduleDealerEvent(event, now);
    }

    /** Drops queued events, as when a snapshot replaces the view they would have animated. */
    public reset(): void {
        this.cancelTimer();
        this.queue = [];
        this.resetDealerState();
    }

    public flushAndSnap(): void {
        this.flushTo((event) => this.onDeliver(event, true));
    }

    /** Hands every queued event to `deliver` in order and clears the pacing state. */
    public flushTo(deliver: (event: TableEvent) => void): void {
        this.cancelTimer();
        const pending = this.queue;
        this.queue = [];
        this.resetDealerState();
        for (const item of pending) {
            deliver(item.event);
        }
    }

    /** Returns true when the event was delivered now; false when it begins a dealer sequence. */
    private deliverUnpaced(event: TableEvent, now: number): boolean {
        if (event.type === "card_dealt" && event.seatIndex !== null) {
            this.lastPlayerDealAtMs = now;
            this.onDeliver(event, false);
            return true;
        }
        if (event.type === "phase_changed" && event.phase === "DealerTurn") {
            this.beginDealerSequence(now);
            this.onDeliver(event, false);
            return true;
        }
        if (event.type === "dealer_hole_revealed") {
            this.beginDealerSequence(now);
            return false;
        }
        this.onDeliver(event, false);
        return true;
    }

    private beginDealerSequence(now: number): void {
        this.inDealerSequence = true;
        this.nextDealerStepAtMs =
            this.lastPlayerDealAtMs === null ? now : Math.max(now, this.lastPlayerDealAtMs + PLAYER_CARD_LEAD_IN_MS);
    }

    private scheduleDealerEvent(event: TableEvent, now: number): void {
        const scheduledAtMs = Math.max(now, this.nextDealerStepAtMs);
        if (event.type === "dealer_hole_revealed") {
            this.nextDealerStepAtMs = scheduledAtMs + DEALER_FLIP_PACING_MS;
        } else if (isDealerDraw(event)) {
            this.nextDealerStepAtMs = scheduledAtMs + DEALER_DRAW_PACING_MS;
        }
        if (scheduledAtMs - now > MAX_DEALER_PACING_SPAN_MS || this.isSettlementTooLate(event, scheduledAtMs - now)) {
            this.queue.push({ event, scheduledAtMs });
            this.flushAndSnap();
            return;
        }
        if (this.queue.length === 0 && scheduledAtMs <= now) {
            this.deliverNow(event);
            return;
        }
        this.queue.push({ event, scheduledAtMs });
        this.armTimer();
    }

    private isSettlementTooLate(event: TableEvent, pacingDelayMs: number): boolean {
        return (
            event.type === "phase_changed" &&
            event.phase === "Settlement" &&
            event.phaseDeadlineMs !== null &&
            this.getServerNowMs !== undefined &&
            event.phaseDeadlineMs - this.getServerNowMs() - pacingDelayMs < MIN_SETTLEMENT_REMAINING_MS
        );
    }

    private deliverNow(event: TableEvent): void {
        this.onDeliver(event, false);
        if (event.type === "phase_changed" && event.phase === "Settlement") {
            this.inDealerSequence = false;
        }
    }

    private armTimer(): void {
        if (this.timer !== null || this.queue.length === 0) {
            return;
        }
        const delay = Math.max(0, this.queue[0].scheduledAtMs - this.timers.now());
        this.timer = this.timers.setTimeout(() => {
            this.timer = null;
            this.drainDue();
        }, delay);
    }

    private drainDue(): void {
        const now = this.timers.now();
        while (this.queue.length > 0 && this.queue[0].scheduledAtMs <= now) {
            const item = this.queue.shift() as QueuedEvent;
            this.deliverNow(item.event);
        }
        this.armTimer();
    }

    private cancelTimer(): void {
        if (this.timer !== null) {
            this.timers.clearTimeout(this.timer);
            this.timer = null;
        }
    }

    private resetDealerState(): void {
        this.inDealerSequence = false;
        this.nextDealerStepAtMs = 0;
        this.lastPlayerDealAtMs = null;
    }
}
