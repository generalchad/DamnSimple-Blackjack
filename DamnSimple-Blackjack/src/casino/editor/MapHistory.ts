import { CasinoMap } from "../floor/CasinoMap";

/** One change to a map, and the map as it was after it. */
interface Step {
    /** What was done, such as `Move Blackjack`. */
    readonly label: string;
    readonly map: CasinoMap;
    /** Changes in a row with the same key count as one. Null for a change that stands alone. */
    readonly mergeKey: string | null;
}

/** Every change since the editor opened. A map never changes in place, so each step can keep the whole of it. */
export class MapHistory {
    private readonly steps: Step[];
    private current = 0;

    constructor(map: CasinoMap) {
        this.steps = [{ label: "Open", map, mergeKey: null }];
    }

    public get map(): CasinoMap {
        return this.steps[this.current].map;
    }

    /** What undo would take back, or null if there is nothing. */
    public get undoLabel(): string | null {
        return this.current > 0 ? this.steps[this.current].label : null;
    }

    /** What redo would do again, or null if there is nothing. */
    public get redoLabel(): string | null {
        return this.steps[this.current + 1]?.label ?? null;
    }

    /** Adds a change after the current one. Whatever was undone is gone. */
    public add(label: string, map: CasinoMap, mergeKey: string | null = null): void {
        const isMore = mergeKey !== null && this.steps[this.current].mergeKey === mergeKey;
        this.current += isMore ? 0 : 1;
        this.steps.splice(this.current, Number.POSITIVE_INFINITY, { label, map, mergeKey });
    }

    /** Makes the next change a step of its own, whatever its key. */
    public endMerging(): void {
        this.steps[this.current] = { ...this.steps[this.current], mergeKey: null };
    }

    public undo(): void {
        this.current = Math.max(0, this.current - 1);
        this.endMerging();
    }

    public redo(): void {
        this.current = Math.min(this.steps.length - 1, this.current + 1);
        this.endMerging();
    }
}
