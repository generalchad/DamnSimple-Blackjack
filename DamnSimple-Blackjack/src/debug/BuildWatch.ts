export interface BuildWatchSetup {
    /** The build that this page runs. */
    readonly ownId: string;
    /** Reads the newest build, or an empty text while there is none. */
    readonly readNewestId: () => Promise<string>;
    readonly onStale: () => void;
}

/** Finds out whether the page still runs the newest build. */
export class BuildWatch {
    private isStale = false;

    constructor(private readonly setup: BuildWatchSetup) {}

    /** Asks once. A server that does not answer says nothing about the page. */
    public async check(): Promise<void> {
        const { ownId, readNewestId, onStale } = this.setup;
        if (this.isStale) {
            return;
        }
        const newestId = await readNewestId().catch(() => "");
        // Another check may have found out in the meantime.
        if (newestId !== "" && newestId !== ownId && !this.isStale) {
            this.isStale = true;
            onStale();
        }
    }
}
