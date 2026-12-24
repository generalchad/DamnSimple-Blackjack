import { injectDialogStyles } from "./factories/DialogStyles";
import { attachMarqueeFrame } from "./factories/HtmlMarquee";
import { isFloorMapKey, isShortcutPress } from "./Shortcuts";
import { StationOffer } from "./StationOffer";
import { Theme } from "./Theme";

export interface FloorMapStation extends StationOffer {
    readonly isHere: boolean;
    /** Takes the player in front of it, for a station that has nothing to play yet. */
    readonly onVisit: () => void;
}

export interface FloorMapRoom {
    readonly name: string;
    readonly stations: readonly FloorMapStation[];
}

const STYLE_ELEMENT_ID = "floor-map-styles";

const FLOOR_MAP_CSS = `
    .bj-dialog-base.floor-map {
        position: fixed;
        inset: 0;
        width: min(940px, calc(100vw - 16px));
        height: fit-content;
        margin: auto;
        padding: 0;
        /* The bulbs sit on the border, which a browser's own style for dialogs cuts off. */
        overflow: visible;
    }
    .floor-map::backdrop { background-color: ${Theme.color.scrim}; }
    .floor-map .bj-dialog-header { cursor: default; }
    .floor-map .bj-dialog-close-button { width: 44px; height: 44px; font-size: 16px; }
    .floor-map-rooms { columns: 250px; column-gap: 20px; }
    .floor-map section { break-inside: avoid; margin-bottom: 14px; }
    .floor-map h3 {
        margin: 0 0 6px;
        color: var(--bj-brass);
        font-family: var(--bj-display-font);
        font-size: 15px;
        font-weight: 400;
    }
    .floor-map ul { margin: 0; padding: 0; list-style: none; }
    .floor-map li { display: flex; gap: 6px; margin-bottom: 6px; }
    .floor-map li button {
        min-height: 44px;
        padding: 4px 10px;
        border: 2px solid var(--bj-border);
        border-radius: 14px;
        background-color: var(--bj-raised);
        cursor: pointer;
    }
    .floor-map li button:hover { background-color: var(--bj-hover); }
    .floor-map .floor-map-go { flex: 1; text-align: left; font-size: 15px; }
    .floor-map .floor-map-go small { display: block; color: var(--bj-muted); font-family: var(--bj-font); }
    .floor-map .floor-map-go[aria-current] { border-color: var(--bj-accent); }
    .floor-map .floor-map-join { border-color: var(--bj-neon); font-size: 13px; }
`;

/** Lists every station in the casino. Picking one closes the list and takes the player there. */
export class FloorMapMenu {
    private readonly dialog = document.createElement("dialog");

    /** @param onClose Called when it closes for any reason, and before a pick takes the player away. */
    constructor(
        rooms: readonly FloorMapRoom[],
        private readonly onClose: () => void,
    ) {
        injectDialogStyles();
        injectFloorMapStyles();
        const { dialog } = this;
        dialog.className = "bj-dialog-base floor-map";
        dialog.setAttribute("aria-label", "Floor Map");
        // The game's own keys wait for as long as the page holds one of these.
        dialog.setAttribute("aria-modal", "true");

        const title = element("span", "bj-dialog-title", "Floor Map");
        const closeButton = button("bj-dialog-close-button", "✕", () => this.close());
        closeButton.setAttribute("aria-label", "Close the floor map");
        const header = element("div", "bj-dialog-header");
        header.append(title, closeButton);
        // Columns that scrolled themselves would run off to the side instead of down.
        const columns = element("div", "floor-map-rooms");
        columns.append(...rooms.map((room) => this.roomSection(room)));
        const content = element("div", "bj-dialog-content");
        content.append(columns);
        dialog.append(header, content);
        attachMarqueeFrame(dialog);

        const start = dialog.querySelector("[aria-current]") ?? dialog.querySelector(".floor-map-go");
        start?.setAttribute("autofocus", "");

        this.closeOnPressOutside();
        dialog.addEventListener("close", () => this.close());
        dialog.addEventListener("keydown", (event) => {
            if (isShortcutPress(event) && isFloorMapKey(event)) {
                // Handled here, so that the game does not open the map again.
                event.preventDefault();
                this.close();
            }
        });
        document.body.append(dialog);
        dialog.showModal();
    }

    public close(): void {
        if (this.dialog.isConnected) {
            // Closing it first gives the keyboard back to whatever had it.
            this.dialog.close();
            this.dialog.remove();
            this.onClose();
        }
    }

    private roomSection({ name, stations }: FloorMapRoom): HTMLElement {
        const section = element("section");
        section.setAttribute("aria-label", name);
        const list = element("ul");
        list.append(...stations.map((station) => this.stationRow(station)));
        section.append(element("h3", "", name), list);
        return section;
    }

    private stationRow({ name, isHere, onSitDown, onJoinOnline, onVisit }: FloorMapStation): HTMLElement {
        const row = element("li");
        const go = button("floor-map-go", name, () => this.pick(onSitDown ?? onVisit));
        const detail = onSitDown === undefined ? "Opening soon" : "Sit down";
        go.append(element("small", "", isHere ? `${detail} · You are here` : detail));
        row.append(go);
        if (isHere) {
            go.setAttribute("aria-current", "location");
        }
        if (onJoinOnline !== undefined) {
            const join = button("floor-map-join", "Open Table", () => this.pick(onJoinOnline));
            join.setAttribute("aria-label", `Join an open table at ${name}`);
            row.append(join);
        }
        return row;
    }

    private pick(action: () => void): void {
        this.close();
        action();
    }

    /** The end of the tap that opened the map must not close it, so a press has to start outside too. */
    private closeOnPressOutside(): void {
        const { dialog } = this;
        let startedOutside = false;
        const isOutside = ({ target, clientX, clientY }: MouseEvent): boolean => {
            const { left, right, top, bottom } = dialog.getBoundingClientRect();
            return target === dialog && (clientX < left || clientX > right || clientY < top || clientY > bottom);
        };
        dialog.addEventListener("pointerdown", (event) => {
            startedOutside = isOutside(event);
        });
        dialog.addEventListener("click", (event) => {
            if (startedOutside && isOutside(event)) {
                this.close();
            }
        });
    }
}

function element(tag: string, className = "", text = ""): HTMLElement {
    const made = document.createElement(tag);
    made.className = className;
    made.textContent = text;
    return made;
}

function button(className: string, label: string, onPress: () => void): HTMLButtonElement {
    const made = element("button", className, label) as HTMLButtonElement;
    made.type = "button";
    made.addEventListener("click", onPress);
    return made;
}

function injectFloorMapStyles(): void {
    if (document.getElementById(STYLE_ELEMENT_ID) === null) {
        const styles = element("style", "", FLOOR_MAP_CSS);
        styles.id = STYLE_ELEMENT_ID;
        document.head.append(styles);
    }
}
