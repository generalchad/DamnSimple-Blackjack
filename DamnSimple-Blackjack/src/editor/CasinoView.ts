import { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { Engine } from "@babylonjs/core/Engines/engine";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import { EditorEyes, EyeInput, EyeMode, EyeView } from "../casino/editor/EditorEyes";
import { isSamePart, MapPart, nameOf } from "../casino/editor/MapEdits";
import { MapSession } from "../casino/editor/MapSession";
import { dragPart, Snap } from "../casino/editor/PartMoves";
import { linesOfPart, placeOfPart } from "../casino/editor/PartOutlines";
import { CasinoMap } from "../casino/floor/CasinoMap";
import { FloorPoint } from "../casino/floor/FloorGeometry";
import { FloorLayout, layOutFloor } from "../casino/floor/FloorLayout";
import { outlineContains } from "../casino/floor/FloorOutline";
import { nearestOn } from "../casino/floor/FloorPath";
import { stripAlong } from "../casino/floor/FloorSurfaces";
import { Eyes, pointAtHeight, Seen, seenThrough } from "../casino/floor/FloorTap";
import { FIELD_OF_VIEW, VIEW_DISTANCE } from "../casino/floor/FloorView";
import { WalkKeys } from "../casino/floor/WalkKeys";
import { FloorKit, SurfaceBatch, toScene } from "../scenes/floor/FloorKit";
import { FloorModel } from "../scenes/floor/FloorModel";
import { FLOOR_LAYER } from "../scenes/SceneLayers";
import { Theme } from "../ui/Theme";
import { ToolBox } from "./ToolBox";

const EYE_HEIGHT = 1.6;
const NEAREST_VIEW = 0.1;
/** The longest moment to move in one frame, so that coming back to a hidden tab does not leap ahead. */
const MAX_STEP_MS = 100;
/** How far the pointer can slip, in pixels, and still be clicking. */
const CLICK_SLIP = 4;
/** The line on the carpet round whatever is chosen, in metres. */
const OUTLINE = { gap: 0.12, halfWidth: 0.035, height: 0.02 };
/** A thing is dragged at the height it was grabbed at, but only well below the eyes. Nearer to them, it would leap about. */
const HIGHEST_GRAB = 0.4;
/** How near things draw each other in, in metres. */
const SNAP_REACH = 0.2;
/** How near the middle of a doorway a click still means the doorway, in metres. */
const DOORWAY_DEPTH = 0.3;
/** Down and up, by place on the keyboard. */
const RISE_KEYS: Readonly<Record<string, number>> = { KeyQ: -1, KeyE: 1 };

/** A pointer that is down on the view. */
interface Press {
    readonly pointerId: number;
    readonly startX: number;
    readonly startY: number;
    lastX: number;
    lastY: number;
    hasMoved: boolean;
    /** The chosen part that it drags, on which map, and where it was taken hold of. Null looks round. */
    readonly grabbed: {
        readonly part: MapPart;
        readonly map: CasinoMap;
        readonly at: FloorPoint;
        readonly height: number;
    } | null;
}

/** The casino as players see it, to walk or fly through, and to choose and move things in. */
export class CasinoView {
    public readonly scene: Scene;
    private readonly engine: Engine;
    private readonly camera: UniversalCamera;
    private readonly eyes: EditorEyes;
    private readonly walkKeys = new WalkKeys();
    private readonly riseKeys = new Set<string>();
    private layout: FloorLayout;
    private readonly model: FloorModel;
    private outlineKit: FloorKit | null = null;
    private drawnMap: CasinoMap | null = null;
    /** The map that the eyes are in. While something is dragged, they stay in the one before. */
    private enteredMap: CasinoMap;
    private outlined: { readonly map: CasinoMap; readonly part: MapPart | null } | null = null;
    private press: Press | null = null;

    /**
     * @param onLook Called in every frame with where the eyes are.
     * @param onOtherKey Called with a key that means nothing to this view. Returns true if it did something.
     */
    constructor(
        private readonly canvas: HTMLCanvasElement,
        private readonly session: MapSession,
        private readonly tools: ToolBox,
        onLook: (view: EyeView) => void,
        private readonly onOtherKey: (event: KeyboardEvent) => boolean,
    ) {
        this.engine = new Engine(canvas, true, { stencil: true }, true);
        this.scene = new Scene(this.engine);
        const page = Color3.FromHexString(Theme.color.page);
        this.scene.clearColor = new Color4(page.r, page.g, page.b, 1);
        this.camera = new UniversalCamera("editorCamera", Vector3.Zero(), this.scene);
        this.camera.fov = FIELD_OF_VIEW;
        this.camera.minZ = toScene(NEAREST_VIEW);
        this.camera.maxZ = toScene(VIEW_DISTANCE);
        this.camera.layerMask |= FLOOR_LAYER;
        this.camera.rotationQuaternion = Quaternion.Identity();

        this.layout = layOutFloor(session.map).layout;
        this.eyes = new EditorEyes(this.layout, EYE_HEIGHT);
        this.enteredMap = session.map;
        this.model = new FloorModel(this.scene);
        this.show();
        this.listen();
        this.engine.runRenderLoop(() => {
            this.show();
            this.step(Math.min(this.engine.getDeltaTime(), MAX_STEP_MS) / 1000);
            onLook(this.eyes.view);
            this.scene.render();
        });
        new ResizeObserver(() => this.engine.resize()).observe(canvas);
    }

    public get mode(): EyeMode {
        return this.eyes.mode;
    }

    public setMode(mode: EyeMode): void {
        this.eyes.setMode(mode);
    }

    public goTo(place: FloorPoint): void {
        this.eyes.goTo(place);
    }

    /** Goes to where a part of the map can be seen well. */
    public visit(part: MapPart): void {
        const place = placeOfPart(this.session.map, part);
        if (place !== null) {
            const station = part.kind === "station" ? this.layout.stations.find(({ id }) => id === part.id) : undefined;
            this.eyes.lookAt(place.centre, place.size, station?.approach);
        }
    }

    /** Goes to where a place can be seen well. */
    public lookAt(place: FloorPoint): void {
        this.eyes.lookAt(place, 0);
    }

    private listen(): void {
        const { canvas } = this;
        canvas.addEventListener("pointerdown", (event) => this.onDown(event));
        canvas.addEventListener("pointermove", (event) => this.onMove(event));
        canvas.addEventListener("pointerup", (event) => this.onUp(event));
        canvas.addEventListener("pointercancel", () => this.cancelPress());
        canvas.addEventListener("keydown", (event) => this.onKey(event));
        canvas.addEventListener("keyup", (event) => {
            this.walkKeys.release(event);
            this.riseKeys.delete(event.code);
        });
        canvas.addEventListener("blur", () => {
            this.walkKeys.releaseAll();
            this.riseKeys.clear();
        });
    }

    private step(seconds: number): void {
        this.eyes.step(seconds, this.input);
        const { position, height, heading, pitch } = this.eyes.view;
        this.camera.position.set(toScene(position.x), toScene(height), toScene(position.z));
        this.camera.rotationQuaternion = Quaternion.RotationYawPitchRoll(heading, pitch, 0);
        this.model.ceilings.forEach((ceiling) => ceiling.mesh.setEnabled(height < ceiling.height));
    }

    private get input(): EyeInput {
        const rise = [...this.riseKeys].reduce((sum, code) => sum + RISE_KEYS[code], 0);
        return { ...this.walkKeys.input, rise };
    }

    /** Draws what changed since the last frame, also while something is dragged. */
    private show(): void {
        const { map, selection, isDragging } = this.session;
        const last = this.drawnMap;
        if (map !== last) {
            this.drawnMap = map;
            this.layout = layOutFloor(map).layout;
            const hasSameRooms =
                last?.rooms === map.rooms &&
                last.nooks === map.nooks &&
                last.doorways === map.doorways &&
                last.dressing === map.dressing;
            if (hasSameRooms) {
                this.model.showStations(this.layout);
            } else {
                this.model.show(this.layout);
            }
        }
        if (!isDragging && map !== this.enteredMap) {
            this.enteredMap = map;
            this.eyes.enter(this.layout);
        }
        if (this.outlined?.map !== map || !isSamePart(this.outlined.part, selection)) {
            this.outlined = { map, part: selection };
            this.drawOutline(map, selection);
        }
    }

    private drawOutline(map: CasinoMap, part: MapPart | null): void {
        this.outlineKit?.dispose();
        this.outlineKit = null;
        const lines = part === null ? [] : linesOfPart(map, part, OUTLINE.gap);
        if (lines.length === 0) {
            return;
        }
        this.outlineKit = new FloorKit(this.scene);
        const line = new SurfaceBatch();
        lines.forEach((side) => line.addLevel(stripAlong(side, OUTLINE.halfWidth), OUTLINE.height, 1));
        const material = this.outlineKit.material("chosen", { color: Theme.color.accent, glow: 1 });
        material.disableLighting = true;
        // Drawn after everything else, so that a table does not hide it.
        this.outlineKit.surface("chosen", line, material).renderingGroupId = 1;
    }

    /** The point of the view under the pointer, from -1 at the left and bottom to 1 at the right and top. */
    private pointOf({ clientX, clientY }: MouseEvent): [number, number] {
        const { left, top, width, height } = this.canvas.getBoundingClientRect();
        return [((clientX - left) / width) * 2 - 1, 1 - ((clientY - top) / height) * 2];
    }

    private get lens(): Eyes {
        const { clientWidth, clientHeight } = this.canvas;
        return { ...this.eyes.view, fieldOfView: FIELD_OF_VIEW, aspect: clientWidth / clientHeight };
    }

    private onDown(event: PointerEvent): void {
        this.canvas.focus({ preventScroll: true });
        if (event.button !== 0 || this.press !== null) {
            return;
        }
        this.press = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            lastX: event.clientX,
            lastY: event.clientY,
            hasMoved: false,
            grabbed: this.grab(...this.pointOf(event)),
        };
        this.canvas.setPointerCapture(event.pointerId);
    }

    /** Takes hold of the chosen station or doorway, if it is what the pointer is on. */
    private grab(x: number, y: number): Press["grabbed"] {
        const { map, selection: part } = this.session;
        const seen = seenThrough(this.layout, this.lens, x, y);
        // A room fills the whole view, and a nook much of it, so dragging in one looks round.
        const isArea = part?.kind === "room" || part?.kind === "nook";
        const isHeld = this.tools.isChoosing && !isArea && isSamePart(this.partAt(seen), part);
        if (seen === null || part === null || !isHeld) {
            return null;
        }
        const height = Math.min(seen.height, this.lens.height - HIGHEST_GRAB);
        const at = pointAtHeight(this.lens, x, y, height) ?? seen.point;
        return { part, map, at, height };
    }

    private onMove(event: PointerEvent): void {
        const { press } = this;
        if (press?.pointerId !== event.pointerId) {
            return;
        }
        const { clientX, clientY } = event;
        press.hasMoved ||= Math.hypot(clientX - press.startX, clientY - press.startY) > CLICK_SLIP;
        if (!press.hasMoved) {
            return;
        }
        if (press.grabbed === null) {
            // The room follows the pointer, so dragging left looks to the right.
            const turnPerPixel = FIELD_OF_VIEW / this.canvas.clientHeight;
            this.eyes.look((press.lastX - clientX) * turnPerPixel, (press.lastY - clientY) * turnPerPixel);
        } else {
            const { part, map, at, height } = press.grabbed;
            const now = pointAtHeight(this.lens, ...this.pointOf(event), height);
            if (now !== null) {
                this.session.tryOut(dragPart(map, part, at, now, snapOf(event)));
            }
        }
        press.lastX = clientX;
        press.lastY = clientY;
    }

    private onUp(event: PointerEvent): void {
        const { press } = this;
        if (press?.pointerId !== event.pointerId) {
            return;
        }
        this.press = null;
        if (!press.hasMoved) {
            this.click(seenThrough(this.layout, this.lens, ...this.pointOf(event)), snapOf(event));
        } else if (press.grabbed !== null) {
            const { map } = this.session;
            this.session.change(`Move ${nameOf(map, press.grabbed.part)}`, map);
        }
    }

    private click(seen: Seen | null, snap: Snap): void {
        if (this.tools.isChoosing) {
            this.session.select(this.partAt(seen));
        } else if (seen !== null) {
            this.tools.use(seen.point, seen.point, snap);
        }
    }

    /** Returns true if there was a press to cancel. Whatever it dragged goes back. */
    private cancelPress(): boolean {
        const { press } = this;
        this.press = null;
        if (press !== null && press.grabbed !== null) {
            this.session.tryOut(null);
        }
        return press !== null;
    }

    private partAt(seen: Seen | null): MapPart | null {
        if (seen === null) {
            return null;
        }
        if (seen.station !== null) {
            return { kind: "station", id: seen.station.id };
        }
        const doorway = this.layout.doorways.find(({ path }) => nearestOn(path, seen.point).distance <= DOORWAY_DEPTH);
        if (doorway !== undefined) {
            return { kind: "doorway", index: doorway.number - 1 };
        }
        const nook = this.layout.nooks.find(({ outline }) => outlineContains(outline, seen.point));
        if (nook !== undefined) {
            return { kind: "nook", id: nook.id };
        }
        // A point on a wall is in neither room, but a tap there leads to a place inside.
        const room = [seen.point, seen.destination.point]
            .map((point) => this.layout.rooms.find(({ outline }) => outlineContains(outline, point)))
            .find((candidate) => candidate !== undefined);
        return room === undefined ? null : { kind: "room", id: room.id };
    }

    private onKey(event: KeyboardEvent): void {
        const isPlain = !event.ctrlKey && !event.metaKey && !event.altKey;
        if ((isPlain && this.handleKey(event)) || this.onOtherKey(event)) {
            event.preventDefault();
        }
    }

    /** Returns true if the key did something. */
    private handleKey(event: KeyboardEvent): boolean {
        if (event.key === "Escape") {
            return this.cancelPress();
        }
        if (event.code in RISE_KEYS) {
            this.riseKeys.add(event.code);
            return true;
        }
        return this.walkKeys.press(event);
    }
}

/** Holding Alt lets things go anywhere. */
function snapOf({ altKey }: PointerEvent): Snap {
    return { reach: altKey ? 0 : SNAP_REACH };
}
