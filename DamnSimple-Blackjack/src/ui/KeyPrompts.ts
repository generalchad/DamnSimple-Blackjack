import { injectStyles } from "./factories/DialogStyles";
import type { BoardControls } from "./MatchView";
import { Theme } from "./Theme";

/** A key, and what it does now. */
export type Prompt = readonly [key: string, does: string];

/** Holds while the mouse is caught, whatever else a key does. */
const FREE_MOUSE: Prompt = ["Esc", "Free the Mouse"];

const PROMPTS_CSS = `
    .key-prompts {
        position: fixed;
        right: 22px;
        top: 50%;
        transform: translateY(-50%);
        display: grid;
        grid-template-columns: auto auto;
        gap: 7px 10px;
        align-items: center;
        padding: 12px 14px;
        border-radius: ${Theme.radius.control}px;
        background: rgba(9, 30, 40, 0.62);
        color: ${Theme.color.text};
        font: 15px ${Theme.fontFamily};
        pointer-events: none;
    }
    .key-prompts kbd {
        justify-self: end;
        min-width: 18px;
        padding: 2px 7px;
        border: 1px solid ${Theme.color.brass};
        border-bottom-width: 3px;
        border-radius: 6px;
        background: ${Theme.color.surface};
        text-align: center;
        font: 14px ${Theme.displayFontFamily};
    }
`;

/** The keys that stand in for the buttons on the screen, which a caught mouse cannot press. */
export class KeyPrompts {
    private readonly list = document.createElement("div");
    private shown = "";

    constructor() {
        injectStyles("key-prompts-styles", PROMPTS_CSS);
        this.list.className = "key-prompts";
        // A screen reader hears the same keys from the signs and buttons.
        this.list.setAttribute("aria-hidden", "true");
    }

    /** Shows these keys, or none for null. It may be called in every frame. */
    public show(prompts: readonly Prompt[] | null): void {
        const wanted = JSON.stringify(prompts);
        if (wanted === this.shown) {
            return;
        }
        this.shown = wanted;
        if (prompts === null) {
            this.list.remove();
            return;
        }
        this.list.replaceChildren(
            ...[...prompts, FREE_MOUSE].flatMap(([key, does]) => {
                const cap = document.createElement("kbd");
                cap.textContent = key;
                const words = document.createElement("span");
                words.textContent = does;
                return [cap, words];
            }),
        );
        document.body.append(this.list);
    }
}

/** What the buttons for the two views of a table say. */
export function viewLabels({ view }: Pick<BoardControls, "view">): Readonly<Record<"above" | "outside", string>> {
    const [change, back] = view?.names ?? ["From Above", "At the Table"];
    return { above: view?.isAbove ? back : change, outside: view?.isOutside ? "My Own Eyes" : "From Behind" };
}

/** The keys of a player who walks about at a table. */
export function boardPrompts(controls: BoardControls): Prompt[] {
    const { act, canAct, extra } = controls;
    const { above, outside } = viewLabels(controls);
    return [
        ...(canAct ? [["Enter", act] as const] : []),
        ...(extra === null ? [] : [["X", extra] as const]),
        ["T", above],
        ["V", outside],
        ["P", "Players"],
        ["R", "Rules"],
        ["Q", "Leave"],
    ];
}
