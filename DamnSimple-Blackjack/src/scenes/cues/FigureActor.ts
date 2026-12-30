import { MANNEQUIN } from "../figures/Skeleton";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import { CueBody, Posture, turnTo } from "./CueBody";
import { headingOf } from "./CuePlayer";
import { minus, unitOf } from "./CueStance";
import type { FigureShot, FigureState } from "./FigurePose";

const LEANS: Readonly<Record<Posture, number>> = { carry: 0, ready: 1, down: 2 };
/** How quickly each part of a figure gets to where it should be, as a share of the difference each second. */
const LEAN_RESPONSE = 6.5;
const PLACE_RESPONSE = 15;
const HEADING_RESPONSE = 14;
const PACE_RESPONSE = 9;
/** In metres a second. */
const WALK = 1.3;
/** Down far enough to shoot, and near enough to where they shoot from, in metres. */
const DOWN = 1.88;
const IN_PLACE = 0.12;
/** Nobody runs faster than this, in metres a second, however far away they are from where they should be. */
const FASTEST = 4;
/** Leaning less than this, nobody can tell which shot it was for. */
const FORGOTTEN = 0.06;
/** A ball that moved farther than this is a new shot. */
const NEW_SHOT = 0.04;

/** Works out the shot that a body gets ready for. */
export type ShotReader = (ball: FlatVector, way: FlatVector, body: CueBody) => FigureShot;

/** Moves a figure smoothly to whatever its player does. */
export class FigureActor {
    private place: FlatVector | null = null;
    private heading = 0;
    private lean = 0;
    private pace = 0;
    private shot: FigureShot | null = null;
    public build = MANNEQUIN;
    /** How far they still have to go. */
    private distanceLeft = 0;

    constructor(
        private readonly cloth: number,
        private readonly isInstant: () => boolean = () => false,
    ) {}

    public get isDown(): boolean {
        return this.lean > DOWN && this.distanceLeft < IN_PLACE;
    }

    /** From 0 on their feet to 2 down over the cue. */
    public get leaning(): number {
        return this.lean;
    }

    /** @param ball The ball that they are about to hit, or null while they only stand there. */
    public step(seconds: number, body: CueBody, ball: FlatVector | null, readShot: ShotReader): FigureState {
        const isAtOnce = this.isInstant() || this.place === null;
        const share = (response: number): number => (isAtOnce ? 1 : 1 - Math.exp(-response * seconds));

        let wanted = ball === null ? 0 : LEANS[body.posture];
        if (ball !== null && wanted > 0) {
            const known = this.shot?.ball.position;
            const isNew = known !== undefined && Math.hypot(known.x - ball.x, known.z - ball.z) > NEW_SHOT;
            if (isNew && this.lean > FORGOTTEN && !isAtOnce) {
                // First up from the last shot, and then down for this one.
                wanted = 0;
            } else {
                const way =
                    body.posture === "down"
                        ? { x: Math.sin(body.heading), z: Math.cos(body.heading) }
                        : unitOf(minus(ball, body.place));
                this.shot = readShot(ball, way, body);
            }
        }
        this.lean += (wanted - this.lean) * share(LEAN_RESPONSE);
        if (wanted === 0 && this.lean < FORGOTTEN) {
            this.lean = 0;
            this.shot = null;
        }

        const isOver = wanted === LEANS.down && this.shot !== null;
        const goal = isOver ? this.shot!.stance.feet : body.place;
        const from = this.place ?? goal;
        const distance = Math.hypot(goal.x - from.x, goal.z - from.z);
        const farthest = isAtOnce || distance === 0 ? 1 : (FASTEST * seconds) / distance;
        const step = Math.min(farthest, share(PLACE_RESPONSE * (isOver ? 0.45 : 1)));
        this.distanceLeft = distance * (1 - step);
        const next = { x: from.x + (goal.x - from.x) * step, z: from.z + (goal.z - from.z) * step };
        const speed = seconds > 0 && !isAtOnce ? (distance * step) / seconds : 0;
        this.pace += (Math.min(1, speed / WALK) - this.pace) * share(PACE_RESPONSE);
        this.place = next;
        const heading = body.posture === "carry" || this.shot === null ? body.heading : headingOf(this.shot.way);
        this.heading += turnTo(this.heading, heading) * share(HEADING_RESPONSE);
        return {
            place: next,
            heading: this.heading,
            lean: this.lean,
            pace: this.pace,
            shot: this.shot,
            cloth: this.cloth,
            build: this.build,
        };
    }
}
