/** Seconds for the doors to move one way. */
const SLIDE = 0.55;
/** Seconds that the car takes to get going and to stop, and for each floor it passes. */
const START_AND_STOP = 0.5;
const PER_FLOOR = 0.4;

/**
 * How much of a door leaf shows, and how far its edge is from the middle of the doorway, in shares of the leaf. The
 * rest has gone into the wall, which is much narrower beside the doorway than a leaf is.
 */
export function leafInDoorway(open: number): { readonly width: number; readonly edge: number } {
    return { width: 1 - open, edge: open };
}

/** Where a ride goes, with floors counted from 0. */
export interface Trip {
    readonly from: number;
    readonly to: number;
    /** Puts the other floor behind the closed doors. False if that failed, and then the car stays where it is. */
    changeFloor(): boolean;
}

/**
 * Shows the car.
 * @param open How far the doors are open, from 0 to 1.
 * @param floor The floor the car is at, or on its way between two.
 */
export type ShowCar = (open: number, floor: number) => void;

/** At the start of a visit the doors only open. A ride closes them, changes floors, travels and opens them again. */
export class ElevatorRide {
    private stage: "closing" | "closed" | "travelling" | "opening" = "closing";
    private open = 1;
    private floor: number;
    private travelled = 0;
    private readonly trip: Trip | null;

    /** @param start The trip, or only the floor where a visit begins behind closed doors. */
    constructor(start: Trip | number) {
        this.trip = typeof start === "number" ? null : start;
        this.floor = typeof start === "number" ? start : start.from;
        if (this.trip === null) {
            this.stage = "opening";
            this.open = 0;
        }
    }

    /** True when the doors are all the way open. */
    public step(seconds: number, isInstant: boolean, show: ShowCar): boolean {
        const slide = isInstant ? 1 : seconds / SLIDE;
        switch (this.stage) {
            case "closing":
                this.open = Math.max(0, this.open - slide);
                this.stage = this.open === 0 ? "closed" : "closing";
                break;
            case "closed":
                // By now a frame with closed doors is on the screen, so nobody sees the next floor being built.
                this.stage = this.trip!.changeFloor() ? "travelling" : "opening";
                break;
            case "travelling":
                this.travel(this.trip!, isInstant ? Infinity : seconds);
                break;
            case "opening":
                this.open = Math.min(1, this.open + slide);
                break;
        }
        show(this.open, this.floor);
        return this.stage === "opening" && this.open === 1;
    }

    private travel({ from, to }: Trip, seconds: number): void {
        this.travelled += seconds;
        const share = Math.min(1, this.travelled / (START_AND_STOP + PER_FLOOR * Math.abs(to - from)));
        this.floor = from + (to - from) * share * share * (3 - 2 * share);
        if (share === 1) {
            this.stage = "opening";
        }
    }
}
