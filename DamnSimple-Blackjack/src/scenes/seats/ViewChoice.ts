import { KeyValueStorage } from "../../core/storage/KeyValueStorage";

const KEY = "tableView";
/** On a screen with a shorter side than this, in CSS pixels, cards at the far end of a table are hard to read. */
const SMALL_SCREEN = 500;

/** Whether players see tables from above or with their own eyes. The page remembers what they chose. */
export class ViewChoice {
    private choice: boolean | null;

    constructor(
        private readonly screen: () => { readonly width: number; readonly height: number } = () => ({
            width: window.innerWidth,
            height: window.innerHeight,
        }),
        private readonly storage = new KeyValueStorage("dsCasino_"),
    ) {
        const saved = this.storage.getString(KEY);
        this.choice = saved === "above" ? true : saved === "own" ? false : null;
    }

    public get isAbove(): boolean {
        const { width, height } = this.screen();
        return this.choice ?? Math.min(width, height) < SMALL_SCREEN;
    }

    public change(): void {
        this.choice = !this.isAbove;
        this.storage.setString(KEY, this.choice ? "above" : "own");
    }
}
