import { headingVector } from "../../casino/floor/FloorGeometry";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import { Posture, turnTo } from "./CueBody";
import { minus } from "./CueStance";
import { awayFrom, routeRound, standNear, TableEdge, walkBy, walkRound } from "./TableWalk";

/** What the held keys ask for, each from -1 to 1. Forward, right and clockwise are positive. */
export interface Steps {
    readonly forward: number;
    readonly sideways: number;
    readonly turn: number;
}

/** Metres and radians each second. People walk slower round a table than across a casino. */
const WALK_SPEED = 1.9;
const CIRCLE_SPEED = 1.15;
const TURN_SPEED = 1.7;
const STEERING_SPEED = 4.2;
/** How quickly a walk starts and stops, as a share of the difference each second. */
const RESPONSE = 11;
const ARRIVED = 0.004;
const SLOWEST_ARRIVAL = 0.35;
const ARRIVAL_SLOWING = 4.5;

/** The cue goes on the table this near to it, for a player who looks this straight at the ball. */
const LAYING_GAP = 0.8;
const LAYING_ANGLE = { start: 0.5, end: 0.8 };
/** How far to either side a player who is down can turn the cue. */
export const WIDEST_AIM = (20 * Math.PI) / 180;
const PITCH = { up: -0.45, down: 1.15, atBall: { near: 0.9, slope: 0.32 } };
const MOST_LIFT = 1;

/** Where the player stands and looks, and how they hold the cue. It knows nothing of the game or of the drawing. */
export class CuePlayer {
    private at: FlatVector;
    private facing: number;
    private tilt = 0.45;
    private held: Posture = "carry";
    private route: readonly FlatVector[] = [];
    /** Whether the walk ends looking at the ball. */
    private isWalkingToBall = false;
    private velocity: FlatVector = { x: 0, z: 0 };
    private circling = 0;
    /** The middle of the arc that a player who is down can turn the cue in. */
    private straight = 0;
    private raised = 0.3;

    constructor(
        private edge: TableEdge,
        place: FlatVector,
        private readonly isInstant: () => boolean = () => false,
    ) {
        this.at = standNear(edge, place);
        this.facing = headingOf(minus({ x: 0, z: 0 }, this.at));
    }

    public get place(): FlatVector {
        return this.at;
    }

    public get heading(): number {
        return this.facing;
    }

    /** How far down the player looks, in radians. */
    public get pitch(): number {
        return this.tilt;
    }

    public get posture(): Posture {
        return this.held;
    }

    /** How high the eyes of a player who is down are above the cue, from 0 to 1. */
    public get lift(): number {
        return this.raised;
    }

    /** The way the cue points. */
    public get way(): FlatVector {
        return headingVector(this.facing);
    }

    public get isWalking(): boolean {
        return this.route.length > 0;
    }

    /** Moves the player off a table that is larger than the last one. */
    public useTable(edge: TableEdge): void {
        this.edge = edge;
        this.at = standNear(edge, this.at);
        this.stop();
    }

    /** Puts the player somewhere, looking at the table. */
    public standAt(place: FlatVector): void {
        this.stop();
        this.standUp();
        this.at = standNear(this.edge, place);
        this.facing = headingOf(minus({ x: 0, z: 0 }, this.at));
    }

    /** Looks to the ball again, or to the middle of the table while it is not their shot. */
    public watch(): void {
        this.isWalkingToBall = true;
    }

    public walkTo(place: FlatVector, isToBall: boolean): void {
        this.standUp();
        this.velocity = { x: 0, z: 0 };
        this.circling = 0;
        this.route = routeRound(this.edge, this.at, place);
        this.isWalkingToBall = isToBall;
        if (this.isInstant()) {
            this.at = this.route.at(-1)!;
            this.route = [];
        }
    }

    /** Circles the table with the eyes on the ball: 1 to the right, -1 to the left, 0 to stop. */
    public circle(way: number): void {
        this.circling = way;
        if (way !== 0) {
            this.standUp();
            this.stop();
        }
    }

    private stop(): void {
        this.route = [];
        this.isWalkingToBall = false;
    }

    public look(turn: number, tilt: number): void {
        this.isWalkingToBall = false;
        this.facing += turn;
        this.tilt = clamp(this.tilt + tilt, PITCH.up, PITCH.down);
    }

    /** Goes down over the cue, which points at the ball from where the player stands. */
    public leanIn(ball: FlatVector): void {
        this.stop();
        this.circling = 0;
        this.velocity = { x: 0, z: 0 };
        this.facing = headingOf(minus(ball, this.at));
        this.straight = this.facing;
        this.held = "down";
    }

    public standUp(): void {
        if (this.held === "down") {
            this.held = "carry";
        }
    }

    /** Turns the cue of a player who is down, as far as the arc allows. */
    public turnAim(turn: number): void {
        const off = clamp(turnTo(this.straight, this.facing) + turn, -WIDEST_AIM, WIDEST_AIM);
        this.facing = this.straight + off;
    }

    /** Raises or lowers the eyes of a player who is down. */
    public raise(share: number): void {
        this.raised = clamp(this.raised + share, 0, MOST_LIFT);
    }

    /** Moves a player who is down to where the cue points at the ball from, after the aim or the ball has moved. */
    public settleAt(place: FlatVector): void {
        this.at = place;
    }

    /** @param ball The ball that the player is about to hit, or null when it is not their shot. */
    public step(seconds: number, { forward, sideways, turn }: Steps, ball: FlatVector | null): void {
        if (this.held === "down") {
            if (forward !== 0 || sideways !== 0 || turn !== 0) {
                this.standUp();
            }
            return;
        }
        if (turn !== 0) {
            this.look(turn * TURN_SPEED * seconds, 0);
        }
        if (forward !== 0 || sideways !== 0) {
            this.stop();
        }
        if (this.route.length > 0) {
            this.followRoute(seconds);
        } else if (this.circling !== 0) {
            this.at = walkRound(this.edge, this.at, this.circling * CIRCLE_SPEED * seconds);
        } else {
            this.walkByKeys(seconds, forward, sideways);
        }
        if (this.isWalkingToBall || this.circling !== 0) {
            this.faceBall(seconds, ball ?? { x: 0, z: 0 });
        }
        this.held = this.canLayCue(ball) ? "ready" : "carry";
    }

    private walkByKeys(seconds: number, forward: number, sideways: number): void {
        const ahead = this.way;
        const speed = WALK_SPEED / Math.max(1, Math.hypot(forward, sideways));
        const wanted = {
            x: (ahead.x * forward + ahead.z * sideways) * speed,
            z: (ahead.z * forward - ahead.x * sideways) * speed,
        };
        const share = 1 - Math.exp(-RESPONSE * seconds);
        this.velocity = {
            x: this.velocity.x + (wanted.x - this.velocity.x) * share,
            z: this.velocity.z + (wanted.z - this.velocity.z) * share,
        };
        this.at = walkBy(this.edge, this.at, { x: this.velocity.x * seconds, z: this.velocity.z * seconds });
    }

    private followRoute(seconds: number): void {
        let left = seconds;
        while (left > 1e-9 && this.route.length > 0) {
            const way = minus(this.route[0], this.at);
            const distance = Math.hypot(way.x, way.z);
            const speed =
                this.route.length > 1 ? WALK_SPEED : Math.min(WALK_SPEED, SLOWEST_ARRIVAL + distance * ARRIVAL_SLOWING);
            if (distance <= Math.max(ARRIVED, speed * left)) {
                this.at = this.route[0];
                this.route = this.route.slice(1);
                left -= distance / speed;
                continue;
            }
            const share = (speed * left) / distance;
            this.at = { x: this.at.x + way.x * share, z: this.at.z + way.z * share };
            left = 0;
        }
    }

    private faceBall(seconds: number, ball: FlatVector): void {
        const way = minus(ball, this.at);
        const limit = STEERING_SPEED * seconds;
        const turn = turnTo(this.facing, headingOf(way));
        const { near, slope } = PITCH.atBall;
        const tilt = Math.max(0.2, near - slope * Math.hypot(way.x, way.z)) - this.tilt;
        const share = 1 - Math.exp(-RESPONSE * 0.6 * seconds);
        this.facing += this.isInstant() ? turn : clamp(turn * share * 1.5, -limit, limit);
        this.tilt += this.isInstant() ? tilt : tilt * share;
        if (this.route.length === 0 && this.circling === 0 && Math.abs(turn) < 0.002 && Math.abs(tilt) < 0.01) {
            this.isWalkingToBall = false;
        }
    }

    private canLayCue(ball: FlatVector | null): boolean {
        if (ball === null || awayFrom(this.edge, this.at).gap > LAYING_GAP) {
            return false;
        }
        const off = Math.abs(turnTo(this.facing, headingOf(minus(ball, this.at))));
        return off < (this.held === "ready" ? LAYING_ANGLE.end : LAYING_ANGLE.start);
    }
}

export function headingOf({ x, z }: FlatVector): number {
    return Math.atan2(x, z);
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(Math.max(value, min), max);
}
