import type { TimerScheduler } from "../../src/ws/TableActor";

interface PendingTimer {
    readonly callback: () => void;
    readonly dueMs: number;
    handle: NodeJS.Timeout | null;
}

/**
 * A server clock that can run faster than real time. Play is measured at normal speed, then the
 * clock speeds up so waiting for empty tables to close does not take a real minute.
 */
export class LoadTestClock implements TimerScheduler {
    private readonly timers = new Set<PendingTimer>();
    private anchorRealMs = performance.now();
    private anchorMs = Date.now();
    private speed: number;

    public constructor(speed = 1) {
        this.speed = speed;
    }

    public readonly now = (): number =>
        Math.floor(this.anchorMs + (performance.now() - this.anchorRealMs) * this.speed);

    /** Changes the pace from this moment on and re-arms every timer already waiting. */
    public setSpeed(speed: number): void {
        const nowMs = this.now();
        this.anchorRealMs = performance.now();
        this.anchorMs = nowMs;
        this.speed = speed;
        for (const timer of this.timers) {
            this.arm(timer);
        }
    }

    public set(callback: () => void, delayMs: number): unknown {
        const timer: PendingTimer = { callback, dueMs: this.now() + Math.max(delayMs, 0), handle: null };
        this.timers.add(timer);
        this.arm(timer);
        return timer;
    }

    public clear(handle: unknown): void {
        const timer = handle as PendingTimer;
        if (timer.handle !== null) {
            clearTimeout(timer.handle);
        }
        this.timers.delete(timer);
    }

    private arm(timer: PendingTimer): void {
        if (timer.handle !== null) {
            clearTimeout(timer.handle);
        }
        const realDelayMs = Math.max(0, Math.ceil((timer.dueMs - this.now()) / this.speed));
        timer.handle = setTimeout(() => {
            // Node may fire up to a millisecond early, which is a long time on a fast clock.
            if (this.now() < timer.dueMs) {
                this.arm(timer);
                return;
            }
            this.timers.delete(timer);
            timer.callback();
        }, realDelayMs);
        timer.handle.unref();
    }
}
