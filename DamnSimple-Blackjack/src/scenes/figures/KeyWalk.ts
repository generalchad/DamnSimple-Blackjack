import { headingVector } from "../../casino/floor/FloorGeometry";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import { gatherPace, gatherSpeed } from "../../casino/floor/Momentum";

/** What the held keys ask for, each from -1 to 1. Forward, right and clockwise are positive. */
export interface Steps {
    readonly forward: number;
    readonly sideways: number;
    readonly turn: number;
    readonly isRunning: boolean;
}

/** Metres a second. People walk slower round a table than across a casino. */
export const TABLE_WALK_SPEED = 1.9;
const TABLE_RUN_SPEED = 3.2;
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
    public step(seconds: number, heading: number, { forward, sideways, isRunning }: Steps): FlatVector {
        const ahead = headingVector(heading);
        // Two keys at once walk no faster than one.
        const speed = (isRunning ? TABLE_RUN_SPEED : TABLE_WALK_SPEED) / Math.max(1, Math.hypot(forward, sideways));
        const wanted = {
            x: (ahead.x * forward + ahead.z * sideways) * speed,
            z: (ahead.z * forward - ahead.x * sideways) * speed,
        };
        this.velocity = gatherSpeed(this.velocity, wanted, seconds);
        return { x: this.velocity.x * seconds, z: this.velocity.z * seconds };
    }
}

/** Takes somebody along a route. They gather speed at its start, and slow down as they arrive. */
export class RouteWalk {
    private route: readonly FlatVector[] = [];
    private pace = 0;

    public get isWalking(): boolean {
        return this.route.length > 0;
    }

    public setOff(route: readonly FlatVector[]): void {
        this.route = route;
    }

    public stop(): void {
        this.route = [];
        this.pace = 0;
    }

    /** Returns where they are after this moment. */
    public step(from: FlatVector, seconds: number): FlatVector {
        let [at, left] = [from, seconds];
        while (left > 1e-9 && this.route.length > 0) {
            const [next, ...rest] = this.route;
            const [x, z] = [next.x - at.x, next.z - at.z];
            const distance = Math.hypot(x, z);
            const wanted =
                rest.length > 0
                    ? TABLE_WALK_SPEED
                    : Math.min(TABLE_WALK_SPEED, SLOWEST_ARRIVAL + distance * ARRIVAL_SLOWING);
            this.pace = gatherPace(this.pace, wanted, left);
            if (distance <= Math.max(ARRIVED, this.pace * left)) {
                at = next;
                this.route = rest;
                left -= distance / this.pace;
                continue;
            }
            const share = (this.pace * left) / distance;
            at = { x: at.x + x * share, z: at.z + z * share };
            left = 0;
        }
        if (this.route.length === 0) {
            this.pace = 0;
        }
        return at;
    }
}
