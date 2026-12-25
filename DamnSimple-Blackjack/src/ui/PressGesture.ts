/** How long a press must last to count as held. */
export const HOLD_MS = 500;
/** How far a finger can slip, in CSS pixels, and still be tapping. */
const TAP_SLIP = 10;

/** Tells a tap from a press that is held. A hold acts while the finger is still down, and its release does nothing. */
export class PressGesture<Target = void> {
    private press: { target: Target; x: number; y: number; timer: ReturnType<typeof setTimeout> } | null = null;

    constructor(
        private readonly onTap: (target: Target) => void,
        private readonly onHold: (target: Target) => void,
    ) {}

    public down(target: Target, x: number, y: number): void {
        this.cancel();
        const timer = setTimeout(() => {
            this.press = null;
            this.onHold(target);
        }, HOLD_MS);
        this.press = { target, x, y, timer };
    }

    /** Gives up on a press that has slid away from where it began. */
    public move(x: number, y: number): void {
        if (this.press !== null && Math.hypot(x - this.press.x, y - this.press.y) > TAP_SLIP) {
            this.cancel();
        }
    }

    public up(): void {
        const { press } = this;
        this.cancel();
        if (press !== null) {
            this.onTap(press.target);
        }
    }

    public cancel(): void {
        clearTimeout(this.press?.timer);
        this.press = null;
    }
}
