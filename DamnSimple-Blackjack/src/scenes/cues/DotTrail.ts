import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import "@babylonjs/core/Meshes/thinInstanceMesh"; // mesh.thinInstanceSetBuffer
import type { FlatVector } from "../../casino/motion/FlatSurface";
import { Theme } from "../../ui/Theme";
import { FloorKit, toScene } from "../floor/FloorKit";

const MOST_DOTS = 90;
const DOT_RADIUS = 0.005;
/** A dot shows where the middle of a ball goes when it flies, but one on the cloth must not hide in it. */
const LIFT = 0.012;
const NUMBERS_PER_DOT = 16;

/** A row of dots through the air, which show the way that a ball is going to fly. They draw in one go. */
export class DotTrail {
    private readonly mesh: Mesh;
    private readonly buffer = new Float32Array(MOST_DOTS * NUMBERS_PER_DOT);

    /** @param parent The node the table hangs from, with its cloth at height 0. */
    constructor(kit: FloorKit, parent: TransformNode) {
        const dot = MeshBuilder.CreateSphere("hopDot", { diameter: toScene(DOT_RADIUS * 2), segments: 6 }, kit.scene);
        this.mesh = kit.place(dot, kit.material("hopDot", { color: Theme.color.bulbLit, glow: 1 }));
        this.mesh.parent = parent;
        this.mesh.isPickable = false;
        this.mesh.alwaysSelectAsActiveMesh = true;
        this.mesh.thinInstanceSetBuffer("matrix", this.buffer, NUMBERS_PER_DOT, false);
        this.hide();
    }

    /** @param points Places in metres, with their height above the cloth. */
    public show(points: readonly (FlatVector & { readonly height: number })[]): void {
        const dots = points.slice(0, MOST_DOTS);
        this.mesh.setEnabled(dots.length > 0);
        dots.forEach(({ x, z, height }, index) => {
            const row = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, toScene(x), toScene(height + LIFT), toScene(z), 1];
            this.buffer.set(row, index * NUMBERS_PER_DOT);
        });
        if (dots.length > 0) {
            this.mesh.thinInstanceCount = dots.length;
            this.mesh.thinInstanceBufferUpdated("matrix");
        }
    }

    public hide(): void {
        this.mesh.setEnabled(false);
    }
}
