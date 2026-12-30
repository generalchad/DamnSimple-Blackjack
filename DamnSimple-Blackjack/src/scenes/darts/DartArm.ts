/** What a throwing arm does, each from 0 to 1. */
export interface ArmState {
    /** How far the hand is drawn back to the face. */
    readonly draw: number;
    /** How far it has gone on towards the board. */
    readonly reach: number;
}

export const AIMING: ArmState = { draw: 0, reach: 0 };
/** While a finger holds the dart, the hand is drawn back a little, and the dart is still in sight. */
export const DRAWN: ArmState = { draw: 0.3, reach: 0 };

/** In seconds from the start of a whole throw. */
const DRAW = 0.32;
const PAUSE = 0.08;
const SWING = 0.12;
/** The hand lets go before the arm is straight. */
const RELEASE = DRAW + PAUSE + SWING * 0.7;
const STRAIGHT = DRAW + PAUSE + SWING;
const HOLD = 0.32;
const LOWER = 0.35;
const END = STRAIGHT + HOLD + LOWER;
/** Nobody waits longer than this for somebody to come to the line. */
const LONGEST_WAIT = 2.5;

function smooth(share: number): number {
    const inside = Math.min(1, Math.max(0, share));
    return inside * inside * (3 - 2 * inside);
}

/** The arm of somebody who throws a dart: back to the face, forward, and down again. */
export class DartArm {
    private seconds: number;
    private waited = 0;

    /** @param draw How far the hand is drawn back already. */
    constructor(private readonly draw = 0) {
        this.seconds = draw > 0 ? DRAW + PAUSE : 0;
    }

    /**
     * @param isReady Whether they stand at the line. The arm waits for that, but not for ever.
     * @param mayLetGo False while the hand has to keep the dart, however far it has swung.
     */
    public step(seconds: number, isReady: boolean, mayLetGo = true): void {
        this.waited += seconds;
        if (this.seconds > 0 || isReady || this.waited > LONGEST_WAIT) {
            const next = this.seconds + seconds;
            this.seconds = mayLetGo ? next : Math.min(next, RELEASE - 1e-6);
        }
    }

    public get hasLetGo(): boolean {
        return this.seconds >= RELEASE;
    }

    /** How long ago the hand let go. */
    public get sinceRelease(): number {
        return Math.max(0, this.seconds - RELEASE);
    }

    public get isOver(): boolean {
        return this.seconds >= END;
    }

    public get state(): ArmState {
        const { seconds } = this;
        const from = this.draw > 0 ? this.draw : 1;
        const swing = Math.min(1, Math.max(0, (seconds - DRAW - PAUSE) / SWING));
        const lowered = smooth((seconds - STRAIGHT - HOLD) / LOWER);
        return { draw: from * smooth(seconds / DRAW) * (1 - swing), reach: swing * (1 - lowered) };
    }
}
