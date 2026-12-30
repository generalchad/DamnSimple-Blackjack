/** Shown a little late, so that there is mostly a later pose to move towards. */
const DELAY_MS = 320;

/** What somebody else at the table was last seen to do, which comes a few times a second and is shown smoothly. */
export class BodyTrail<Body> {
    private seen: { readonly body: Body; readonly timeMs: number }[] = [];

    /** @param blend Gives a body on its way from one to another. */
    constructor(private readonly blend: (from: Body, to: Body, share: number) => Body) {}

    public add(body: Body, timeMs: number): void {
        const last = this.seen.at(-1);
        // Someone who stood still sends nothing for a while, and must not seem to creep all that time.
        if (last !== undefined && timeMs - last.timeMs > DELAY_MS) {
            this.seen.push({ body: last.body, timeMs: timeMs - DELAY_MS });
        }
        this.seen.push({ body, timeMs });
    }

    /** What to show now, or null for somebody who has not been seen yet. */
    public at(timeMs: number): Body | null {
        const shownMs = timeMs - DELAY_MS;
        while (this.seen.length > 1 && this.seen[1].timeMs <= shownMs) {
            this.seen.shift();
        }
        const [from, to] = this.seen;
        if (from === undefined || to === undefined || shownMs <= from.timeMs) {
            return from?.body ?? null;
        }
        return this.blend(from.body, to.body, (shownMs - from.timeMs) / (to.timeMs - from.timeMs));
    }
}
