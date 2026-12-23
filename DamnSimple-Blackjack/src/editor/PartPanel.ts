import { isSamePart, MapPart, nameOf } from "../casino/editor/MapEdits";
import { MapSession } from "../casino/editor/MapSession";
import { actionsOf, PartAction, PartSetting, settingsOf } from "../casino/editor/PartSettings";
import { ColorPicker } from "./ColorPicker";
import { button, html } from "./EditorElements";

type Field = HTMLInputElement | HTMLSelectElement;

/** One setting on the page. */
interface Control {
    readonly label: string;
    readonly field: Field;
    /** What takes the focus, and stands beside the label. */
    readonly element: HTMLElement;
    readonly show: (value: string) => void;
}

/** The settings of whatever is chosen, to type exact values into, and what can be done to it. */
export class PartPanel {
    public readonly element = html("div", { class: "part", role: "group", "aria-label": "Settings" });
    private shown: MapPart | null = null;
    private controls: Control[] = [];
    /** Everything about the settings but their values. The fields are made anew when it changes. */
    private form = "";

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
        const form = JSON.stringify(settings.map(({ value: _value, ...rest }) => rest));
        if (!isSamePart(selection, this.shown) || form !== this.form) {
            const focused = isSamePart(selection, this.shown)
                ? this.controls.find(({ element }) => element.contains(document.activeElement))
                : undefined;
            this.shown = selection;
            this.form = form;
            this.controls = settings.map((setting) => this.controlFor(setting));
            const rows = settings.map((setting, index) => rowFor(setting, this.controls[index].element));
            const actions = selection === null ? [] : actionsOf(map, selection);
            this.element.replaceChildren(...rows, ...actions.map((action) => this.buttonFor(action)));
            this.controls.find(({ label }) => label === focused?.label)?.field.focus();
        }
        settings.forEach((setting, index) => {
            const { field, show } = this.controls[index];
            // Not while someone types in it.
            if (field !== document.activeElement || field instanceof HTMLSelectElement || setting.type === "color") {
                show(textOf(setting));
            }
        });
    }

    private controlFor(setting: PartSetting): Control {
        const control = emptyControl(setting);
        const { field } = control;
        field.addEventListener("change", () => this.commit(control));
        field.addEventListener("keydown", (event) => {
            if ((event as KeyboardEvent).key === "Enter" && setting.type !== "color") {
                this.commit(control);
            }
        });
        return control;
    }

    /** Takes over what was typed, or puts back what was there if it makes no sense. */
    private commit({ label, field, show }: Control): void {
        const { map, selection } = this.session;
        const setting = selection && settingsOf(map, selection).find((candidate) => candidate.label === label);
        if (!selection || !setting || field.value === textOf(setting)) {
            return;
        }
        const changed = changeTo(setting, field.value);
        const step = setting.step ?? `Change ${label.toLowerCase()} of`;
        this.session.change(`${step} ${nameOf(map, selection)}`, changed);
        const now = settingsOf(this.session.map, selection).find((candidate) => candidate.label === label);
        show(now === undefined ? "" : textOf(now));
        if (changed === map) {
            this.onRefuse(
                setting.type === "choice"
                    ? "That changes nothing here."
                    : `That does not work as ${label.toLowerCase()} here.`,
            );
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

function emptyControl(setting: PartSetting): Control {
    const { label } = setting;
    if (setting.type === "color") {
        const picker = new ColorPicker(label, setting.suggestions);
        return { label, field: picker.field, element: picker.element, show: (value) => picker.show(value) };
    }
    const field = emptyField(setting);
    return { label, field, element: field, show: (value) => (field.value = value) };
}

function emptyField(setting: Exclude<PartSetting, { type: "color" }>): Field {
    switch (setting.type) {
        case "number":
            return html("input", { type: "number", step: "any" });
        case "text":
            return html("input", { type: "text", maxlength: 40 });
        case "choice":
            return html("select", {}, ...setting.choices.map(({ value, label }) => html("option", { value }, label)));
    }
}

/** A colour has buttons of its own, which a label around them would press by mistake. */
function rowFor(setting: PartSetting, element: HTMLElement): HTMLElement {
    const unit = setting.type === "number" ? setting.unit : "";
    return html(setting.type === "color" ? "div" : "label", { class: "setting" }, setting.label, element, unit);
}

function textOf(setting: PartSetting): string {
    switch (setting.type) {
        case "number":
            return String(Math.round(setting.value * 1000) / 1000);
        case "color":
            // As a colour field gives it back.
            return setting.value.toLowerCase();
        default:
            return setting.value;
    }
}

function changeTo(setting: PartSetting, text: string) {
    if (setting.type !== "number") {
        return setting.set(text);
    }
    const value = Number(text);
    return setting.set(text.trim() === "" || !Number.isFinite(value) ? setting.value : value);
}
