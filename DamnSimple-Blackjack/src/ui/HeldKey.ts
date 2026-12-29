/** A press this long goes on by itself, this many times a second, and faster after a while. */
const REPEAT_AFTER_SECONDS = 0.3;
const REPEATS_PER_SECOND = 24;
const FAST_AFTER_SECONDS = 1.3;

/** Repeats what a key or a button does for as long as it is held. */
export class HeldKey {
    private held: { readonly run: (isFast: boolean) => void; seconds: number; due: number } | null = null;

    public press(run: (isFast: boolean) => void): void {
        this.held = { run, seconds: 0, due: REPEAT_AFTER_SECONDS };
        run(false);
    }

    public readonly letGo = (): void => {
        this.held = null;
    };

    public update(seconds: number): void {
        if (this.held === null) {
            return;
        }
        this.held.seconds += seconds;
        while (this.held !== null && this.held.seconds >= this.held.due) {
            this.held.due += 1 / REPEATS_PER_SECOND;
            this.held.run(this.held.seconds > FAST_AFTER_SECONDS);
        }
    }
}
