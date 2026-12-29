import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import "@babylonjs/core/Meshes/thinInstanceMesh"; // mesh.thinInstanceSetBuffer
import type { FlatVector } from "../../casino/motion/FlatSurface";
import { FloorKit, paintSoftSpot, toScene } from "../floor/FloorKit";

export interface ShadowSpot {
    readonly place: FlatVector;
    /** In metres. */
    readonly radius: number;
}

const NUMBERS_PER_SPOT = 16;

/** Soft dark spots under things that move, which show that they touch what is below them. They draw in one go. */
export class SoftShadows {
    private readonly mesh: Mesh;
    private readonly buffer: Float32Array;

    /**
     * @param parent What the spots lie on.
     * @param height How far above it, in metres, so that they are not hidden in it.
     */
    constructor(kit: FloorKit, parent: TransformNode | null, height: number, most: number) {
        const disc = MeshBuilder.CreateDisc("softShadow", { radius: 1, tessellation: 24 }, kit.scene);
        disc.rotation.x = Math.PI / 2;
        disc.position.y = toScene(height);
        disc.bakeCurrentTransformIntoVertices();
        const material = kit.material("softShadow", { color: "#000000" });
        material.opacityTexture = kit.texture("softShadow", 128, 128, (ctx) =>
            paintSoftSpot(ctx, 128, "rgba(0, 0, 0, 0.75)"),
        );
        material.disableLighting = true;
        this.mesh = kit.place(disc, material);
        if (parent !== null) {
            this.mesh.parent = parent;
        }
        this.mesh.alwaysSelectAsActiveMesh = true;
        this.buffer = new Float32Array(most * NUMBERS_PER_SPOT);
        this.mesh.thinInstanceSetBuffer("matrix", this.buffer, NUMBERS_PER_SPOT, false);
        this.mesh.setEnabled(false);
    }

    public lay(spots: readonly ShadowSpot[]): void {
        this.mesh.setEnabled(spots.length > 0);
        spots.forEach(({ place, radius }, index) => {
            const size = toScene(radius);
            const row = [size, 0, 0, 0, 0, 1, 0, 0, 0, 0, size, 0, toScene(place.x), 0, toScene(place.z), 1];
            this.buffer.set(row, index * NUMBERS_PER_SPOT);
        });
        if (spots.length > 0) {
            this.mesh.thinInstanceCount = spots.length;
            this.mesh.thinInstanceBufferUpdated("matrix");
        }
    }
}
