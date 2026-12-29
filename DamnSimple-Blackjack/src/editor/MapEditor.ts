import { nameOf, stationIn } from "../casino/editor/MapEdits";
import { MapDraft, MapSession } from "../casino/editor/MapSession";
import { CHOOSE, MapTool } from "../casino/editor/MapTools";
import { FloorPoint } from "../casino/floor/FloorGeometry";
import { isStationKind, STATION_KINDS } from "../casino/floor/StationKinds";
import { KeyValueStorage } from "../core/storage/KeyValueStorage";
import { announce } from "../ui/Announcer";
import { hideLoadingSign } from "../ui/LoadingSign";
import { Logger } from "../utils/Logger";
import { CasinoView } from "./CasinoView";
import { button, choose, html } from "./EditorElements";
import { EDITOR_CLASS, EDITOR_CSS } from "./EditorStyles";
import { openMapFile, saveMapFile } from "./MapFileClient";
import { PartPanel } from "./PartPanel";
import { PlanPanel } from "./PlanPanel";
import { ProblemList } from "./ProblemList";
import { ToolBox } from "./ToolBox";

const DRAFT_KEY = "mapDraft";

/** The tools that have a button of their own, and what to do with each. Stations are picked from a list. */
const DRAWING_TOOLS = [
    { kind: "room", label: "Room", hint: "Drag from corner to corner on the plan, or click." },
    { kind: "round-room", label: "Round Room", hint: "Drag outwards from the middle on the plan, or click." },
    { kind: "nook", label: "Nook", hint: "Drag from corner to corner inside a room, or click in one." },
    { kind: "doorway", label: "Doorway", hint: "Click a wall between two rooms." },
] as const;
const STATION_HINT = "Click where it goes, on the plan or in 3D.";

/** The page for changing the casino by eye: a plan beside the casino as players see it. */
export class MapEditor {
    public readonly view: CasinoView;
    private readonly undoButton = button("Undo", () => this.session.undo());
    private readonly redoButton = button("Redo", () => this.session.redo());
    private readonly saveButton = button("Save", () => void this.save(), { class: "primary", title: "Ctrl+S" });
    private readonly walkButton = button("Walk", () => this.setMode("walk"));
    private readonly flyButton = button("Fly", () => this.setMode("fly"));
    private readonly findButton = button("Go to It", () => this.visitChosen());
    private readonly toolButtons = DRAWING_TOOLS.map(({ kind, label }) => ({
        kind,
        element: button(label, () => this.toggleTool({ kind })),
    }));
    private readonly stationPicker = html(
        "select",
        { "aria-label": "Add a table or machine" },
        html("option", { value: "" }, "Table or Machine…"),
        ...Object.entries(STATION_KINDS).map(([id, { name }]) => html("option", { value: id }, name)),
    );
    private readonly tools: ToolBox;
    private readonly part: PartPanel;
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

        const refuse = (reason: string): void => {
            this.problem = reason;
            this.update();
        };
        this.part = new PartPanel(session, refuse, () => plan.focus());
        const onOtherKey = (event: KeyboardEvent): boolean => this.onViewKey(event);
        this.tools = new ToolBox(
            session,
            () => {
                plan.showTool();
                this.problem = null;
                this.update();
            },
            refuse,
        );
        this.stationPicker.addEventListener("change", () => {
            const { value } = this.stationPicker;
            this.tools.take(isStationKind(value) ? { kind: "station", station: value } : CHOOSE);
        });
        const plan = new PlanPanel(session, this.tools, (place) => this.view.goTo(place), onOtherKey);
        const problems = new ProblemList(
            session,
            ({ place }) => {
                plan.goTo(place);
                this.view.lookAt(place);
            },
            (found) => plan.showProblems(found),
        );
        const details = html(
            "div",
            { class: "details" },
            html("div", { class: "chosen-row" }, this.chosen, this.findButton),
            this.part.element,
        );
        details.addEventListener("keydown", (event) => {
            // The keys for what is chosen work from its buttons too, but a field keeps its own.
            if (event.target instanceof HTMLButtonElement && this.onViewKey(event)) {
                event.preventDefault();
            }
        });
        const page = html(
            "main",
            { class: EDITOR_CLASS },
            html(
                "header",
                {},
                html("h1", {}, "Casino Map Editor"),
                html(
                    "div",
                    { class: "group", role: "group", "aria-label": "Add" },
                    ...this.toolButtons.map(({ element }) => element),
                    this.stationPicker,
                ),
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
            details,
            problems.element,
            html("footer", {}, this.status),
        );
        document.body.prepend(page);
        this.view = new CasinoView(canvas, session, this.tools, (view) => plan.showEyes(view), onOtherKey);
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

    /** Pressing the button of the tool in hand puts it away again. */
    private toggleTool(tool: MapTool): void {
        this.tools.take(this.tools.tool.kind === tool.kind ? CHOOSE : tool);
    }

    /** Keys that do the same in both views. Returns true if this was one of them. */
    private onViewKey(event: KeyboardEvent): boolean {
        if (event.key !== "Escape") {
            return this.part.press(event);
        }
        // One thing at a time: first the tool, then what is chosen.
        if (this.tools.isChoosing) {
            this.session.select(null);
        } else {
            this.tools.take(CHOOSE);
        }
        return true;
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
        this.chosen.textContent = this.hint ?? (selection === null ? null : `${nameOf(map, selection)}${place}`);
        this.toolButtons.forEach(({ kind, element }) =>
            element.setAttribute("aria-pressed", String(this.tools.tool.kind === kind)),
        );
        const { tool } = this.tools;
        this.stationPicker.value = tool.kind === "station" ? tool.station : "";
        this.status.classList.toggle("problem", this.problem !== null);
        this.status.textContent = this.problem ?? this.describeWork(isUnsaved);
    }

    /** What to do next, while a tool is in hand or nothing is chosen. */
    private get hint(): string | null {
        const { tool } = this.tools;
        if (tool.kind === "station") {
            return STATION_HINT;
        }
        const drawing = DRAWING_TOOLS.find(({ kind }) => kind === tool.kind);
        const isIdle = this.session.selection === null;
        return drawing?.hint ?? (isIdle ? "Click a room, a nook, a doorway or a table to choose it." : null);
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
            // A field takes over what was typed when it loses the focus.
            if (event.target instanceof HTMLInputElement) {
                event.target.blur();
            }
            void this.save();
        } else if (event.target instanceof HTMLInputElement) {
            // There, the browser undoes the typing.
            return;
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
