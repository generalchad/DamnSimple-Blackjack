import { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { VIEW_DISTANCE } from "../../casino/floor/FloorView";
import type { Point } from "../figures/Space";
import { FloorKit, toScene } from "../floor/FloorKit";
import { FLOOR_LAYER } from "../SceneLayers";
import { Glance } from "../seats/Glance";
import { showSight } from "../seats/TableEyes";
import { cabinetSight, MachineView } from "./CabinetLayout";

const NEAREST_VIEW = 0.05;
/** Nobody looks farther down than this, in radians. */
const STRAIGHT_DOWN = 1.4;

/** The eyes of somebody at a slot machine. They see all of it above the panel, and can look round by dragging. */
export class MachineEyes {
    public readonly camera: UniversalCamera;
    private readonly glance: Glance;
    /** How far behind their place the eyes are now, to see enough of the machine. In metres. */
    public leansBack = 0;

    /**
     * @param eyes Where they are when the player sits upright, in metres.
     * @param coveredShare How much of the screen's height the panel covers, from the bottom.
     */
    constructor(
        kit: FloorKit,
        private readonly eyes: Point,
        private readonly view: MachineView,
        private readonly coveredShare: () => number,
    ) {
        this.camera = kit.hang(new UniversalCamera("slotCamera", Vector3.Zero(), kit.scene));
        this.camera.minZ = toScene(NEAREST_VIEW);
        this.camera.maxZ = toScene(VIEW_DISTANCE);
        this.camera.layerMask |= FLOOR_LAYER;
        this.glance = kit.own(new Glance(kit.scene, () => this.camera.fov / Math.max(1, this.screenHeight)));
    }

    /** In CSS pixels. */
    private get screenHeight(): number {
        return this.camera.getEngine().getInputElementClientRect()?.height ?? 1;
    }

    /** A press does something on the machine, so it does not turn the head. */
    public stopLooking(): void {
        this.glance.letGo();
    }

    public step(seconds: number): void {
        const engine = this.camera.getEngine();
        const aspect = engine.getRenderWidth() / Math.max(1, engine.getRenderHeight());
        const edges = { left: 0.01, right: 0.01, top: aspect < 1 ? 0.12 : 0.02, bottom: this.coveredShare() };
        const sight = cabinetSight(this.eyes, this.view, aspect, edges, this.screenHeight);
        this.leansBack = this.eyes.z - sight.eye.z;
        this.glance.step(seconds);
        const { turn, tilt } = this.glance.offset;
        const { x, y, z } = sight.eye;
        showSight(this.camera, {
            ...sight,
            eye: { x: toScene(x), y: toScene(y), z: toScene(z) },
            yaw: sight.yaw + turn,
            pitch: Math.min(STRAIGHT_DOWN, sight.pitch + tilt),
        });
    }
}
