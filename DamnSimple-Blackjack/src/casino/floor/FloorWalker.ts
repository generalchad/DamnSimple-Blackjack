import { gatherPace, gatherSpeed } from "./Momentum";
import { clamp, distanceBetween, FloorPoint, headingVector, turnBetween } from "./FloorGeometry";
import { FloorLayout } from "./FloorLayout";
import { moveOnFloor, walkToward } from "./FloorMovement";
import { findRoute } from "./FloorRoute";

/** Metres each second. */
export const WALK_SPEED = 2.3;
export const RUN_SPEED = 4.8;
/** For a walk to a chosen place, which nobody holds a key for: no farther than this it is a walk, and else a jog. */
const JOG = { speed: 3.3, from: 5 };
const SLOWEST_ARRIVAL = 0.5;
/** How sharply a walk slows as it arrives, as speed for each metre left. */
const ARRIVAL_SLOWING = 4;
/** Radians each second. */
const KEY_TURN_SPEED = 1.9;
const ROUTE_TURN_SPEED = 2.4;
/** How quickly the head goes up or down by itself, as a share of the difference each second. */
const NOD_RESPONSE = 6;
/** A step to somewhere this near does not turn the player round to face it. */
const MIN_TURNING_WALK = 1;
/** How far up or down a player can look, in radians. */
export const MAX_PITCH = 1.35;

/** What the held keys ask for, each from -1 to 1. Forward, right and clockwise are positive. */
export interface WalkInput {
    readonly forward: number;
    readonly sideways: number;
    readonly turn: number;
    readonly isRunning: boolean;
}

export interface Destination {
    readonly point: FloorPoint;
    /** The way to face on arrival. Without it the player keeps the way they walked. */
    readonly heading?: number;
    /** How far down to look there, in radians. Without it they keep looking as they do. */
    readonly pitch?: number;
    /** Whether they turn to `heading` at once, and go there sideways or backwards if need be. */
    readonly isFacingFirst?: boolean;
}

/** Where a player stands and looks, and how both change as they walk. */
export class FloorWalker {
    private place: FloorPoint;
    private facing: number;
    private tilt = 0;
    /** The corners still to walk to. The last is where the player is going. */
    private route: readonly FloorPoint[] = [];
    /** The heading to end on, or null to leave the player looking where they like. */
    private finalHeading: number | null = null;
    /** Where the head goes by itself, up and down, until the player looks elsewhere. */
    private finalPitch: number | null = null;
    /** Whether the walk turns the player's head. Looking round on the way takes that back. */
    private isSteering = false;
    /** Whether they face the final heading for the whole walk. */
    private isFacingFirst = false;
    private velocity: FloorPoint = { x: 0, z: 0 };
    /** How fast they go along a route, in metres each second. */
    private pace = 0;
    private routeSpeed = WALK_SPEED;

    /** @param isInstant True when a walk to a chosen place should be skipped, for players who asked for less motion. */
    constructor(
        private readonly layout: FloorLayout,
        private readonly isInstant: () => boolean = () => false,
    ) {
        this.place = layout.spawn.position;
        this.facing = layout.spawn.heading;
    }

    public get position(): FloorPoint {
        return this.place;
    }

    public get heading(): number {
        return this.facing;
    }

    /** How far down the player looks, in radians. */
    public get pitch(): number {
        return this.tilt;
    }

    /** Where the player is walking to, or null when they are not on their way anywhere. */
    public get target(): FloorPoint | null {
        return this.route.at(-1) ?? null;
    }

    /** Sets off for a place, or the nearest one to it where a player can stand. */
    public walkTo({ point, heading, pitch, isFacingFirst = false }: Destination): void {
        const route = findRoute(this.layout, this.place, point);
        const end = route.at(-1);
        if (end === undefined) {
            return;
        }
        this.pace = Math.max(this.pace, Math.hypot(this.velocity.x, this.velocity.z));
        this.velocity = { x: 0, z: 0 };
        if (this.isInstant()) {
            this.stop();
            this.place = end;
            this.facing = heading ?? this.facing;
            this.tilt = pitch ?? this.tilt;
            return;
        }
        this.route = route;
        this.routeSpeed = lengthThrough([this.place, ...route]) > JOG.from ? JOG.speed : WALK_SPEED;
        this.finalHeading = heading ?? null;
        this.finalPitch = pitch ?? null;
        this.isFacingFirst = isFacingFirst;
        this.isSteering =
            heading !== undefined || route.length > 1 || distanceBetween(this.place, end) >= MIN_TURNING_WALK;
    }

    /** Puts the player somewhere at once, looking straight ahead. */
    public standAt(point: FloorPoint, heading: number): void {
        this.stop();
        this.velocity = { x: 0, z: 0 };
        this.place = point;
        this.facing = heading;
        this.tilt = 0;
        this.finalPitch = null;
    }

    public stop(): void {
        this.pace = 0;
        this.route = [];
        this.finalHeading = null;
        this.isSteering = false;
    }

    /** Turns the player's head. A walk under way carries on without steering it. */
    public look(turn: number, tilt: number): void {
        this.isSteering = false;
        this.finalHeading = null;
        this.finalPitch = null;
        this.facing += turn;
        this.tilt = clamp(this.tilt + tilt, -MAX_PITCH, MAX_PITCH);
    }

    /** Moves on by a moment. Walking by key gives up any walk to a chosen place. */
    public step(seconds: number, { forward, sideways, turn, isRunning }: WalkInput): void {
        if (turn !== 0) {
            this.look(turn * KEY_TURN_SPEED * seconds, 0);
        }
        if (forward !== 0 || sideways !== 0) {
            this.finalPitch = null;
            this.stop();
        }
        if (this.route.length > 0) {
            this.followRoute(seconds);
        } else {
            this.moveByKeys(seconds, forward, sideways, isRunning ? RUN_SPEED : WALK_SPEED);
        }
        this.steer(seconds);
        if (this.finalPitch !== null) {
            this.tilt += (this.finalPitch - this.tilt) * (1 - Math.exp(-NOD_RESPONSE * seconds));
        }
    }

    private moveByKeys(seconds: number, forward: number, sideways: number, fastest: number): void {
        const ahead = headingVector(this.facing);
        // Two keys at once walk no faster than one.
        const speed = fastest / Math.max(1, Math.hypot(forward, sideways));
        const wanted = {
            x: (ahead.x * forward + ahead.z * sideways) * speed,
            z: (ahead.z * forward - ahead.x * sideways) * speed,
        };
        this.velocity = gatherSpeed(this.velocity, wanted, seconds);
        if (this.velocity.x === 0 && this.velocity.z === 0) {
            return;
        }
        this.place = moveOnFloor(this.layout, this.place, {
            x: this.velocity.x * seconds,
            z: this.velocity.z * seconds,
        });
    }

    private followRoute(seconds: number): void {
        const toCorner = distanceBetween(this.place, this.route[0]);
        const wanted =
            this.route.length > 1
                ? this.routeSpeed
                : Math.min(this.routeSpeed, SLOWEST_ARRIVAL + toCorner * ARRIVAL_SLOWING);
        this.pace = gatherPace(this.pace, wanted, seconds);
        let left = this.pace * seconds;
        while (left > 0 && this.route.length > 0) {
            const leg = distanceBetween(this.place, this.route[0]);
            const { position, status } = walkToward(this.layout, this.place, this.route[0], left);
            this.place = position;
            if (status === "blocked") {
                this.stop();
            } else if (status === "arrived") {
                this.route = this.route.slice(1);
            }
            left = status === "arrived" ? left - leg : 0;
        }
    }

    /** Turns toward the next corner, then toward the heading the walk ends on, or toward that one all the way. */
    private steer(seconds: number): void {
        if (!this.isSteering) {
            return;
        }
        const [corner] = this.route;
        const goal =
            corner === undefined || this.isFacingFirst
                ? this.finalHeading
                : Math.atan2(corner.x - this.place.x, corner.z - this.place.z);
        const turn = goal === null ? 0 : turnBetween(this.facing, goal);
        const limit = ROUTE_TURN_SPEED * seconds;
        this.facing += clamp(turn, -limit, limit);
        if (corner === undefined && Math.abs(turn) <= limit) {
            this.stop();
        }
    }
}

function lengthThrough(corners: readonly FloorPoint[]): number {
    return corners.slice(1).reduce((sum, corner, index) => sum + distanceBetween(corners[index], corner), 0);
}
