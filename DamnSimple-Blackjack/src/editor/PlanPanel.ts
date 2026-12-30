import { EyeView } from "../casino/editor/EditorEyes";
import { areaIn, isSamePart, MapPart, nameOf } from "../casino/editor/MapEdits";
import { MapSession } from "../casino/editor/MapSession";
import { bendTo, dragPart, nudgePart, Snap } from "../casino/editor/PartMoves";
import { outlineOfStation, pathOfDoorway, svgPath } from "../casino/editor/PartOutlines";
import { panned, PlanView, ScreenPoint, ScreenSize, toMap, viewOfAll, zoomed } from "../casino/editor/PlanView";
import { bendSide } from "../casino/editor/RoomEdits";
import { CasinoMap, MapNook, MapProblem, MapRoom, MapStation } from "../casino/floor/CasinoMap";
import { FloorPoint, headingVector } from "../casino/floor/FloorGeometry";
import { layOutFloor } from "../casino/floor/FloorLayout";
import { outlineContains, outlineThrough, sidesByCorner } from "../casino/floor/FloorOutline";
import { lengthOf, pointOn } from "../casino/floor/FloorPath";
import { STATION_KINDS, StationKindId } from "../casino/floor/StationKinds";
import { Theme } from "../ui/Theme";
import { button, html, svg } from "./EditorElements";
import { ToolBox } from "./ToolBox";

/** How far the pointer can slip, in pixels, and still be clicking. */
const CLICK_SLIP = 4;
/** How near things draw each other in, in pixels. */
const SNAP_PIXELS = 10;
const ZOOM_STEP = 1.25;
/** How much one notch of a mouse wheel zooms. */
const WHEEL_ZOOM = 0.0015;
/** How far an arrow key moves whatever is chosen, in metres, alone and with Shift. */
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

/** What a drag does: move the plan, move a part, bend a side, or use the tool in hand. */
type DragKind = "pan" | "move" | "bend" | "tool";

/** A pointer that is down on the plan. */
interface Press {
    readonly pointerId: number;
    readonly kind: DragKind;
    readonly start: ScreenPoint;
    last: ScreenPoint;
    hasMoved: boolean;
    /** What the press began on. */
    readonly part: MapPart | null;
    /** The map as it was, and where on it the press began. */
    readonly map: CasinoMap;
    readonly from: FloorPoint;
}

/** One part of the map as the plan shows it. */
interface DrawnPart {
    readonly part: MapPart;
    readonly look: string;
    readonly shapes: readonly SVGElement[];
}

function colorOf(kind: StationKindId): string {
    const { model } = STATION_KINDS[kind];
    switch (model.type) {
        case "round-ended-table":
        case "craps-table":
            return model.felt;
        case "slot-machine":
        case "touch-slot":
            return model.color;
        case "blackjack-table":
            return Theme.color.felt;
        case "pool-table":
            return Theme.color.felt;
        case "concierge-desk":
        case "dartboard":
        case "board-table":
            return Theme.color.walnut;
    }
}

/** Parts of one kind. Each keeps its element from one drawing to the next, so that it keeps the keyboard's focus. */
class PartLayer {
    public readonly element = svg("g");
    private readonly elements = new Map<string, SVGGElement>();

    public show(map: CasinoMap, parts: readonly DrawnPart[]): void {
        const gone = new Set(this.elements.keys());
        for (const { part, look, shapes } of parts) {
            const key = JSON.stringify(part);
            gone.delete(key);
            let element = this.elements.get(key);
            if (element === undefined) {
                element = svg("g", { class: look, "data-part": key, tabindex: 0, role: "button" });
                this.elements.set(key, element);
                this.element.append(element);
            }
            const name = nameOf(map, part);
            element.setAttribute("aria-label", name);
            element.replaceChildren(svg("title", {}, name), ...shapes);
        }
        for (const key of gone) {
            this.elements.get(key)?.remove();
            this.elements.delete(key);
        }
    }
}

/** The casino from above, to find, choose and move things on. */
export class PlanPanel {
    public readonly element: HTMLElement;
    private readonly drawing = svg("svg", { role: "group", "aria-label": "Plan of the casino", tabindex: 0 });
    private readonly world = svg("g");
    private readonly rooms = new PartLayer();
    private readonly nooks = new PartLayer();
    private readonly doorways = new PartLayer();
    private readonly stations = new PartLayer();
    /** The corners and sides of the chosen room or nook. */
    private readonly handles = new PartLayer();
    private readonly problems = svg("g", { class: "marks", "aria-hidden": "true" });
    private readonly nameLayer = svg("g", { class: "names", "aria-hidden": "true" });
    private readonly entrance = svg("path", { class: "entrance" });
    private readonly eyes = svg("path", { class: "eyes", d: "M0 0.7L0.45 -0.45L0 -0.2L-0.45 -0.45Z" });
    private drawnMap: CasinoMap | null = null;
    private view: PlanView | null = null;
    private press: Press | null = null;

    /**
     * @param onVisit Called with a place that was double-clicked, to look at it in 3D.
     * @param onOtherKey Called with a key that means nothing to the plan. Returns true if it did something.
     */
    constructor(
        private readonly session: MapSession,
        private readonly tools: ToolBox,
        onVisit: (place: FloorPoint) => void,
        private readonly onOtherKey: (event: KeyboardEvent) => boolean,
    ) {
        this.world.append(
            this.rooms.element,
            this.nooks.element,
            this.entrance,
            this.doorways.element,
            this.stations.element,
            this.nameLayer,
            this.handles.element,
            this.problems,
            this.eyes,
        );
        this.drawing.append(this.world);
        this.element = html(
            "section",
            { class: "pane", "aria-label": "Plan" },
            this.drawing,
            // Where Enter uses the tool in hand.
            html("div", { class: "aim", "aria-hidden": "true" }),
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
        this.drawing.addEventListener("contextmenu", (event) => event.preventDefault());
        this.drawing.addEventListener("dblclick", (event) => {
            if (this.tools.isChoosing) {
                onVisit(this.placeAt(this.pointOf(event)));
            }
        });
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

    /** Marks where something is wrong. */
    public showProblems(problems: readonly MapProblem[]): void {
        this.problems.replaceChildren(
            ...problems.map(({ place, mustFix }) =>
                svg("path", { class: mustFix ? "must-fix" : "worth-a-look", d: dot(place) }),
            ),
        );
    }

    /** Puts a place in the middle of the plan. */
    public goTo(centre: FloorPoint): void {
        if (this.view !== null) {
            this.view = { ...this.view, centre };
            this.place();
        }
    }

    public focus(): void {
        this.drawing.focus();
    }

    public showTool(): void {
        this.element.classList.toggle("has-tool", !this.tools.isChoosing);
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
        const hadFocus = this.drawing.contains(document.activeElement);
        this.drawnMap = map;
        const hasNewRooms = last?.rooms !== map.rooms || last.nooks !== map.nooks || last.dressing !== map.dressing;
        if (hasNewRooms || last?.doorways !== map.doorways) {
            this.drawRooms(map);
            this.doorways.show(
                map,
                map.doorways.map((doorway, index) => ({
                    part: { kind: "doorway", index },
                    look: "doorway",
                    shapes: [svg("path", { d: svgPath([pathOfDoorway(map, doorway)]) })],
                })),
            );
        }
        if (last?.spawn !== map.spawn) {
            const { x, z, heading } = map.spawn;
            this.entrance.setAttribute("d", "M0 0.6V-0.5M-0.35 0.25L0 0.6L0.35 0.25");
            this.entrance.setAttribute("transform", `translate(${x} ${z}) rotate(${-heading})`);
        }
        if (last?.stations !== map.stations) {
            this.stations.show(map, map.stations.map(drawnStation));
        }
        if (hasNewRooms || last?.stations !== map.stations) {
            this.nameLayer.replaceChildren(
                ...[...map.rooms, ...map.nooks].map((area) => label(area.name, placeForName(area, map), NAME_SIZE)),
            );
        }
        this.handles.show(map, handlesOf(areaIn(map, selection)));
        this.world.querySelectorAll("[data-part]").forEach((element) => {
            element.setAttribute("aria-pressed", String(isSamePart(partOf(element), selection)));
        });
        if (hadFocus) {
            this.followSelection();
        }
    }

    /** Keeps the focus on what is chosen, and on the plan if the part that had it is gone. */
    private followSelection(): void {
        const chosen = this.world.querySelector<SVGElement>('[data-part][aria-pressed="true"]');
        if (chosen !== null) {
            chosen.focus();
        } else if (!this.drawing.contains(document.activeElement)) {
            this.focus();
        }
    }

    private drawRooms(map: CasinoMap): void {
        const { rooms } = layOutFloor(map).layout;
        this.rooms.show(
            map,
            rooms.map(({ id, enclosure, outline, walls, look }) => ({
                part: { kind: "room", id },
                look: "room",
                shapes: [
                    svg("path", { class: "area", d: `${svgPath(outline.sides)}Z`, fill: look.wall }),
                    svg("path", { class: `wall ${enclosure}`, d: svgPath(walls) }),
                ],
            })),
        );
        // From the map itself, so that one that sticks out of its room can still be moved back.
        this.nooks.show(
            map,
            map.nooks.map(({ id, outline }) => {
                const sides = sidesByCorner(outline);
                const dividers = sides.filter((_, index) => outline[index].divider);
                return {
                    part: { kind: "nook", id },
                    look: "nook",
                    shapes: [
                        svg("path", { class: "area", d: `${svgPath(sides)}Z`, fill: map.dressing.looks[id].wall }),
                        svg("path", { class: "divider", d: svgPath(dividers) }),
                    ],
                };
            }),
        );
    }

    /** What a press on some part does if it turns into a drag. */
    private kindOfDrag({ button: pressed, target }: PointerEvent, part: MapPart | null): DragKind {
        if (pressed !== 0) {
            return "pan";
        }
        if (!this.tools.isChoosing) {
            return "tool";
        }
        if (target instanceof Element && target.classList.contains("bend")) {
            return "bend";
        }
        // Rooms are most of the plan, so one only comes along once it is chosen. A nook does the same.
        const isArea = part?.kind === "room" || part?.kind === "nook";
        const isMovable = part !== null && (!isArea || isSamePart(part, this.session.selection));
        return isMovable ? "move" : "pan";
    }

    /** Holding Alt lets things go anywhere. */
    private snapOf({ altKey }: { altKey: boolean }): Snap {
        return { reach: altKey || this.view === null ? 0 : SNAP_PIXELS / this.view.scale };
    }

    private onDown(event: PointerEvent): void {
        if (this.press !== null) {
            return;
        }
        const part = partOf(event.target);
        const kind = this.kindOfDrag(event, part);
        const start = this.pointOf(event);
        if (kind === "move" || kind === "bend") {
            this.session.select(part);
        }
        const { map } = this.session;
        const from = this.placeAt(start);
        this.press = { pointerId: event.pointerId, kind, start, last: start, hasMoved: false, part, map, from };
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
        const { kind, part, map, from } = press;
        const snap = this.snapOf(event);
        const to = this.placeAt(point);
        if (kind === "pan") {
            this.pan(point.left - press.last.left, point.top - press.last.top);
        } else if (kind === "tool") {
            this.tools.preview(from, to, snap);
        } else if (kind === "bend" && part?.kind === "side") {
            this.session.tryOut(bendSide(map, part.id, part.index, bendTo(map, part, to, snap)));
        } else if (part !== null) {
            this.session.tryOut(dragPart(map, part, from, to, snap));
        }
        press.last = point;
    }

    private onUp(event: PointerEvent): void {
        const { press } = this;
        if (press?.pointerId !== event.pointerId) {
            return;
        }
        this.endPress();
        const { kind, part, from, hasMoved } = press;
        if (kind === "tool") {
            this.tools.use(from, hasMoved ? this.placeAt(this.pointOf(event)) : from, this.snapOf(event));
        } else if (hasMoved && kind !== "pan" && part !== null) {
            const { map } = this.session;
            this.session.change(`${kind === "bend" ? "Bend" : "Move"} ${nameOf(map, part)}`, map);
        } else if (!hasMoved && event.button === 0) {
            this.session.select(part);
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
        if (press !== null) {
            this.session.tryOut(null);
        }
        return press !== null;
    }

    private onWheel(event: WheelEvent): void {
        event.preventDefault();
        this.zoom(Math.exp(-event.deltaY * WHEEL_ZOOM), this.pointOf(event));
    }

    private onKey(event: KeyboardEvent): void {
        const isPlain = !event.ctrlKey && !event.metaKey && !event.altKey;
        if ((isPlain && this.handleKey(event)) || this.onOtherKey(event)) {
            event.preventDefault();
        }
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
                if (this.tools.isChoosing) {
                    this.session.select(partOf(target));
                } else if (this.view !== null) {
                    this.tools.use(this.view.centre, this.view.centre, this.snapOf({ altKey: false }));
                }
                return true;
            case "Escape":
                return this.cancelPress();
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

    /** Moves whatever is chosen, or the plan if that is nothing or a tool is waiting for a place. */
    private moveBy({ x, z }: FloorPoint, isBig: boolean): void {
        const { map, selection, isDragging } = this.session;
        if (selection === null || !this.tools.isChoosing) {
            this.pan(-x * PAN_STEP, z * PAN_STEP);
        } else if (!isDragging) {
            const step = isBig ? BIG_NUDGE : NUDGE;
            const moved = nudgePart(map, selection, { x: x * step, z: z * step });
            this.session.change(`Move ${nameOf(map, selection)}`, moved, `nudge ${JSON.stringify(selection)}`);
        }
    }
}

function drawnStation({ id, kind, x, z, heading }: MapStation): DrawnPart {
    const { name, space } = STATION_KINDS[kind];
    const depth = space.shape === "table" ? space.depth : space.side;
    const ahead = headingVector((heading * Math.PI) / 180);
    const front = depth / 2 + 0.3;
    const outline = outlineOfStation({ id, kind, x, z, heading });
    return {
        part: { kind: "station", id },
        look: "station",
        shapes: [
            svg("path", { d: `${svgPath(outline.sides)}Z`, fill: colorOf(kind) }),
            // Where its players stand.
            svg("circle", { cx: x - ahead.x * front, cy: z - ahead.z * front, r: 0.12 }),
            ...(space.shape === "table" ? [label(name, { x, z }, 0.42)] : []),
        ],
    };
}

/** What to take hold of to change the shape of a room or nook. Corners come last, to be on top. */
function handlesOf(area: MapRoom | MapNook | null): DrawnPart[] {
    if (area === null) {
        return [];
    }
    const { id, outline } = area;
    return [
        ...sidesByCorner(outline).map((path, index): DrawnPart => ({
            part: { kind: "side", id, index },
            look: "side",
            shapes: [
                svg("path", { d: svgPath([path]) }),
                svg("path", { class: "bend", d: dot(pointOn(path, lengthOf(path) / 2)) }),
            ],
        })),
        ...outline.map((corner, index): DrawnPart => ({
            part: { kind: "corner", id, index },
            look: "corner",
            shapes: [svg("path", { d: dot(corner) })],
        })),
    ];
}

/** Where in a room or nook its name fits, away from its tables and any nook in it: as near the top as there is space. */
function placeForName(area: MapRoom | MapNook, { nooks, stations }: CasinoMap): FloorPoint {
    const { name, outline } = area;
    const { minX, maxX, minZ, maxZ } = outlineThrough(outline).bounds;
    const x = (minX + maxX) / 2;
    const [top, bottom] = [maxZ - NAME_MARGIN, minZ + NAME_MARGIN];
    const halfWidth = (name.length * NAME_SIZE) / 4;
    const heights = Array.from(
        { length: NAME_PLACES },
        (_, index) => top + ((bottom - top) * index) / (NAME_PLACES - 1),
    );
    const inside = nooks.filter((nook) => nook !== area).map((nook) => outlineThrough(nook.outline));
    const places = heights.filter((z) => !inside.some((nook) => outlineContains(nook, { x, z })));
    const free = places.find((z) =>
        stations.every((station) => {
            const { bounds } = outlineOfStation(station, NAME_CLEARANCE);
            const isBeside = bounds.minX > x + halfWidth || bounds.maxX < x - halfWidth;
            return isBeside || bounds.minZ > z || bounds.maxZ < z;
        }),
    );
    return { x, z: free ?? top };
}

/** The part of the map that something on the plan stands for. */
function partOf(target: EventTarget | null): MapPart | null {
    const element = target instanceof Element ? target.closest<SVGElement>("[data-part]") : null;
    return JSON.parse(element?.dataset.part ?? "null");
}

/** A path with no length, which the pen draws as a dot of the same size at every zoom. */
function dot({ x, z }: FloorPoint): string {
    return `M${x} ${z}h0`;
}

/** Words that stay upright, though the plan's Z runs up and the screen's runs down. */
function label(words: string, { x, z }: FloorPoint, size: number): SVGTextElement {
    return svg("text", { transform: `translate(${x} ${z}) scale(1 -1)`, "font-size": size }, words);
}
