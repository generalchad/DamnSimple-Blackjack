import { isColor } from "../casino/floor/CasinoMap";
import { Theme } from "../ui/Theme";
import { button, html } from "./EditorElements";

interface NamedColor {
    readonly value: string;
    readonly label: string;
}

/** Every solid colour of the game's theme, named after its place there. */
const THEME_COLORS: readonly NamedColor[] = Object.entries(Theme.color)
    .filter(([, value]) => isColor(value))
    .map(([key, value]) => ({ value: value.toUpperCase(), label: nameFrom(key) }));

function nameFrom(key: string): string {
    return key.replace(/^./, (first) => first.toUpperCase()).replace(/(?<=[a-z])[A-Z]/g, " $&");
}

/** A button in the colour it stands for. It opens a sheet of colours that go together, and then any other. */
export class ColorPicker {
    public readonly element: HTMLElement;
    /** Holds the colour, and tells about a change like any other field. */
    public readonly field = html("input", { type: "color", "aria-label": "Any colour" });
    private readonly opener: HTMLButtonElement;
    private readonly sheet: HTMLElement;

    constructor(
        private readonly label: string,
        suggestions: readonly NamedColor[],
    ) {
        this.opener = html("button", { type: "button", class: "swatch" });
        this.sheet = html(
            "div",
            { class: "colors", popover: "auto", role: "group", "aria-label": `${label} colours` },
            this.swatches(suggestions),
            this.swatches(THEME_COLORS.filter(({ value }) => suggestions.every((other) => other.value !== value))),
            html("label", {}, "Any Colour", this.field),
        );
        // The browser moves the focus there as the sheet opens, so that not even a quick Escape goes to the room.
        this.sheet.querySelector("button")?.setAttribute("autofocus", "");
        this.opener.popoverTargetElement = this.sheet;
        this.sheet.addEventListener("toggle", () => this.place());
        // Escape closes the sheet, and must not let go of the room as well.
        this.sheet.addEventListener("keydown", (event) => event.stopPropagation());
        this.element = html("span", { class: "color" }, this.opener, this.sheet);
    }

    public show(color: string): void {
        const value = color.toUpperCase();
        this.field.value = color;
        this.opener.style.background = value;
        this.opener.title = value;
        this.opener.setAttribute("aria-label", `${this.label}, ${value}`);
        this.sheet.querySelectorAll<HTMLElement>(".swatch").forEach((swatch) => {
            swatch.setAttribute("aria-pressed", String(swatch.dataset.color === value));
        });
    }

    private swatches(colors: readonly NamedColor[]): HTMLElement {
        const distinct = colors.filter(
            ({ value }, index) => colors.findIndex((other) => other.value === value) === index,
        );
        return html(
            "div",
            { class: "swatches" },
            ...distinct.map(({ value, label }) =>
                button("", () => this.choose(value), {
                    class: "swatch",
                    "aria-label": label,
                    title: `${label} (${value})`,
                    "data-color": value,
                    style: `background: ${value}`,
                }),
            ),
        );
    }

    private choose(value: string): void {
        this.field.value = value;
        this.sheet.hidePopover();
        this.field.dispatchEvent(new Event("change"));
    }

    /** Opens above its button, because the settings are at the bottom of the page. */
    private place(): void {
        if (!this.sheet.matches(":popover-open")) {
            return;
        }
        const { left, top } = this.opener.getBoundingClientRect();
        this.sheet.style.left = `${Math.max(8, Math.min(left, window.innerWidth - this.sheet.offsetWidth - 8))}px`;
        this.sheet.style.top = `${Math.max(8, top - this.sheet.offsetHeight - 6)}px`;
    }
}
