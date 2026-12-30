import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { FloorKit, toScene } from "../../floor/FloorKit";
import { prefersReducedMotion } from "../../../utils/ReducedMotion";
import type { Point } from "../Space";
import { blob } from "./Painting";
import { Puff, Smoke } from "./Smoke";

const PIXELS = 64;
const COLOR = [0.86, 0.84, 0.8] as const;
const MOST_PUFFS = 240;

/** Draws the smoke of every cigar in one call. */
export class EmberSmoke {
    private readonly trails: Smoke[] = [];
    private mesh: Mesh | null = null;
    private readonly places = new Float32Array(MOST_PUFFS * 16);
    private readonly colors = new Float32Array(MOST_PUFFS * 4);

    constructor(private readonly kit: FloorKit) {}

    /** @param embers Where smoke rises now, in metres. */
    public show(embers: readonly Point[]): void {
        this.trails.length = Math.min(this.trails.length, embers.length);
        const isStill = embers.length === 0 || prefersReducedMotion();
        const seconds = this.kit.scene.getEngine().getDeltaTime() / 1000;
        const puffs = isStill
            ? []
            : embers.flatMap((ember, index) => (this.trails[index] ??= new Smoke()).step(seconds, ember));
        this.draw(puffs.slice(0, MOST_PUFFS));
    }

    private draw(puffs: readonly Puff[]): void {
        const camera = this.kit.scene.activeCamera;
        if (puffs.length === 0 || camera === null) {
            this.mesh?.setEnabled(false);
            return;
        }
        const mesh = (this.mesh ??= this.create());
        // Every puff faces the player, whichever way the room is turned.
        const toRoom = Matrix.Invert(mesh.parent?.computeWorldMatrix() ?? Matrix.IdentityReadOnly);
        const wayOf = (axis: Vector3): Vector3 =>
            Vector3.TransformNormal(camera.getDirection(axis), toRoom).normalize();
        const [right, up, ahead] = [Vector3.Right(), Vector3.Up(), Vector3.Forward()].map(wayOf);
        puffs.forEach(({ at, size, thickness }, index) => {
            const scale = toScene(size);
            [right, up, ahead].forEach((way, row) =>
                this.places.set([way.x * scale, way.y * scale, way.z * scale, 0], index * 16 + row * 4),
            );
            this.places.set([toScene(at.x), toScene(at.y), toScene(at.z), 1], index * 16 + 12);
            this.colors.set([...COLOR, thickness], index * 4);
        });
        mesh.setEnabled(true);
        mesh.thinInstanceCount = puffs.length;
        mesh.thinInstanceBufferUpdated("matrix");
        mesh.thinInstanceBufferUpdated("color");
    }

    private create(): Mesh {
        const { kit } = this;
        const picture = kit.texture("smokePuff", PIXELS, PIXELS, (ctx) =>
            blob(ctx, PIXELS / 2, PIXELS / 2, PIXELS / 2, PIXELS / 2, "#ffffff", 1),
        );
        const material = kit.lightMaterial("smoke", picture);
        material.disableLighting = true;
        const mesh = kit.place(MeshBuilder.CreatePlane("smoke", { size: 1 }, kit.scene), material);
        mesh.hasVertexAlpha = true;
        mesh.alwaysSelectAsActiveMesh = true;
        mesh.thinInstanceSetBuffer("matrix", this.places, 16, false);
        mesh.thinInstanceSetBuffer("color", this.colors, 4, false);
        return mesh;
    }
}
