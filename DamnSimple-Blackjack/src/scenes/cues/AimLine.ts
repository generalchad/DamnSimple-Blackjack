import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { FlatVector } from "../../casino/motion/FlatSurface";
import { Theme } from "../../ui/Theme";
import { toScene } from "../floor/FloorKit";
import type { FirstHit, RoundThing } from "./FirstHit";

const LINE_WIDTH = 0.007;
const HEIGHT = 0.004;
/** How far the line shows the way of a piece that is hit. It is a help, and not the whole answer. */
const PUSH_LENGTH = 0.16;
/** How much of its way a short line shows. */
const SHORT_LENGTH = 0.42;

/** Shows where a shot goes: a line to the first thing in its way, a ring there, and the way that thing leaves. */
export class AimLine {
    private readonly material: StandardMaterial;
    private readonly line: Mesh;
    private readonly push: Mesh;
    private readonly ring: Mesh;

    constructor(private readonly felt: TransformNode) {
        const scene = felt.getScene();
        this.material = new StandardMaterial("aimLine", scene);
        this.material.disableLighting = true;
        this.material.emissiveColor = Color3.FromHexString(Theme.color.bulbLit);
        this.material.alpha = 0.75;
        this.line = this.add(MeshBuilder.CreateBox("aimLine", { size: 1 }, scene));
        this.push = this.add(MeshBuilder.CreateBox("aimPush", { size: 1 }, scene));
        this.ring = this.add(
            MeshBuilder.CreateTorus("aimRing", { diameter: 1, thickness: 0.07, tessellation: 40 }, scene),
        );
        this.hide();
    }

    private add(mesh: Mesh): Mesh {
        mesh.parent = this.felt;
        mesh.material = this.material;
        mesh.isPickable = false;
        return mesh;
    }

    private lay(mesh: Mesh, from: FlatVector, way: FlatVector, start: number, end: number): void {
        const length = Math.max(0.001, end - start);
        const middle = (start + end) / 2;
        mesh.scaling.set(toScene(LINE_WIDTH), toScene(0.001), toScene(length));
        mesh.position.set(toScene(from.x + way.x * middle), toScene(HEIGHT), toScene(from.z + way.z * middle));
        mesh.rotation.y = Math.atan2(way.x, way.z);
        mesh.setEnabled(end > start);
    }

    /**
     * @param way A unit direction.
     * @param isShort Whether it shows only the first bit of the way, and leaves the rest to the player.
     */
    public show({ position, radius }: RoundThing, way: FlatVector, hit: FirstHit, isShort = false): void {
        if (isShort) {
            const end = hit.distance - (hit.index === null ? 0 : radius);
            this.hide();
            this.lay(this.line, position, way, radius, Math.min(end, radius + SHORT_LENGTH));
            return;
        }
        const end = { x: position.x + way.x * hit.distance, z: position.z + way.z * hit.distance };
        this.showEnd({ position: end, radius }, hit.index !== null, hit.push);
        this.lay(this.line, position, way, radius, hit.distance - (hit.index === null ? 0 : radius));
    }

    /**
     * Shows only where the way ends.
     * @param push The unit direction that the thing there leaves in, or null if there is none.
     */
    public showEnd({ position, radius }: RoundThing, isHit: boolean, push: FlatVector | null): void {
        this.line.setEnabled(false);
        this.ring.setEnabled(isHit);
        this.ring.position.set(toScene(position.x), toScene(HEIGHT), toScene(position.z));
        this.ring.scaling.setAll(toScene(radius * 2));
        if (push === null) {
            this.push.setEnabled(false);
        } else {
            this.lay(this.push, position, push, radius * 3, radius * 3 + PUSH_LENGTH);
        }
    }

    public hide(): void {
        [this.line, this.push, this.ring].forEach((mesh) => mesh.setEnabled(false));
    }

    public dispose(): void {
        [this.line, this.push, this.ring].forEach((mesh) => mesh.dispose());
        this.material.dispose();
    }
}
