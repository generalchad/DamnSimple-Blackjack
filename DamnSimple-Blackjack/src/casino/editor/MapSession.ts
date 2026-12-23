import { CasinoMap, readCasinoMap } from "../floor/CasinoMap";
import { countBeside, hasPart, isSamePart, MapEdit, MapPart } from "./MapEdits";
import { MapHistory } from "./MapHistory";
import { writeCasinoMap } from "./MapWriter";

/** The map file as the dev server gave it. */
export interface MapFile {
    readonly text: string;
    /** Changes whenever the file does. */
    readonly tag: string;
}

/** Unsaved work, kept in the browser in case the page closes. */
export interface MapDraft {
    readonly text: string;
    /** The tag of the file that the work began from. */
    readonly tag: string;
}

/** Where a draft is kept. Null clears it. */
export interface DraftStore {
    read(): MapDraft | null;
    write(draft: MapDraft | null): void;
}

/** One sitting at the editor: the map, what is chosen, what can be undone, and what is not saved yet. */
export class MapSession {
    /** True if the session began with work that an earlier one had not saved. */
    public readonly isRestored: boolean;
    private readonly history: MapHistory;
    private readonly listeners: (() => void)[] = [];
    private file: MapFile;
    /** The map while something is being dragged, before it counts as a change. */
    private trial: CasinoMap | null = null;
    private chosen: MapPart | null = null;

    /** Throws an error that says what is wrong if the file cannot be read as a map. */
    constructor(
        file: MapFile,
        private readonly drafts: DraftStore,
    ) {
        this.history = new MapHistory(readMapText(file.text));
        this.file = { text: writeCasinoMap(this.history.map), tag: file.tag };
        const draft = drafts.read();
        const restored = draft === null ? null : tryReadMap(draft.text);
        this.isRestored = draft !== null && restored !== null && writeCasinoMap(restored) !== this.file.text;
        if (draft !== null && restored !== null && this.isRestored) {
            this.history.add("Bring back unsaved changes", restored);
            // The work began from this file, so saving over a newer one must still ask first.
            this.file = { ...this.file, tag: draft.tag };
        }
    }

    /** The map to show, which follows a drag. */
    public get map(): CasinoMap {
        return this.trial ?? this.history.map;
    }

    public get selection(): MapPart | null {
        return this.chosen;
    }

    public get undoLabel(): string | null {
        return this.history.undoLabel;
    }

    public get redoLabel(): string | null {
        return this.history.redoLabel;
    }

    /** What to write to the file. */
    public get text(): string {
        return writeCasinoMap(this.history.map);
    }

    /** The file that a save may replace. */
    public get fileTag(): string {
        return this.file.tag;
    }

    public get isUnsaved(): boolean {
        return this.text !== this.file.text;
    }

    public get isDragging(): boolean {
        return this.trial !== null;
    }

    /** Calls back after anything changes. */
    public onChange(listener: () => void): void {
        this.listeners.push(listener);
    }

    public select(part: MapPart | null): void {
        if (!isSamePart(part, this.chosen)) {
            this.chosen = part;
            this.history.endMerging();
            this.announce();
        }
    }

    /** Shows a map without making it a change yet, or the unchanged one again for null. */
    public tryOut(map: CasinoMap | null): void {
        this.trial = map;
        this.announce();
    }

    /** @param mergeKey Changes in a row with the same key are undone together. */
    public change(label: string, map: CasinoMap, mergeKey: string | null = null): void {
        this.trial = null;
        if (writeCasinoMap(map) !== this.text) {
            this.history.add(label, map, mergeKey);
        }
        this.settle();
    }

    /** Makes a change that also says what to choose after it. Returns false if there is nothing to do. */
    public apply(label: string, edit: MapEdit): boolean {
        if (edit === null) {
            return false;
        }
        this.chosen = edit.selection;
        this.change(label, edit.map);
        return true;
    }

    public undo(): void {
        this.step(() => this.history.undo());
    }

    public redo(): void {
        this.step(() => this.history.redo());
    }

    private step(go: () => void): void {
        const before = this.history.map;
        this.trial = null;
        go();
        // Its number would now mean another doorway, corner or side.
        if (this.chosen !== null && countBeside(before, this.chosen) !== countBeside(this.history.map, this.chosen)) {
            this.chosen = null;
        }
        this.settle();
    }

    /** Takes note that some text is now in the file. Changes made while it was being written stay unsaved. */
    public markSaved(text: string, tag: string): void {
        this.file = { text, tag };
        this.history.endMerging();
        this.settle();
    }

    /** Puts the file as it is now in place of the map. That can be undone too. */
    public useFile({ text, tag }: MapFile): void {
        const map = readMapText(text);
        this.file = { text: writeCasinoMap(map), tag };
        this.change("Open the changed file", map);
    }

    private settle(): void {
        if (this.chosen !== null && !hasPart(this.history.map, this.chosen)) {
            this.chosen = null;
        }
        this.drafts.write(this.isUnsaved ? { text: this.text, tag: this.file.tag } : null);
        this.announce();
    }

    private announce(): void {
        this.listeners.forEach((listener) => listener());
    }
}

function readMapText(text: string): CasinoMap {
    return readCasinoMap(JSON.parse(text));
}

/** A draft can be from a newer game than this one, or cut short, and must not keep the editor from opening. */
function tryReadMap(text: string): CasinoMap | null {
    try {
        return readMapText(text);
    } catch {
        return null;
    }
}
