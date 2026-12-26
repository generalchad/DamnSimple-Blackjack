import { injectStyles } from "./factories/DialogStyles";
import { createButton, createElement, ModalDialog } from "./factories/ModalDialog";
import { isFloorMapKey } from "./Shortcuts";
import { COMING_SOON, StationOffer } from "./StationOffer";

export interface FloorMapStation extends Pick<StationOffer, "name" | "actionLabel" | "onSitDown" | "onJoinOnline"> {
    readonly isHere: boolean;
    /** Says how many players sit at its open table, or null while that is not known. */
    readonly describeSeats: () => string | null;
    /** Takes the player in front of it, for a station that has nothing to play yet. */
    readonly onVisit: () => void;
}

export interface FloorMapRoom {
    readonly name: string;
    readonly stations: readonly FloorMapStation[];
}

const FLOOR_MAP_CSS = `
    .floor-map-rooms { columns: 250px; column-gap: 20px; }
    .floor-map-rooms section { break-inside: avoid; margin-bottom: 14px; }
    .floor-map-rooms h3 {
        margin: 0 0 6px;
        color: var(--bj-brass);
        font-family: var(--bj-display-font);
        font-size: 15px;
        font-weight: 400;
    }
    .floor-map-rooms ul { margin: 0; padding: 0; list-style: none; }
    .floor-map-rooms li { display: flex; gap: 6px; margin-bottom: 6px; }
    .floor-map-rooms li button {
        min-height: 44px;
        padding: 4px 10px;
        border: 2px solid var(--bj-border);
        border-radius: 14px;
        background-color: var(--bj-raised);
        cursor: pointer;
    }
    .floor-map-rooms li button:hover { background-color: var(--bj-hover); }
    .floor-map-rooms .floor-map-go { flex: 1; text-align: left; font-size: 15px; }
    .floor-map-rooms .floor-map-go small { display: block; color: var(--bj-muted); font-family: var(--bj-font); }
    .floor-map-rooms .floor-map-go[aria-current] { border-color: var(--bj-accent); }
    .floor-map-rooms .floor-map-join { border-color: var(--bj-neon); font-size: 13px; }
    .floor-map-rooms .floor-map-join small { display: block; color: var(--bj-muted); font-family: var(--bj-font); }
`;

/** Lists every station in the casino. Picking one closes the list and takes the player there. */
export class FloorMapMenu {
    private readonly dialog: ModalDialog;
    private readonly seatCounts: (() => void)[] = [];

    /** @param onClose Called when it closes for any reason, and before a pick takes the player away. */
    constructor(rooms: readonly FloorMapRoom[], onClose: () => void) {
        injectStyles("floor-map-styles", FLOOR_MAP_CSS);
        // Columns that scrolled themselves would run off to the side instead of down.
        const columns = createElement("div", "floor-map-rooms");
        columns.append(...rooms.map((room) => this.roomSection(room)));
        const start = columns.querySelector("[aria-current]") ?? columns.querySelector(".floor-map-go");
        start?.setAttribute("autofocus", "");
        const content = createElement("div");
        content.append(columns);
        this.dialog = new ModalDialog({
            title: "Floor Map",
            closeLabel: "Close the floor map",
            widthPx: 940,
            content,
            isCloseKey: isFloorMapKey,
            onClose,
        });
    }

    /** Shows how many players sit at each open table now. */
    public updateSeats(): void {
        this.seatCounts.forEach((update) => update());
    }

    public close(): void {
        this.dialog.close();
    }

    private roomSection({ name, stations }: FloorMapRoom): HTMLElement {
        const section = createElement("section");
        section.setAttribute("aria-label", name);
        const list = createElement("ul");
        list.append(...stations.map((station) => this.stationRow(station)));
        section.append(createElement("h3", "", name), list);
        return section;
    }

    private stationRow(station: FloorMapStation): HTMLElement {
        const { name, isHere, actionLabel, onSitDown, onJoinOnline, onVisit, describeSeats } = station;
        const row = createElement("li");
        const go = createButton("floor-map-go", name, () => this.pick(onSitDown ?? onVisit));
        const detail = onSitDown === undefined ? COMING_SOON : (actionLabel ?? "Sit down");
        go.append(createElement("small", "", isHere ? `${detail} · You are here` : detail));
        row.append(go);
        if (isHere) {
            go.setAttribute("aria-current", "location");
        }
        if (onJoinOnline !== undefined) {
            const join = createButton("floor-map-join", "Open Table", () => this.pick(onJoinOnline));
            const count = createElement("small");
            join.append(count);
            const update = (): void => {
                const seats = describeSeats();
                count.textContent = seats;
                join.setAttribute("aria-label", [`Join an open table at ${name}`, seats].filter(Boolean).join(", "));
            };
            update();
            this.seatCounts.push(update);
            row.append(join);
        }
        return row;
    }

    private pick(action: () => void): void {
        this.close();
        action();
    }
}
