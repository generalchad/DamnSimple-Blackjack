/** Seconds for a hand to come up to a button, to push it in, and to hold it there. */
const REACH = 0.38;
const PUSH = 0.1;
const HOLD = 0.14;
/** How far in front of the button the finger stops first, and how far the button goes in, in metres. */
const BEFORE = 0.05;
export const BUTTON_TRAVEL = 0.01;

/** A finger that pushes a button once. */
export class ButtonPress {
    private time = 0;

    /** Moves on by a moment. True once the button has been held long enough. */
    public step(seconds: number): boolean {
        this.time += seconds;
        return this.time >= REACH + PUSH + HOLD;
    }

    private get pushed(): number {
        const share = Math.min(1, Math.max(0, (this.time - REACH) / PUSH));
        return share * share * (3 - 2 * share);
    }

    /** How far the fingertip is in front of where the button's face is when nobody touches it. */
    public get finger(): number {
        return BEFORE - (BEFORE + BUTTON_TRAVEL) * this.pushed;
    }

    /** How far the button is in, from 0 to 1. It moves only while the finger is on it. */
    public get depth(): number {
        return Math.max(0, -this.finger / BUTTON_TRAVEL);
    }
}
