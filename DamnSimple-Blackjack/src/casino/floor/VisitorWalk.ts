import { FloorPoint, turnBetween } from "./FloorGeometry";
import { WALK_SPEED } from "./FloorWalker";

export interface VisitorPlace {
    readonly point: FloorPoint;
    readonly heading: number;
}

/** News of a place comes a few times a second. This closes the distance to it, as speed for each metre. */
const PULL = 3.5;
const FASTEST = WALK_SPEED * 1.5;
const SPEED_RESPONSE = 8;
const TURN_RESPONSE = 7;
/** Somebody this far from where they should be went there by the floor map. */
const JUMP = 6;
const REST = 0.02;

/** Walks another player smoothly from one place that the server tells of to the next. */
export class VisitorWalk {
    private velocity: FloorPoint = { x: 0, z: 0 };

    constructor(
        private place: VisitorPlace,
        private readonly isInstant: () => boolean = () => false,
    ) {}

    public step(goal: VisitorPlace, seconds: number): VisitorPlace {
        const { point, heading } = this.place;
        const [x, z] = [goal.point.x - point.x, goal.point.z - point.z];
        const distance = Math.hypot(x, z);
        if (this.isInstant() || distance > JUMP) {
            this.velocity = { x: 0, z: 0 };
            this.place = goal;
            return goal;
        }
        const speed = distance < REST ? 0 : Math.min(FASTEST, distance * PULL);
        const wanted = distance === 0 ? { x: 0, z: 0 } : { x: (x / distance) * speed, z: (z / distance) * speed };
        const share = 1 - Math.exp(-SPEED_RESPONSE * seconds);
        this.velocity = {
            x: this.velocity.x + (wanted.x - this.velocity.x) * share,
            z: this.velocity.z + (wanted.z - this.velocity.z) * share,
        };
        this.place = {
            point: { x: point.x + this.velocity.x * seconds, z: point.z + this.velocity.z * seconds },
            heading: heading + turnBetween(heading, goal.heading) * (1 - Math.exp(-TURN_RESPONSE * seconds)),
        };
        return this.place;
    }
}
