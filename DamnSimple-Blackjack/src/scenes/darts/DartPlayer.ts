import type { FlatVector } from "../../casino/motion/FlatSurface";
import { turnBetween } from "../../casino/floor/FloorGeometry";
import { followRoute, KeyWalk, Steps } from "../figures/KeyWalk";
import { BOARD_Z, headingTo, keepBehindLine, LINE_REACH, THROWING_Z, watchingHeading, watchingPlace } from "./DartPlan";

const TURN_SPEED = 1.7;
/** How quickly the eyes go where a walk takes them, as a share of the difference each second. */
const TURN_RESPONSE = 6;
const PITCH = { up: -0.8, down: 1.15, watching: 0.05 };
/** A player who walks up to the line takes their stand there if they look this straight at the board. */
const UP_TO_LINE = { gap: 0.03, angle: 0.6 };
const STEP_BACK = 0.7;
const BOARD: FlatVector = { x: 0, z: BOARD_Z };

/** Where a darts player stands and looks. It knows nothing of the match or of the drawing. */
export class DartPlayer {
    private at: FlatVector;
    private facing: number;
    private tilt = PITCH.watching;
    private isStanding = false;
    private route: readonly FlatVector[] = [];
    /** Where they look at the end of a walk, or null to leave their eyes alone. */
    private goal: ((from: FlatVector) => number) | null = null;
    /** Whether the walk ends at the line, ready to throw. */
    private isGoingToLine = false;
    private readonly keyWalk = new KeyWalk();

    constructor(
        private readonly seatIndex: number,
        private readonly isInstant: () => boolean = () => false,
    ) {
        this.at = watchingPlace(seatIndex);
        this.facing = watchingHeading(this.at);
    }

    public get place(): FlatVector {
        return this.at;
    }

    public get heading(): number {
        return this.facing;
    }

    /** How far down they look, in radians. */
    public get pitch(): number {
        return this.tilt;
    }

    /** Whether they stand at the line, ready to throw. */
    public get isAtLine(): boolean {
        return this.isStanding;
    }

    public get isWalking(): boolean {
        return this.route.length > 0;
    }

    /** Puts them somewhere at once. */
    public standAt(place: FlatVector, heading: number): void {
        this.leaveLine();
        this.stop();
        this.at = keepBehindLine(place);
        this.facing = heading;
    }

    public walkTo(place: FlatVector, goal: ((from: FlatVector) => number) | null = watchingHeading): void {
        this.leaveLine();
        this.setOff(keepBehindLine(place), goal);
    }

    private setOff(place: FlatVector, goal: ((from: FlatVector) => number) | null): void {
        this.keyWalk.stop();
        this.goal = goal;
        this.route = [place];
        if (this.isInstant()) {
            this.at = place;
            this.route = [];
            this.facing = goal?.(place) ?? this.facing;
        }
    }

    /** Walks to the nearest place at the line, and takes a stand there. */
    public walkToLine(): void {
        if (this.isStanding || this.isGoingToLine) {
            return;
        }
        const x = Math.min(LINE_REACH, Math.max(-LINE_REACH, this.at.x / 4));
        this.setOff({ x, z: THROWING_Z }, headingToBoard);
        this.isGoingToLine = true;
        this.arrive();
    }

    /** Walks to where they watch the others from. */
    public stepAside(): void {
        this.walkTo(watchingPlace(this.seatIndex));
    }

    public stepBack(): void {
        this.walkTo({ x: this.at.x, z: THROWING_Z + STEP_BACK }, headingToBoard);
    }

    private leaveLine(): void {
        this.isStanding = false;
        this.isGoingToLine = false;
    }

    private stop(): void {
        this.route = [];
        this.goal = null;
        this.isGoingToLine = false;
    }

    public look(turn: number, tilt: number): void {
        this.goal = null;
        this.facing += turn;
        this.tilt = Math.min(PITCH.down, Math.max(PITCH.up, this.tilt + tilt));
    }

    /** @param mayThrow Whether it is their turn, so that they may take a stand at the line. */
    public step(seconds: number, steps: Steps, mayThrow: boolean): void {
        if (this.isStanding) {
            this.stepAtLine(seconds, steps);
            return;
        }
        if (steps.turn !== 0) {
            this.look(steps.turn * TURN_SPEED * seconds, 0);
        }
        if (steps.forward !== 0 || steps.sideways !== 0) {
            this.stop();
        }
        if (this.isWalking) {
            const { at, route } = followRoute(this.at, this.route, seconds);
            this.at = at;
            this.route = route;
        } else {
            const { x, z } = this.keyWalk.step(seconds, this.facing, steps);
            this.at = keepBehindLine({ x: this.at.x + x, z: this.at.z + z });
        }
        this.turnToGoal(seconds);
        const isUpToLine =
            steps.forward > 0 &&
            this.at.z < THROWING_Z + UP_TO_LINE.gap &&
            Math.abs(this.at.x) < LINE_REACH &&
            Math.abs(turnBetween(this.facing, headingToBoard(this.at))) < UP_TO_LINE.angle;
        this.isGoingToLine ||= mayThrow && isUpToLine;
        this.arrive();
    }

    private arrive(): void {
        if (this.isGoingToLine && !this.isWalking) {
            this.stop();
            this.keyWalk.stop();
            this.isStanding = true;
            this.tilt = PITCH.watching;
            this.facing = headingToBoard(this.at);
        }
    }

    /** At the line, a player steps to either side to throw past a dart, or walks back. */
    private stepAtLine(seconds: number, steps: Steps): void {
        if (steps.forward < 0) {
            this.leaveLine();
            return;
        }
        const { x } = this.keyWalk.step(seconds, Math.PI, { ...steps, forward: 0, sideways: steps.sideways / 2 });
        this.at = { x: Math.min(LINE_REACH, Math.max(-LINE_REACH, this.at.x + x)), z: THROWING_Z };
        this.facing = headingToBoard(this.at);
    }

    private turnToGoal(seconds: number): void {
        if (this.goal === null) {
            return;
        }
        const turn = turnBetween(this.facing, this.goal(this.at));
        const share = this.isInstant() ? 1 : 1 - Math.exp(-TURN_RESPONSE * seconds);
        this.facing += turn * share;
        this.tilt += (PITCH.watching - this.tilt) * share;
        if (!this.isWalking && Math.abs(turn) < 0.002) {
            this.goal = null;
        }
    }
}

function headingToBoard(from: FlatVector): number {
    return headingTo(from, BOARD);
}
