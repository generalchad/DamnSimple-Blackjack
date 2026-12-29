/** A cue that is pushed this fast, in whole pulls each second, makes the hardest shot. */
const HARDEST_PUSH = 9;
/** A slower push only touches the ball, as players do to get ready. */
const SLOWEST_PUSH = 0.12;
/** Spreads the soft shots out over most of the range, because those are the ones that need care. */
const SOFTNESS = 0.6;
/** The shortest way back that counts as a stroke, as a share of a whole pull. */
const SHORTEST_PULL = 0.05;
/** A short way back cannot make a hard shot. This much of a pull allows any. */
const PULL_FOR_ALL = 0.45;
const LEAST_LIMIT = 0.3;
/** The push is measured over this long before the ball is hit. */
const MEASURED_MS = 90;

interface Sample {
    readonly pull: number;
    readonly timeMs: number;
}

/** Follows a hand that pulls the cue back and pushes it through, and works out how hard it hits. */
export class CueStroke {
    private start = 0;
    private farthest = 0;
    private samples: Sample[] = [];
    private wholePull = 1;

    /**
     * @param y How far down the hand is, in any unit.
     * @param wholePull How far down a whole pull takes it.
     */
    public begin(y: number, wholePull: number, timeMs: number): void {
        this.start = y;
        this.wholePull = wholePull;
        this.farthest = 0;
        this.samples = [{ pull: 0, timeMs }];
    }

    /** How far back the cue is, from 0 to 1. */
    public get pull(): number {
        return Math.min(1, Math.max(0, this.samples.at(-1)?.pull ?? 0));
    }

    /** Moves the hand. Returns the power of the shot, from 1 to 100, once the cue meets the ball, or null until then. */
    public follow(y: number, timeMs: number): number | null {
        const pull = (y - this.start) / this.wholePull;
        const hasPulled = this.farthest >= SHORTEST_PULL;
        this.samples.push({ pull, timeMs });
        // The last one before that time stays, for a push so quick that it is all in one step.
        this.samples = this.samples.filter(
            (_, index, all) => index === all.length - 1 || timeMs - all[index + 1].timeMs <= MEASURED_MS,
        );
        if (pull > 0) {
            this.farthest = Math.max(this.farthest, pull);
            return null;
        }
        const power = hasPulled ? this.powerOfPush() : null;
        if (power === null) {
            // Not a stroke, so the next one starts from here.
            this.begin(y, this.wholePull, timeMs);
        }
        return power;
    }

    private powerOfPush(): number | null {
        const end = this.samples.at(-1)!;
        const recent = this.samples.filter(({ timeMs }) => end.timeMs - timeMs <= MEASURED_MS);
        // Only the way forward counts, from where the hand turned round.
        const [first, ...later] = recent.length > 1 ? recent : this.samples;
        const turn = later.reduce((back, sample) => (sample.pull >= back.pull ? sample : back), first);
        // A hand that rests sends nothing, so most of a long time before a single step was no push at all.
        const seconds = Math.min(MEASURED_MS, Math.max(1, end.timeMs - turn.timeMs)) / 1000;
        const speed = (turn.pull - end.pull) / seconds;
        if (speed < SLOWEST_PUSH) {
            return null;
        }
        const limit = Math.min(1, LEAST_LIMIT + ((1 - LEAST_LIMIT) * this.farthest) / PULL_FOR_ALL);
        const share = Math.min(limit, Math.min(1, speed / HARDEST_PUSH) ** SOFTNESS);
        return Math.max(1, Math.round(share * 100));
    }
}
