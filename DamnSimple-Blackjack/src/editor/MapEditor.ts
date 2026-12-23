import { nameOf, stationIn } from "../casino/editor/MapEdits";
import { MapDraft, MapSession } from "../casino/editor/MapSession";
import { FloorPoint } from "../casino/floor/FloorGeometry";
import { KeyValueStorage } from "../core/storage/KeyValueStorage";
import { announce } from "../ui/Announcer";
import { hideLoadingSign } from "../ui/LoadingSign";
import { Logger } from "../utils/Logger";
import { CasinoView } from "./CasinoView";
import { button, choose, html } from "./EditorElements";
import { EDITOR_CLASS, EDITOR_CSS } from "./EditorStyles";
import { openMapFile, saveMapFile } from "./MapFileClient";
import { PlanPanel } from "./PlanPanel";

const DRAFT_KEY = "mapDraft";

/** The page for changing the casino by eye: a plan beside the casino as players see it. */
export class MapEditor {
    public readonly view: CasinoView;
    private readonly undoButton = button("Undo", () => this.session.undo());
    private readonly redoButton = button("Redo", () => this.session.redo());
    private readonly saveButton = button("Save", () => void this.save(), { class: "primary", title: "Ctrl+S" });
    private readonly walkButton = button("Walk", () => this.setMode("walk"));
    private readonly flyButton = button("Fly", () => this.setMode("fly"));
    private readonly findButton = button("Go to It", () => this.visitChosen());
    private readonly chosen = html("span", { class: "chosen", role: "status" });
    private readonly status = html("span", { class: "status", role: "status" });
    private isSaving = false;
    /** True while there is work here that an earlier visit left unsaved. */
    private hasOldWork: boolean;
    /** What went wrong last, until something changes. */
    private problem: string | null = null;

    constructor(
        canvas: HTMLCanvasElement,
        public readonly session: MapSession,
    ) {
        this.hasOldWork = session.isRestored;
        document.head.append(html("style", {}, EDITOR_CSS));
        document.title = "Casino Map Editor";
        canvas.setAttribute("aria-label", "The casino in 3D");
        canvas.removeAttribute("aria-describedby");

        const plan = new PlanPanel(session, (place) => this.view.goTo(place));
        const page = html(
            "main",
            { class: EDITOR_CLASS },
            html(
                "header",
                {},
                html("h1", {}, "Casino Map Editor"),
                html("div", { class: "group" }, this.undoButton, this.redoButton),
                html(
                    "div",
                    { class: "group", role: "group", "aria-label": "Move by" },
                    this.walkButton,
                    this.flyButton,
                ),
                this.saveButton,
            ),
            plan.element,
            html("section", { class: "pane", "aria-label": "3D view" }, canvas),
            html("footer", {}, this.chosen, this.findButton, this.status),
        );
        document.body.prepend(page);
        this.view = new CasinoView(canvas, session, (view) => plan.showEyes(view));
        this.setMode("walk");

        session.onChange(() => {
            this.problem = null;
            this.update();
        });
        this.update();
        window.addEventListener("keydown", (event) => this.onKey(event));
        if (session.isRestored) {
            announce("Brought back changes that were not saved. Undo returns to the file.");
        }
    }

    private setMode(mode: "walk" | "fly"): void {
        this.view.setMode(mode);
        this.walkButton.setAttribute("aria-pressed", String(mode === "walk"));
        this.flyButton.setAttribute("aria-pressed", String(mode === "fly"));
    }

    private visitChosen(): void {
        const { selection } = this.session;
        if (selection !== null) {
            this.view.visit(selection);
        }
    }

    private update(): void {
        const { map, selection, undoLabel, redoLabel, isUnsaved } = this.session;
        labelStep(this.undoButton, "Undo", undoLabel, "Ctrl+Z");
        labelStep(this.redoButton, "Redo", redoLabel, "Ctrl+Y");
        this.saveButton.disabled = !isUnsaved || this.isSaving;
        this.findButton.hidden = selection === null;
        const station = stationIn(map, selection);
        const place = station === null ? "" : `, ${describePlace(station)}`;
        this.chosen.textContent =
            selection === null ? "Click a room or a table to choose it." : `${nameOf(map, selection)}${place}`;
        this.status.classList.toggle("problem", this.problem !== null);
        this.status.textContent = this.problem ?? this.describeWork(isUnsaved);
    }

    private describeWork(isUnsaved: boolean): string {
        if (this.isSaving) {
            return "Saving…";
        }
        if (!isUnsaved) {
            return "Everything is saved.";
        }
        return this.hasOldWork
            ? "Unsaved changes, some from last time. This browser keeps them."
            : "Unsaved changes. This browser keeps them.";
    }

    /** Works whichever view has the focus. */
    private onKey(event: KeyboardEvent): void {
        if (!(event.ctrlKey || event.metaKey) || event.altKey) {
            return;
        }
        const key = event.key.toLowerCase();
        if (key === "s") {
            void this.save();
        } else if (key === "y" || (key === "z" && event.shiftKey)) {
            this.session.redo();
        } else if (key === "z") {
            this.session.undo();
        } else {
            return;
        }
        event.preventDefault();
    }

    private async save(): Promise<void> {
        if (this.isSaving || !this.session.isUnsaved) {
            return;
        }
        this.isSaving = true;
        this.update();
        try {
            await this.replaceFile(this.session.text, this.session.fileTag);
        } finally {
            this.isSaving = false;
            this.update();
        }
    }

    /** @param tag The file that may be replaced. If it is not the one there now, the person decides. */
    private async replaceFile(text: string, tag: string): Promise<void> {
        const result = await saveMapFile(text, tag);
        if (result.kind === "saved") {
            this.hasOldWork = false;
            this.session.markSaved(text, result.tag);
        } else if (result.kind === "failed") {
            this.problem = `Not saved: ${result.reason} This browser keeps your changes.`;
        } else {
            const choice = await choose(
                "The map file changed",
                "Someone changed the casino's map file since you opened it, perhaps with Git or in another window. " +
                    "Saving now would throw their changes away.",
                [
                    { value: "stop", label: "Do Not Save" },
                    { value: "open", label: "Open Their Version" },
                    { value: "replace", label: "Replace It With Mine" },
                ],
            );
            if (choice === "open") {
                this.session.useFile(result.file);
            } else if (choice === "replace") {
                await this.replaceFile(text, result.file.tag);
            }
        }
    }
}

function labelStep(element: HTMLButtonElement, verb: string, label: string | null, keys: string): void {
    element.disabled = label === null;
    element.title = label === null ? keys : `${verb}: ${label} (${keys})`;
}

function describePlace({ x, z }: FloorPoint): string {
    const metres = (length: number, over: string, under: string): string =>
        `${Math.abs(length).toFixed(2)} m ${length < 0 ? under : over}`;
    return `${metres(x, "east", "west")}, ${metres(z, "north", "south")}`;
}

/** Keeps unsaved work in this browser. A browser without storage, or with none left, only loses the safety net. */
function createDraftStore() {
    const storage = new KeyValueStorage("dsCasino_");
    return {
        read: () => storage.getJSON<MapDraft>(DRAFT_KEY),
        write: (draft: MapDraft | null) => {
            try {
                if (draft === null) {
                    storage.remove(DRAFT_KEY);
                } else {
                    storage.setJSON(DRAFT_KEY, draft);
                }
            } catch (error) {
                Logger.warn("[MapEditor] Could not keep a draft:", error);
            }
        },
    };
}

export async function openMapEditor(canvas: HTMLCanvasElement): Promise<MapEditor> {
    const editor = new MapEditor(canvas, new MapSession(await openMapFile(), createDraftStore()));
    editor.view.scene.executeWhenReady(hideLoadingSign);
    return editor;
}
