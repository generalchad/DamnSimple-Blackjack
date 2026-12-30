import { moved, Point } from "./Space";

const STILL: Point = { x: 0, y: 0, z: 0 };

/** What a part of a body does that weighs something: it goes where it should, but not at once. */
export class Spring {
    private speed: Point = STILL;

    /**
     * @param stiffness How many radians of its swing it does each second.
     * @param damping 1 comes to rest without passing its goal. Less than that swings past it first.
     */
    constructor(
        public at: Point,
        private readonly stiffness: number,
        private readonly damping: number,
    ) {}

    /** @param push What else pulls at it, in metres a second for each second. Steps longer than 1/60 s are not stable. */
    public step(goal: Point, seconds: number, push: Point = STILL): Point {
        const pull = this.stiffness ** 2;
        const brake = 2 * this.damping * this.stiffness;
        this.speed = moved(
            this.speed,
            [goal, pull * seconds],
            [this.at, -pull * seconds],
            [this.speed, -brake * seconds],
            [push, seconds],
        );
        this.at = moved(this.at, [this.speed, seconds]);
        return this.at;
    }

    /** Puts it somewhere at rest. */
    public settle(at: Point): void {
        this.at = at;
        this.speed = STILL;
    }

    /** Whether it is about as good as still, and where it should be. */
    public isAtRest(goal: Point): boolean {
        const off = moved(this.at, [goal, -1]);
        return Math.hypot(off.x, off.y, off.z) < 2e-3 && Math.hypot(this.speed.x, this.speed.y, this.speed.z) < 1e-2;
    }
}
