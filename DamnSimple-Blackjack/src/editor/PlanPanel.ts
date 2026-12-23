import { EyeView } from "../casino/editor/EditorEyes";
import { isSamePart, MapPart, moveStation, nameOf, stationIn } from "../casino/editor/MapEdits";
import { MapSession } from "../casino/editor/MapSession";
import { outlineOfStation, svgPath } from "../casino/editor/PartOutlines";
import { panned, PlanView, ScreenPoint, ScreenSize, toMap, viewOfAll, zoomed } from "../casino/editor/PlanView";
import { CasinoMap, MapRoom, MapStation } from "../casino/floor/CasinoMap";
import { FloorPoint, headingVector } from "../casino/floor/FloorGeometry";
import { layOutFloor } from "../casino/floor/FloorLayout";
import { outlineThrough } from "../casino/floor/FloorOutline";
import { STATION_KINDS, StationKindId } from "../casino/floor/StationKinds";
import { Theme } from "../ui/Theme";
import { button, html, svg } from "./EditorElements";

/** How far the pointer can slip, in pixels, and still be clicking. */
const CLICK_SLIP = 4;
const ZOOM_STEP = 1.25;
/** How much one notch of a mouse wheel zooms. */
const WHEEL_ZOOM = 0.0015;
/** How far an arrow key moves a chosen station, in metres, alone and with Shift. */
const NUDGE = 0.1;
const BIG_NUDGE = 1;
/** The names of rooms, in metres on the plan, and how many places in a room to try one at. */
const NAME_SIZE = 0.6;
const NAME_MARGIN = 0.9;
const NAME_PLACES = 9;
/** The space between a name and a station, with the mark in front of it. */
const NAME_CLEARANCE = 0.8;
/** How far an arrow key moves the plan, in pixels. */
const PAN_STEP = 60;

const ARROWS: Readonly<Record<string, FloorPoint>> = {
    ArrowLeft: { x: -1, z: 0 },
    ArrowRight: { x: 1, z: 0 },
    ArrowUp: { x: 0, z: 1 },
    ArrowDown: { x: 0, z: -1 },
};

/** A pointer that is down on the plan. */
interface Press {
    readonly pointerId: number;
    readonly start: ScreenPoint;
    last: ScreenPoint;
    hasMoved: boolean;
    /** What the press began on. */
    readonly part: MapPart | null;
    /** The station it drags, with the place it had and where on the map it was grabbed. Null pans the plan. */
    readonly grabbed: { readonly station: MapStation; readonly at: FloorPoint } | null;
}

function colorOf(kind: StationKindId): string {
    const { model } = STATION_KINDS[kind];
    switch (model.type) {
        case "round-ended-table":
            return model.felt;
        case "slot-machine":
            return model.color;
        case "blackjack-table":
            return Theme.color.felt;
        case "concierge-desk":
            return Theme.color.walnut;
    }
}

/** The casino from above, to find, choose and move things on. */
export class PlanPanel {
    public readonly element: HTMLElement;
    private readonly drawing = svg("svg", { role: "group", "aria-label": "Plan of the casino", tabindex: 0 });
    private readonly world = svg("g");
    private readonly roomLayer = svg("g");
    private readonly stationLayer = svg("g");
    private readonly nameLayer = svg("g", { class: "names", "aria-hidden": "true" });
    private readonly entrance = svg("path", { class: "entrance" });
    private readonly eyes = svg("path", { class: "eyes", d: "M0 0.7L0.45 -0.45L0 -0.2L-0.45 -0.45Z" });
    private readonly stations = new Map<string, SVGGElement>();
    private drawnMap: CasinoMap | null = null;
    private view: PlanView | null = null;
    private press: Press | null = null;

    /** @param onVisit Called with a place that was double-clicked, to look at it in 3D. */
    constructor(
        private readonly session: MapSession,
        onVisit: (place: FloorPoint) => void,
    ) {
        this.world.append(this.roomLayer, this.entrance, this.stationLayer, this.nameLayer, this.eyes);
        this.drawing.append(this.world);
        this.element = html(
            "section",
            { class: "pane", "aria-label": "Plan" },
            this.drawing,
            html(
                "div",
                { class: "group" },
                button("−", () => this.zoom(1 / ZOOM_STEP), { "aria-label": "Zoom out" }),
                button("+", () => this.zoom(ZOOM_STEP), { "aria-label": "Zoom in" }),
                button("Show All", () => this.showAll()),
            ),
        );
        this.drawing.addEventListener("pointerdown", (event) => this.onDown(event));
        this.drawing.addEventListener("pointermove", (event) => this.onMove(event));
        this.drawing.addEventListener("pointerup", (event) => this.onUp(event));
        this.drawing.addEventListener("pointercancel", () => this.cancelPress());
        this.drawing.addEventListener("dblclick", (event) => onVisit(this.placeAt(this.pointOf(event))));
        this.drawing.addEventListener("wheel", (event) => this.onWheel(event), { passive: false });
        this.drawing.addEventListener("keydown", (event) => this.onKey(event));
        this.drawing.addEventListener("focusin", ({ target }) => {
            const part = partOf(target);
            // A press chooses by itself, once it is clear that it does not pan the plan.
            if (part !== null && this.press === null) {
                this.session.select(part);
            }
        });
        new ResizeObserver(() => this.onResize()).observe(this.drawing);
        session.onChange(() => this.draw());
        this.draw();
    }

    /** Marks where the 3D view looks from. */
    public showEyes({ position, heading }: EyeView): void {
        const turn = (-heading * 180) / Math.PI;
        this.eyes.setAttribute("transform", `translate(${position.x} ${position.z}) rotate(${turn})`);
    }

    private showAll(): void {
        const bounds = layOutFloor(this.session.map).layout.rooms.map(({ outline }) => outline.bounds);
        this.view = viewOfAll(
            {
                minX: Math.min(0, ...bounds.map(({ minX }) => minX)),
                maxX: Math.max(0, ...bounds.map(({ maxX }) => maxX)),
                minZ: Math.min(0, ...bounds.map(({ minZ }) => minZ)),
                maxZ: Math.max(0, ...bounds.map(({ maxZ }) => maxZ)),
            },
            this.size,
        );
        this.place();
    }

    private get size(): ScreenSize {
        return { width: this.drawing.clientWidth, height: this.drawing.clientHeight };
    }

    private onResize(): void {
        if (this.view === null && this.size.width > 0) {
            this.showAll();
        }
        this.place();
    }

    private place(): void {
        if (this.view !== null) {
            const { centre, scale } = this.view;
            const { width, height } = this.size;
            const [left, top] = [width / 2 - centre.x * scale, height / 2 + centre.z * scale];
            this.world.setAttribute("transform", `translate(${left} ${top}) scale(${scale} ${-scale})`);
        }
    }

    private zoom(factor: number, around?: ScreenPoint): void {
        if (this.view !== null) {
            const { width, height } = this.size;
            this.view = zoomed(this.view, this.size, factor, around ?? { left: width / 2, top: height / 2 });
            this.place();
        }
    }

    private pan(right: number, down: number): void {
        if (this.view !== null) {
            this.view = panned(this.view, right, down);
            this.place();
        }
    }

    private pointOf({ clientX, clientY }: MouseEvent): ScreenPoint {
        const { left, top } = this.drawing.getBoundingClientRect();
        return { left: clientX - left, top: clientY - top };
    }

    private placeAt(point: ScreenPoint): FloorPoint {
        return this.view === null ? { x: 0, z: 0 } : toMap(this.view, this.size, point);
    }

    private draw(): void {
        const { map, selection } = this.session;
        const last = this.drawnMap;
        this.drawnMap = map;
        if (
            last === null ||
            last.rooms !== map.rooms ||
            last.doorways !== map.doorways ||
            last.dressing !== map.dressing
        ) {
            this.drawRooms(map);
        }
        if (last?.spawn !== map.spawn) {
            const { x, z, heading } = map.spawn;
            this.entrance.setAttribute("d", "M0 0.6V-0.5M-0.35 0.25L0 0.6L0.35 0.25");
            this.entrance.setAttribute("transform", `translate(${x} ${z}) rotate(${-heading})`);
        }
        if (last?.stations !== map.stations) {
            this.drawStations(map);
        }
        if (last?.stations !== map.stations || last.rooms !== map.rooms) {
            this.nameLayer.replaceChildren(
                ...map.rooms.map((room) => label(room.name, placeForName(room, map), NAME_SIZE)),
            );
        }
        this.world.querySelectorAll("[data-part]").forEach((element) => {
            element.setAttribute("aria-pressed", String(isSamePart(partOf(element), selection)));
        });
    }

    private drawRooms(map: CasinoMap): void {
        const { rooms } = layOutFloor(map).layout;
        this.roomLayer.replaceChildren(
            ...rooms.map(({ id, name, enclosure, outline, walls, look }) => {
                return svg(
                    "g",
                    { ...partAttributes({ kind: "room", id }, name), class: "room", "data-enclosure": enclosure },
                    svg("path", { class: "area", d: `${svgPath(outline.sides)}Z`, fill: look.wall }),
                    svg("path", { class: "wall", d: svgPath(walls) }),
                );
            }),
        );
    }

    private drawStations(map: CasinoMap): void {
        // Kept from one drawing to the next, so that a station being moved keeps the keyboard's focus.
        const gone = new Set(this.stations.keys());
        for (const station of map.stations) {
            const { id, kind, x, z, heading } = station;
            const part: MapPart = { kind: "station", id };
            let element = this.stations.get(id);
            if (element === undefined) {
                element = svg("g", { ...partAttributes(part, nameOf(map, part)), class: "station" });
                this.stations.set(id, element);
                this.stationLayer.append(element);
            }
            gone.delete(id);
            const { name, space } = STATION_KINDS[kind];
            const depth = space.shape === "table" ? space.depth : space.side;
            const ahead = headingVector((heading * Math.PI) / 180);
            const front = depth / 2 + 0.3;
            element.replaceChildren(
                svg("title", {}, `${name} (${id})`),
                svg("path", { d: `${svgPath(outlineOfStation(station).sides)}Z`, fill: colorOf(kind) }),
                // Where its players stand.
                svg("circle", { cx: x - ahead.x * front, cy: z - ahead.z * front, r: 0.12 }),
                ...(space.shape === "table" ? [label(name, { x, z }, 0.42)] : []),
            );
        }
        for (const id of gone) {
            this.stations.get(id)?.remove();
            this.stations.delete(id);
        }
    }

    private onDown(event: PointerEvent): void {
        if (event.button !== 0 || this.press !== null) {
            return;
        }
        const part = partOf(event.target);
        const station = stationIn(this.session.map, part);
        const start = this.pointOf(event);
        this.press = {
            pointerId: event.pointerId,
            start,
            last: start,
            hasMoved: false,
            part,
            grabbed: station === null ? null : { station, at: this.placeAt(start) },
        };
        if (station !== null) {
            this.session.select(part);
        }
        this.drawing.setPointerCapture(event.pointerId);
    }

    private onMove(event: PointerEvent): void {
        const { press } = this;
        if (press?.pointerId !== event.pointerId) {
            return;
        }
        const point = this.pointOf(event);
        press.hasMoved ||= Math.hypot(point.left - press.start.left, point.top - press.start.top) > CLICK_SLIP;
        if (!press.hasMoved) {
            return;
        }
        this.drawing.classList.add("is-dragging");
        if (press.grabbed === null) {
            this.pan(point.left - press.last.left, point.top - press.last.top);
        } else {
            const { station, at } = press.grabbed;
            const now = this.placeAt(point);
            const place = { x: station.x + now.x - at.x, z: station.z + now.z - at.z };
            this.session.tryOut(moveStation(this.session.map, station.id, place));
        }
        press.last = point;
    }

    private onUp({ pointerId }: PointerEvent): void {
        const { press } = this;
        if (press?.pointerId !== pointerId) {
            return;
        }
        this.endPress();
        if (!press.hasMoved) {
            this.session.select(press.part);
        } else if (press.grabbed !== null && press.part !== null) {
            this.session.change(`Move ${nameOf(this.session.map, press.part)}`, this.session.map);
        }
    }

    private endPress(): void {
        this.press = null;
        this.drawing.classList.remove("is-dragging");
    }

    /** Returns true if there was a press to cancel. Whatever it dragged goes back. */
    private cancelPress(): boolean {
        const { press } = this;
        this.endPress();
        if (press !== null && press.grabbed !== null) {
            this.session.tryOut(null);
        }
        return press !== null;
    }

    private onWheel(event: WheelEvent): void {
        event.preventDefault();
        this.zoom(Math.exp(-event.deltaY * WHEEL_ZOOM), this.pointOf(event));
    }

    private onKey(event: KeyboardEvent): void {
        if (event.ctrlKey || event.metaKey || event.altKey || !this.handleKey(event)) {
            return;
        }
        event.preventDefault();
    }

    /** Returns true if the key did something. */
    private handleKey({ key, shiftKey, target }: KeyboardEvent): boolean {
        const arrow = ARROWS[key];
        if (arrow !== undefined) {
            this.moveBy(arrow, shiftKey);
            return true;
        }
        switch (key) {
            case "Enter":
            case " ":
                this.session.select(partOf(target));
                return true;
            case "Escape":
                if (!this.cancelPress()) {
                    this.session.select(null);
                }
                return true;
            case "+":
            case "=":
                this.zoom(ZOOM_STEP);
                return true;
            case "-":
                this.zoom(1 / ZOOM_STEP);
                return true;
            case "0":
                this.showAll();
                return true;
            default:
                return false;
        }
    }

    /** Moves the chosen station, or the plan if none is chosen. */
    private moveBy({ x, z }: FloorPoint, isBig: boolean): void {
        const { map, selection, isDragging } = this.session;
        const station = stationIn(map, selection);
        if (station === null || selection === null) {
            this.pan(-x * PAN_STEP, z * PAN_STEP);
        } else if (!isDragging) {
            const step = isBig ? BIG_NUDGE : NUDGE;
            const moved = moveStation(map, station.id, { x: station.x + x * step, z: station.z + z * step });
            this.session.change(`Move ${nameOf(map, selection)}`, moved, `nudge ${station.id}`);
        }
    }
}

/** Where in a room its name fits, away from its tables: as near the top as there is space. */
function placeForName({ name, outline }: MapRoom, { stations }: CasinoMap): FloorPoint {
    const { minX, maxX, minZ, maxZ } = outlineThrough(outline).bounds;
    const x = (minX + maxX) / 2;
    const [top, bottom] = [maxZ - NAME_MARGIN, minZ + NAME_MARGIN];
    const halfWidth = (name.length * NAME_SIZE) / 4;
    const heights = Array.from(
        { length: NAME_PLACES },
        (_, index) => top + ((bottom - top) * index) / (NAME_PLACES - 1),
    );
    const free = heights.find((z) =>
        stations.every((station) => {
            const { bounds } = outlineOfStation(station, NAME_CLEARANCE);
            const isBeside = bounds.minX > x + halfWidth || bounds.maxX < x - halfWidth;
            return isBeside || bounds.minZ > z || bounds.maxZ < z;
        }),
    );
    return { x, z: free ?? top };
}

function partAttributes({ kind, id }: MapPart, name: string) {
    return { "data-part": kind, "data-id": id, tabindex: 0, role: "button", "aria-label": name };
}

/** The part of the map that something on the plan stands for. */
function partOf(target: EventTarget | null): MapPart | null {
    const element = target instanceof Element ? target.closest<SVGElement>("[data-part]") : null;
    const { part: kind, id } = element?.dataset ?? {};
    return (kind === "room" || kind === "station") && id !== undefined ? { kind, id } : null;
}

/** Words that stay upright, though the plan's Z runs up and the screen's runs down. */
function label(words: string, { x, z }: FloorPoint, size: number): SVGTextElement {
    return svg("text", { transform: `translate(${x} ${z}) scale(1 -1)`, "font-size": size }, words);
}
