import { isSamePart, MapPart, nameOf } from "../casino/editor/MapEdits";
import { MapSession } from "../casino/editor/MapSession";
import { actionsOf, PartAction, PartSetting, settingsOf } from "../casino/editor/PartSettings";
import { button, html } from "./EditorElements";

type Field = HTMLInputElement | HTMLSelectElement;

/** The settings of whatever is chosen, to type exact values into, and what can be done to it. */
export class PartPanel {
    public readonly element = html("div", { class: "part", role: "group", "aria-label": "Settings" });
    private shown: MapPart | null = null;
    private fields: Field[] = [];

    /**
     * @param onRefuse Called with the reason if something cannot be done.
     * @param onGone Called when the button that had the focus is gone, to give the focus a new home.
     */
    constructor(
        private readonly session: MapSession,
        private readonly onRefuse: (reason: string) => void,
        private readonly onGone: () => void,
    ) {
        session.onChange(() => this.show());
        this.show();
    }

    /** Does what a key stands for. Returns false if it stands for nothing here. */
    public press({ key, ctrlKey, metaKey, altKey }: KeyboardEvent): boolean {
        const { map, selection } = this.session;
        const pressed = `${ctrlKey || metaKey ? "ctrl+" : ""}${key.toLowerCase()}`;
        const action = selection && !altKey ? actionsOf(map, selection).find(({ key: own }) => own === pressed) : null;
        if (!action) {
            return false;
        }
        this.run(action.label);
        return true;
    }

    private show(): void {
        const { map, selection } = this.session;
        const settings = selection === null ? [] : settingsOf(map, selection);
        if (!isSamePart(selection, this.shown) || settings.length !== this.fields.length) {
            this.shown = selection;
            this.fields = settings.map((setting) => this.fieldFor(setting));
            const labels = settings.map(({ label, ...setting }, index) =>
                html("label", {}, label, this.fields[index], setting.type === "number" ? setting.unit : ""),
            );
            const actions = selection === null ? [] : actionsOf(map, selection);
            this.element.replaceChildren(...labels, ...actions.map((action) => this.buttonFor(action)));
        }
        settings.forEach((setting, index) => {
            const field = this.fields[index];
            // Not while someone types in it.
            if (field !== document.activeElement || field instanceof HTMLSelectElement) {
                field.value = textOf(setting);
            }
        });
    }

    private fieldFor(setting: PartSetting): Field {
        const { label } = setting;
        const field = emptyField(setting);
        field.addEventListener("change", () => this.commit(label, field));
        field.addEventListener("keydown", (event) => {
            if ((event as KeyboardEvent).key === "Enter") {
                this.commit(label, field);
            }
        });
        return field;
    }

    /** Takes over what was typed, or puts back what was there if it makes no sense. */
    private commit(label: string, field: Field): void {
        const { map, selection } = this.session;
        const setting = selection && settingsOf(map, selection).find((candidate) => candidate.label === label);
        if (!selection || !setting || field.value === textOf(setting)) {
            return;
        }
        const changed = changeTo(setting, field.value);
        this.session.change(`Change ${label.toLowerCase()} of ${nameOf(map, selection)}`, changed);
        const now = settingsOf(this.session.map, selection).find((candidate) => candidate.label === label);
        field.value = now === undefined ? "" : textOf(now);
        if (changed === map) {
            this.onRefuse(`That does not work as ${label.toLowerCase()} here.`);
        }
    }

    private buttonFor({ label, key }: PartAction): HTMLButtonElement {
        const title =
            key === undefined
                ? {}
                : { title: key === "ctrl+d" ? "Ctrl+D" : key.replace(/^./, (first) => first.toUpperCase()) };
        return button(label, () => this.run(label), title);
    }

    private run(label: string): void {
        const { map, selection } = this.session;
        const action = selection && actionsOf(map, selection).find((candidate) => candidate.label === label);
        const hadFocus = this.element.contains(document.activeElement);
        if (selection && action && !this.session.apply(`${label}: ${nameOf(map, selection)}`, action.run())) {
            this.onRefuse(`"${label}" changes nothing here.`);
        }
        if (hadFocus && !this.element.contains(document.activeElement)) {
            this.onGone();
        }
    }
}

function emptyField(setting: PartSetting): Field {
    switch (setting.type) {
        case "number":
            return html("input", { type: "number", step: "any" });
        case "text":
            return html("input", { type: "text", maxlength: 40 });
        case "choice":
            return html("select", {}, ...setting.choices.map(({ value, label }) => html("option", { value }, label)));
    }
}

function textOf(setting: PartSetting): string {
    return setting.type === "number" ? String(Math.round(setting.value * 1000) / 1000) : setting.value;
}

function changeTo(setting: PartSetting, text: string) {
    if (setting.type !== "number") {
        return setting.set(text);
    }
    const value = Number(text);
    return setting.set(text.trim() === "" || !Number.isFinite(value) ? setting.value : value);
}
