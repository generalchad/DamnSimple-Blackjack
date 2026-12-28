import type { AnyViews, ServerMessage } from "../../multiplayer/Protocol";
import {
    TimerFunctions,
    WEBSOCKET_CLOSED,
    WEBSOCKET_CONNECTING,
    WEBSOCKET_OPEN,
    WebSocketCloseEventLike,
    WebSocketLike,
    WebSocketMessageEventLike,
} from "../OnlineClient";

interface ScheduledTimer {
    readonly id: number;
    readonly callback: () => void;
    readonly delayMs: number;
    readonly atMs: number;
}

export class FakeTimers implements TimerFunctions {
    public readonly scheduledDelays: number[] = [];
    private currentMs = 1_000;
    private nextId = 1;
    private readonly timers = new Map<number, ScheduledTimer>();

    public setTimeout(callback: () => void, delayMs: number): unknown {
        const id = this.nextId++;
        this.timers.set(id, { id, callback, delayMs, atMs: this.currentMs + delayMs });
        this.scheduledDelays.push(delayMs);
        return id;
    }

    public clearTimeout(handle: unknown): void {
        this.timers.delete(handle as number);
    }

    public now(): number {
        return this.currentMs;
    }

    public advanceBy(ms: number): void {
        this.currentMs += ms;
    }

    /** Lets time pass, with every timer going off when it is due. */
    public runFor(ms: number): void {
        const untilMs = this.currentMs + ms;
        while (Array.from(this.timers.values()).some(({ atMs }) => atMs <= untilMs)) {
            this.runNext();
        }
        this.currentMs = untilMs;
    }

    public pendingDelays(): number[] {
        return Array.from(this.timers.values())
            .map((timer) => timer.delayMs)
            .sort((left, right) => left - right);
    }

    public pendingCount(): number {
        return this.timers.size;
    }

    public runNext(): void {
        let next: ScheduledTimer | null = null;
        for (const timer of this.timers.values()) {
            if (next === null || timer.atMs < next.atMs || (timer.atMs === next.atMs && timer.id < next.id)) {
                next = timer;
            }
        }
        if (next === null) {
            throw new Error("No scheduled timer");
        }
        this.timers.delete(next.id);
        this.currentMs = Math.max(this.currentMs, next.atMs);
        next.callback();
    }
}

export class FakeSocket implements WebSocketLike {
    public readyState = WEBSOCKET_CONNECTING;
    public onopen: (() => void) | null = null;
    public onmessage: ((event: WebSocketMessageEventLike) => void) | null = null;
    public onerror: ((event?: unknown) => void) | null = null;
    public onclose: ((event: WebSocketCloseEventLike) => void) | null = null;
    public readonly sent: string[] = [];
    public readonly closeCalls: Array<{ code: number | undefined; reason: string | undefined }> = [];

    public constructor(public readonly url: string) {}

    public send(data: string): void {
        if (this.readyState !== WEBSOCKET_OPEN) {
            throw new Error("Socket is not open");
        }
        this.sent.push(data);
    }

    public close(code?: number, reason?: string): void {
        this.readyState = WEBSOCKET_CLOSED;
        this.closeCalls.push({ code, reason });
    }

    public open(): void {
        this.readyState = WEBSOCKET_OPEN;
        this.onopen?.();
    }

    public receive(message: ServerMessage<AnyViews>): void {
        this.onmessage?.({ data: JSON.stringify(message) });
    }

    public serverClose(code = 1006): void {
        this.readyState = WEBSOCKET_CLOSED;
        this.onclose?.({ code, reason: "" });
    }

    public messages(): Array<Record<string, unknown>> {
        return this.sent.map((raw) => JSON.parse(raw) as Record<string, unknown>);
    }

    public messageTypes(): string[] {
        return this.messages().map((message) => String(message.type));
    }
}

export function jsonResponse(body: unknown, status = 200): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body,
    } as unknown as Response;
}

export async function flushAsync(): Promise<void> {
    await new Promise<void>((resolve) => setImmediate(resolve));
}
