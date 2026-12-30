import { headingVector } from "../../casino/floor/FloorGeometry";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import { gatherSpeed } from "../../casino/floor/Momentum";
import { KeyWalk, RouteWalk, Steps } from "../figures/KeyWalk";
import { Posture, turnTo } from "./CueBody";
import { minus } from "./CueStance";
import { awayFrom, routeRound, standNear, TableEdge, walkBy, walkRound } from "./TableWalk";

const CIRCLE_SPEED = 1.15;
const TURN_SPEED = 1.7;
const STEERING_SPEED = 4.2;
/** How quickly the head turns to the ball, as a share of the difference each second. */
const TURN_RESPONSE = 6.6;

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
    private readonly route = new RouteWalk();
    /** Whether the walk ends looking at the ball. */
    private isWalkingToBall = false;
    private readonly keyWalk = new KeyWalk();
    private circling = 0;
    /** How fast they circle the table, in metres a second to the right. */
    private drift = 0;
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
        return this.route.isWalking;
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
        this.keyWalk.stop();
        this.circling = 0;
        const route = routeRound(this.edge, this.at, place);
        this.isWalkingToBall = isToBall;
        if (this.isInstant()) {
            this.route.stop();
            this.at = route.at(-1)!;
        } else {
            this.route.setOff(route);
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
        this.drift = 0;
        this.route.stop();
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
        this.keyWalk.stop();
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
    public step(seconds: number, steps: Steps, ball: FlatVector | null): void {
        const { forward, sideways, turn } = steps;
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
        if (this.isWalking) {
            this.at = this.route.step(this.at, seconds);
        } else if (this.circling !== 0 || this.drift !== 0) {
            const wanted = { x: this.circling * CIRCLE_SPEED, z: 0 };
            this.drift = gatherSpeed({ x: this.drift, z: 0 }, wanted, seconds).x;
            this.at = walkRound(this.edge, this.at, this.drift * seconds);
        } else {
            this.at = walkBy(this.edge, this.at, this.keyWalk.step(seconds, this.facing, steps));
        }
        if (this.isWalkingToBall || this.circling !== 0) {
            this.faceBall(seconds, ball ?? { x: 0, z: 0 });
        }
        this.held = this.canLayCue(ball) ? "ready" : "carry";
    }

    private faceBall(seconds: number, ball: FlatVector): void {
        const way = minus(ball, this.at);
        const limit = STEERING_SPEED * seconds;
        const turn = turnTo(this.facing, headingOf(way));
        const { near, slope } = PITCH.atBall;
        const tilt = Math.max(0.2, near - slope * Math.hypot(way.x, way.z)) - this.tilt;
        const share = 1 - Math.exp(-TURN_RESPONSE * seconds);
        this.facing += this.isInstant() ? turn : clamp(turn * share * 1.5, -limit, limit);
        this.tilt += this.isInstant() ? tilt : tilt * share;
        if (!this.isWalking && this.circling === 0 && Math.abs(turn) < 0.002 && Math.abs(tilt) < 0.01) {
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
