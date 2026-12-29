/** How far a figure pulls back for the softest shot, and how much more for the hardest, as shares of a whole pull. */
const PULL = { least: 0.25, more: 0.75 };
/** Nobody waits longer than this for a figure that is still on its way. */
const LONGEST_WAIT = 2.2;
const BACK_SECONDS = 0.5;
const HOLD_SECONDS = 0.1;
const PUSH_SECONDS = { softest: 0.3, hardest: 0.08 };
/** The cue goes on through the place where the ball was. */
const FOLLOW = { pull: -0.4, seconds: 0.14 };
/** A player stays down for a moment, to see the ball off. */
const STAYS_DOWN_SECONDS = 0.7;

function smooth(share: number): number {
    const inside = Math.min(1, Math.max(0, share));
    return inside * inside * (3 - 2 * inside);
}

/** One shot of the cue, from getting ready to standing up again. */
export class CueStrike {
    private phase: "waiting" | "back" | "push" | "through" = "waiting";
    private seconds = 0;
    private readonly start: number;
    private shown: number;

    /**
     * @param power From 1 to 100.
     * @param pull How far the cue is pulled back already.
     * @param isAtBall Whether the player has pushed the cue to the ball already, by hand.
     */
    constructor(
        private readonly power: number,
        pull: number,
        isAtBall: boolean,
    ) {
        this.start = pull;
        this.shown = isAtBall ? 0 : pull;
        if (isAtBall) {
            this.phase = "through";
        }
    }

    /** How far the cue is pulled back. It is below 0 once the cue has gone through the ball. */
    public get pull(): number {
        return this.shown;
    }

    public get hasHit(): boolean {
        return this.phase === "through";
    }

    /** Whether the player may stand up. */
    public get isOver(): boolean {
        return this.hasHit && this.seconds >= STAYS_DOWN_SECONDS;
    }

    /** Seconds since the cue met the ball. */
    public get sinceHit(): number {
        return this.hasHit ? this.seconds : 0;
    }

    /** @param isDown Whether the figure is down over the cue. */
    public step(seconds: number, isDown: boolean): void {
        this.seconds += seconds;
        const farthest = Math.max(this.start, PULL.least + (PULL.more * this.power) / 100);
        if (this.phase === "waiting" && (isDown || this.seconds >= LONGEST_WAIT)) {
            this.enter("back", 0);
        }
        if (this.phase === "back") {
            // Somebody who has pulled back by hand has less of the way left.
            const share = this.seconds / (0.1 + BACK_SECONDS * (farthest - this.start));
            this.shown = this.start + (farthest - this.start) * smooth(share);
            if (share >= 1) {
                this.enter("push", this.seconds * (1 - 1 / share));
            }
        }
        if (this.phase === "push") {
            const { softest, hardest } = PUSH_SECONDS;
            const lasts = softest + ((hardest - softest) * this.power) / 100;
            const share = Math.max(0, this.seconds - HOLD_SECONDS) / lasts;
            // Ever faster until it meets the ball.
            this.shown = farthest * (1 - Math.min(1, share) ** 2);
            if (share >= 1) {
                this.enter("through", this.seconds - HOLD_SECONDS - lasts);
            }
        }
        if (this.phase === "through") {
            const share = Math.min(1, this.seconds / FOLLOW.seconds);
            this.shown = FOLLOW.pull * (1 - (1 - share) ** 2) * (0.35 + (0.65 * this.power) / 100);
        }
    }

    private enter(phase: "back" | "push" | "through", seconds: number): void {
        this.phase = phase;
        this.seconds = seconds;
    }
}
