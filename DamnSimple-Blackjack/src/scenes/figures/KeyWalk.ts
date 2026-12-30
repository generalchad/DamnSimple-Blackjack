import { headingVector } from "../../casino/floor/FloorGeometry";
import type { FlatVector } from "../../casino/motion/FlatSurface";

/** What the held keys ask for, each from -1 to 1. Forward, right and clockwise are positive. */
export interface Steps {
    readonly forward: number;
    readonly sideways: number;
    readonly turn: number;
}

/** Metres a second. People walk slower round a table than across a casino. */
export const TABLE_WALK_SPEED = 1.9;
/** How quickly a walk starts and stops, as a share of the difference each second. */
const RESPONSE = 11;
const ARRIVED = 0.004;
const SLOWEST_ARRIVAL = 0.35;
const ARRIVAL_SLOWING = 4.5;

/** Turns held keys into a walk that starts and stops softly. */
export class KeyWalk {
    private velocity: FlatVector = { x: 0, z: 0 };

    public stop(): void {
        this.velocity = { x: 0, z: 0 };
    }

    /** Returns how far they go in this moment. */
    public step(seconds: number, heading: number, { forward, sideways }: Steps): FlatVector {
        const ahead = headingVector(heading);
        // Two keys at once walk no faster than one.
        const speed = TABLE_WALK_SPEED / Math.max(1, Math.hypot(forward, sideways));
        const wanted = {
            x: (ahead.x * forward + ahead.z * sideways) * speed,
            z: (ahead.z * forward - ahead.x * sideways) * speed,
        };
        const share = 1 - Math.exp(-RESPONSE * seconds);
        this.velocity = {
            x: this.velocity.x + (wanted.x - this.velocity.x) * share,
            z: this.velocity.z + (wanted.z - this.velocity.z) * share,
        };
        return { x: this.velocity.x * seconds, z: this.velocity.z * seconds };
    }
}

/** Takes somebody along a route, slower as they arrive. Returns where they are then, and what is left of it. */
export function followRoute(
    from: FlatVector,
    route: readonly FlatVector[],
    seconds: number,
): { readonly at: FlatVector; readonly route: readonly FlatVector[] } {
    let [at, rest, left] = [from, route, seconds];
    while (left > 1e-9 && rest.length > 0) {
        const [next] = rest;
        const [x, z] = [next.x - at.x, next.z - at.z];
        const distance = Math.hypot(x, z);
        const speed =
            rest.length > 1
                ? TABLE_WALK_SPEED
                : Math.min(TABLE_WALK_SPEED, SLOWEST_ARRIVAL + distance * ARRIVAL_SLOWING);
        if (distance <= Math.max(ARRIVED, speed * left)) {
            at = next;
            rest = rest.slice(1);
            left -= distance / speed;
            continue;
        }
        const share = (speed * left) / distance;
        at = { x: at.x + x * share, z: at.z + z * share };
        left = 0;
    }
    return { at, route: rest };
}
