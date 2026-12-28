/** Seconds for the doors to move one way. */
const SLIDE = 0.55;

/** At the start of a visit the doors only open. A ride first closes them and changes floors between frames. */
export class ElevatorRide {
    private open: number;
    private closing: boolean;

    constructor(private readonly changeFloor?: () => void) {
        this.closing = changeFloor !== undefined;
        this.open = this.closing ? 1 : 0;
    }

    /** True when the doors are all the way open. */
    public step(seconds: number, instant: boolean, show: (open: number) => void): boolean {
        const distance = instant ? 1 : seconds / SLIDE;
        if (this.closing) {
            // Draw a fully closed frame before spending time building the next floor.
            if (this.open === 0) {
                this.closing = false;
                this.changeFloor?.();
            } else {
                this.open = Math.max(0, this.open - distance);
            }
            show(this.open);
            return false;
        }
        this.open = Math.min(1, this.open + distance);
        show(this.open);
        return this.open === 1;
    }
}
