import { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { PointerEventTypes } from "@babylonjs/core/Events/pointerEvents";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { aimMark, followHand, HandMark, readThrow } from "../../games/darts/DartHand";
import {
    BoardSpot,
    BULL_HEIGHT,
    middleOf,
    nameOfScore,
    RINGS,
    scoreAt,
    THROW_DISTANCE,
} from "../../games/darts/rules/DartBoard";
import { DARTS_IN_A_VISIT, DartsMove, DartsState } from "../../games/darts/rules/DartsEngine";
import type { DartsRules } from "../../games/darts/rules/DartsRules";
import { swayAt } from "../../games/HandSway";
import type { ShownMove } from "../../games/MatchSession";
import type { BoardCommand, BoardControls, ScreenCover } from "../../ui/MatchView";
import { Theme } from "../../ui/Theme";
import { screenAspect } from "../components/FeltView";
import { FloorKit, toScene } from "../floor/FloorKit";
import { createTableMaterials } from "../floor/RoundEndedTable";
import { createStationLight } from "../floor/StationLight";
import { FLOOR_LAYER } from "../SceneLayers";
import type { BoardHooks, MatchBoard } from "../matches/MatchBoard";
import { BOARD_Z, buildDartboard } from "./DartBoardModel";

/** The part of the board that has to stay on the screen, in metres. */
const VIEW_SIZE = 0.52;
/** How far the hand sways when it is steadied by a finger or a mouse, and when it is not, in millimetres. */
const HELD_SWAY = 7;
const FREE_SWAY = 24;
/** A finger hides what is under it, so it aims this far above itself. */
const FINGER_LIFT = 55;
const STEP = { fine: 3, fast: 14 };
const FLIGHT_SECONDS = 0.34;
const STICK_SECONDS = 0.35;
/** Time to read a visit before the next player steps up. */
const VISIT_SECONDS = 1.2;
/** Where a held dart floats, from the board towards the player, and how far below the line of sight. */
const HAND = { distance: 0.6, drop: 0.12 };

interface Flight {
    readonly to: BoardSpot;
    readonly dart: TransformNode;
    readonly isVisitOver: boolean;
    seconds: number;
}

/** A dartboard on the wall, seen from the line that players throw from. */
export class DartsBoard implements MatchBoard<DartsState, DartsMove, DartsRules> {
    public readonly camera: UniversalCamera;
    /** The middle of the board's face, with the player on the +Z side. */
    private readonly face: TransformNode;
    private readonly darts: readonly TransformNode[];
    private readonly heldDart: TransformNode;
    private readonly sight: Mesh;
    private state: DartsState | null = null;
    private flight: Flight | null = null;
    private isOpen = false;
    /** Where the player means to throw, before the hand sways. */
    private aim: BoardSpot = middleOf(20, 3);
    private hold: { readonly pointerId: number; readonly lift: number; readonly trail: readonly HandMark[] } | null =
        null;
    private swaySeconds = 0;

    constructor(
        private readonly kit: FloorKit,
        private readonly hooks: BoardHooks<DartsMove>,
    ) {
        const { scene } = kit;
        const light = createStationLight(kit, "dartsLight");
        const meshes = buildDartboard(kit, createTableMaterials(kit));
        this.face = kit.hang(new TransformNode("dartFace", scene));
        this.face.position.set(0, toScene(BULL_HEIGHT), toScene(BOARD_Z));
        this.camera = kit.own(new UniversalCamera("dartsCamera", new Vector3(0, 0, toScene(THROW_DISTANCE)), scene));
        this.camera.parent = this.face;
        this.camera.rotation.set(0, Math.PI, 0);
        this.camera.minZ = toScene(0.05);
        this.camera.maxZ = toScene(20);
        this.camera.layerMask |= FLOOR_LAYER;
        const parts = this.createDartParts();
        this.darts = Array.from({ length: DARTS_IN_A_VISIT }, () => this.createDart(parts));
        this.heldDart = this.createDart(parts);
        this.sight = MeshBuilder.CreateTorus(
            "dartSight",
            { diameter: toScene(0.022), thickness: toScene(0.0028), tessellation: 36 },
            scene,
        );
        this.sight.rotation.x = Math.PI / 2;
        kit.place(this.sight, kit.material("dartSight", { color: Theme.color.neon, glow: 1 }));
        this.sight.parent = this.face;
        this.sight.setEnabled(false);
        const thrown = [...this.darts, this.heldDart].flatMap((dart) => dart.getChildMeshes());
        light.includedOnlyMeshes = [...meshes, ...thrown];

        const presses = scene.onPointerObservable.add(
            ({ event }) => this.onPress(event as PointerEvent),
            PointerEventTypes.POINTERDOWN,
        );
        window.addEventListener("pointermove", this.onMove);
        window.addEventListener("pointerup", this.onUp);
        window.addEventListener("pointercancel", this.onLost);
        kit.own({
            dispose: () => {
                scene.onPointerObservable.remove(presses);
                window.removeEventListener("pointermove", this.onMove);
                window.removeEventListener("pointerup", this.onUp);
                window.removeEventListener("pointercancel", this.onLost);
            },
        });
    }

    /** The point is at 0, and the dart lies along +Z behind it. */
    private createDartParts(): Mesh[] {
        const { kit } = this;
        const steel = kit.material("dartSteel", { color: "#C9CDD2", glow: 0.45, shine: 0.8 });
        const brass = kit.material("dartBarrel", { color: Theme.color.brass, glow: 0.4, shine: 0.8 });
        const flight = kit.material("dartFlight", { color: Theme.color.signRed, glow: 0.65 });
        const rod = (start: number, end: number, near: number, far: number, material = steel): Mesh => {
            const mesh = MeshBuilder.CreateCylinder(
                "dartPart",
                {
                    height: toScene(end - start),
                    diameterBottom: toScene(near * 2),
                    diameterTop: toScene(far * 2),
                    tessellation: 12,
                },
                kit.scene,
            );
            mesh.rotation.x = Math.PI / 2;
            mesh.position.z = toScene((start + end) / 2);
            return kit.place(mesh, material);
        };
        const fin = (width: number, height: number): Mesh => {
            const mesh = MeshBuilder.CreateBox(
                "dartPart",
                { width: toScene(width), height: toScene(height), depth: toScene(0.034) },
                kit.scene,
            );
            mesh.position.z = toScene(0.142);
            return kit.place(mesh, flight);
        };
        const parts = [
            rod(-0.006, 0.03, 0.0006, 0.0013),
            rod(0.03, 0.082, 0.0034, 0.0034, brass),
            rod(0.082, 0.125, 0.0022, 0.0018),
            fin(0.0016, 0.036),
            fin(0.036, 0.0016),
        ];
        parts.forEach((part) => part.setEnabled(false));
        return parts;
    }

    private createDart(parts: readonly Mesh[]): TransformNode {
        const dart = this.kit.own(new TransformNode("dart", this.kit.scene));
        dart.parent = this.face;
        for (const part of parts) {
            const copy = this.kit.own(part.clone("dartPart", dart));
            copy.setEnabled(true);
            copy.isPickable = false;
        }
        dart.setEnabled(false);
        return dart;
    }

    public get controls(): BoardControls {
        return {
            act: "Throw",
            canAct: this.hold === null,
            arrows: { left: "◀", right: "▶", down: "▼", up: "▲" },
            extra: null,
            power: null,
            spin: null,
        };
    }

    public get task(): string | null {
        const { state } = this;
        if (state === null || state.thrown === 0) {
            return null;
        }
        const last = nameOfScore(scoreAt(state.darts[state.darts.length - 1]));
        return `${last}. Dart ${state.thrown + 1} of ${DARTS_IN_A_VISIT}`;
    }

    public get isMoving(): boolean {
        return this.flight !== null;
    }

    public setPlayer(): void {
        // Everyone stands at the same line.
    }

    public show(state: DartsState | null): void {
        this.state = state;
        this.flight = null;
        this.layDarts(state?.darts ?? []);
    }

    private layDarts(spots: readonly BoardSpot[]): void {
        this.darts.forEach((dart, index) => {
            dart.setEnabled(index < spots.length);
            if (index < spots.length) {
                stick(dart, spots[index], index);
            }
        });
    }

    public play({ after }: ShownMove<DartsState, DartsMove>): void {
        const before = after.darts.slice(0, -1);
        this.state = after;
        this.layDarts(before);
        const dart = this.darts[before.length];
        dart.setEnabled(true);
        this.flight = {
            to: after.darts[before.length],
            dart,
            isVisitOver: after.thrown === 0 || after.winner !== null,
            seconds: 0,
        };
        this.moveFlight(this.flight);
    }

    public finish(): void {
        if (this.flight !== null) {
            this.flight = null;
            this.layDarts(this.state?.darts ?? []);
        }
    }

    public setOpen(isOpen: boolean): void {
        this.isOpen = isOpen;
        if (!isOpen) {
            this.hold = null;
        }
    }

    public run(command: BoardCommand): void {
        if (command.action === "move" || command.action === "nudge") {
            const step = command.action === "move" && !command.isFast ? STEP.fine : STEP.fast;
            const keep = (value: number): number => Math.max(-RINGS.board, Math.min(RINGS.board, value));
            this.aim = {
                right: keep(this.aim.right + command.right * step),
                up: keep(this.aim.up + command.up * step),
            };
        } else if (command.action === "act") {
            this.throwAt(this.swayed(this.aim, FREE_SWAY));
        }
    }

    private swayed({ right, up }: BoardSpot, reach: number): BoardSpot {
        const sway = swayAt(this.swaySeconds, reach);
        return { right: right + sway.right, up: up + sway.up };
    }

    private throwAt({ right, up }: BoardSpot): void {
        if (this.isOpen) {
            const round = (value: number): number => Math.round(Math.max(-600, Math.min(600, value)) * 10) / 10 + 0;
            this.hooks.onMove({ right: round(right), up: round(up) });
        }
    }

    /** The spot on the board that a place on the page is in front of, or null when it is in front of none. */
    private spotAt(clientX: number, clientY: number): BoardSpot | null {
        const { scene } = this.kit;
        const canvas = scene.getEngine().getInputElementClientRect();
        if (canvas === null) {
            return null;
        }
        const ray = scene.createPickingRay(clientX - canvas.left, clientY - canvas.top, Matrix.Identity(), this.camera);
        const toFace = Matrix.Invert(this.face.getWorldMatrix());
        const eye = Vector3.TransformCoordinates(ray.origin, toFace);
        const sight = Vector3.TransformNormal(ray.direction, toFace);
        const reach = -eye.z / sight.z;
        const millimetres = 1000 / toScene(1);
        return reach > 0
            ? { right: -(eye.x + sight.x * reach) * millimetres, up: (eye.y + sight.y * reach) * millimetres }
            : null;
    }

    private onPress(event: PointerEvent): void {
        if (this.isOpen && this.hold === null && event.button === 0) {
            const lift = event.pointerType === "touch" ? FINGER_LIFT : 0;
            this.hold = { pointerId: event.pointerId, lift, trail: [markOf(event)] };
            this.follow();
            this.hooks.onChange();
        }
    }

    private readonly onMove = (event: PointerEvent): void => {
        const { hold } = this;
        if (hold === null || event.pointerId !== hold.pointerId) {
            return;
        }
        const moves = event.getCoalescedEvents?.() ?? [];
        const marks = (moves.length > 0 ? moves : [event]).map(markOf);
        const trail = marks.reduce((known, mark) => followHand(known, mark), hold.trail);
        this.hold = { ...hold, trail };
        this.follow();
    };

    /** Aims where the hand was before it began to flick, because the flick itself moves it. */
    private follow(): void {
        if (this.hold !== null) {
            const { x, y } = aimMark(this.hold.trail);
            const spot = this.spotAt(x * window.innerHeight, y * window.innerHeight);
            if (spot !== null) {
                this.aim = { right: spot.right, up: spot.up + this.hold.lift };
            }
        }
    }

    private readonly onUp = ({ pointerId, timeStamp }: PointerEvent): void => {
        const { hold } = this;
        if (hold === null || pointerId !== hold.pointerId) {
            return;
        }
        const error = readThrow(hold.trail, timeStamp);
        this.hold = null;
        if (error !== null) {
            const { right, up } = this.swayed(this.aim, HELD_SWAY);
            this.throwAt({ right: right + error.right, up: up + error.up });
        }
        this.hooks.onChange();
    };

    private readonly onLost = ({ pointerId }: PointerEvent): void => {
        if (pointerId === this.hold?.pointerId) {
            this.hold = null;
            this.hooks.onChange();
        }
    };

    public update(seconds: number, cover: ScreenCover): void {
        this.swaySeconds += seconds;
        this.frame(cover);
        const canAim = this.isOpen && this.flight === null;
        this.sight.setEnabled(canAim);
        this.heldDart.setEnabled(canAim);
        if (canAim) {
            const spot = this.swayed(this.aim, this.hold === null ? FREE_SWAY : HELD_SWAY);
            this.sight.position.set(...sceneSpot(spot), toScene(0.004));
            const near = HAND.distance / THROW_DISTANCE;
            const [x, y] = sceneSpot(spot);
            this.heldDart.position.set(x * (1 - near), y * (1 - near) - toScene(HAND.drop), toScene(HAND.distance));
            this.heldDart.rotation.set(-0.06, 0, 0);
        }
        if (this.flight !== null) {
            this.flight.seconds += seconds;
            this.moveFlight(this.flight);
        }
    }

    private moveFlight(flight: Flight): void {
        const { to, dart, isVisitOver, seconds } = flight;
        const share = Math.min(1, seconds / FLIGHT_SECONDS);
        const [x, y] = sceneSpot(to);
        const near = (HAND.distance / THROW_DISTANCE) * (1 - share);
        const rise = Math.sin(share * Math.PI) * 0.05 - (1 - share) * HAND.drop;
        dart.position.set(x * (1 - near), y * (1 - near) + toScene(rise), toScene(HAND.distance * (1 - share)));
        dart.rotation.set((0.5 - share) * -0.2, 0, share * 2);
        if (share === 1) {
            stick(dart, to, this.darts.indexOf(dart));
        }
        if (seconds >= FLIGHT_SECONDS + STICK_SECONDS + (isVisitOver ? VISIT_SECONDS : 0)) {
            this.finish();
        }
    }

    /** Stands the player at the line, with the whole board between the panels. */
    private frame(cover: ScreenCover): void {
        const aspect = screenAspect(this.kit);
        const freeHeight = 1 - cover.top - cover.bottom;
        const seen = toScene(VIEW_SIZE) * Math.max(1 / freeHeight, 1 / ((1 - cover.right) * aspect));
        this.camera.fov = 2 * Math.atan(seen / 2 / toScene(THROW_DISTANCE));
        this.camera.position.x = (-cover.right / 2) * seen * aspect;
        this.camera.position.y = (-(cover.bottom - cover.top) / 2) * seen;
    }
}

/** In screen heights, so that a flick is as long on every screen. */
function markOf({ clientX, clientY, timeStamp }: PointerEvent): HandMark {
    return { x: clientX / window.innerHeight, y: clientY / window.innerHeight, timeMs: timeStamp };
}

/** The player's right is toward -X. */
function sceneSpot({ right, up }: BoardSpot): [number, number] {
    return [toScene(-right / 1000), toScene(up / 1000)];
}

/** Sticks a dart in the board, its tail a little up. No two hang quite the same way. */
function stick(dart: TransformNode, spot: BoardSpot, index: number): void {
    dart.position.set(...sceneSpot(spot), 0);
    dart.rotation.set(-0.1 - index * 0.04, (index - 1) * 0.07, 0.4 + index);
}
