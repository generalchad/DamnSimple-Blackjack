import { CarCorner, placeToPress, pressPoint } from "../../casino/floor/CarPanel";
import { turnBetween } from "../../casino/floor/FloorGeometry";
import type { FloorWalker } from "../../casino/floor/FloorWalker";
import { ButtonPress } from "./ButtonPress";
import type { PointedAt } from "./FloorPeople";

/** Nearer than this to facing the panel, in radians, somebody can press a button. */
const FACES_PANEL = 0.12;
/** How quickly they turn back to it after looking elsewhere, as a share of the difference each second. */
const TURN_BACK = 9;

/** Somebody who walks up to the panel of the elevator and presses the button of a floor. */
export class ElevatorCall {
    private press: ButtonPress | null = null;
    private readonly heading: number;

    /** @param floors How many floors there are. `floor` is counted from 0. */
    constructor(
        private readonly walker: FloorWalker,
        private readonly panel: CarCorner,
        private readonly floors: number,
        public readonly floor: number,
        eyeHeight: number,
    ) {
        const place = placeToPress(panel, floors, floor, eyeHeight);
        this.heading = place.heading;
        walker.walkTo(place);
    }

    /** Moves on by a moment. True once the button has been pressed and let go. */
    public step(seconds: number, isInstant: boolean): boolean {
        if (isInstant) {
            return true;
        }
        if (this.press !== null) {
            return this.press.step(seconds);
        }
        if (this.walker.target !== null) {
            return false;
        }
        const turn = turnBetween(this.walker.heading, this.heading);
        if (Math.abs(turn) > FACES_PANEL) {
            this.walker.look(turn * (1 - Math.exp(-TURN_BACK * seconds)), 0);
        } else {
            this.press = new ButtonPress();
        }
        return false;
    }

    /** How far the button is in, from 0 to 1. */
    public get depth(): number {
        return this.press?.depth ?? 0;
    }

    public get pointsAt(): PointedAt | null {
        if (this.press === null) {
            return null;
        }
        const { facing } = this.panel;
        return {
            tip: pressPoint(this.panel, this.floors, this.floor, this.press.finger),
            way: { x: -facing.x, y: 0, z: -facing.z },
        };
    }
}
