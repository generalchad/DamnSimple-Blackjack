import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { FloorPoint } from "../../casino/floor/FloorGeometry";
import { paintStarburst } from "../../ui/Motifs";
import { Theme } from "../../ui/Theme";
import { FloorKit, toScene } from "./FloorKit";

const RADIUS = 0.5;
const HEIGHT = 0.012;
const PIXELS = 256;
/** Radians each second. */
const SPIN = 1.2;
/** Over the lamplight and shadows that lie on the carpet. */
const DRAW_ORDER = 3;

function paintMarker(ctx: CanvasRenderingContext2D): void {
    const middle = PIXELS / 2;
    ctx.shadowColor = Theme.color.bulbGlow;
    ctx.shadowBlur = 14;
    // The ring tells it from the stars in the carpet.
    ctx.strokeStyle = Theme.color.bulbLit;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(middle, middle, middle * 0.84, 0, Math.PI * 2);
    ctx.stroke();
    paintStarburst(ctx, middle, middle, middle * 0.72, middle * 0.2, 8, Theme.color.mustard);
    ctx.shadowBlur = 0;
    paintStarburst(ctx, middle, middle, middle * 0.45, middle * 0.12, 8, Theme.color.signFace);
}

/** A starburst on the carpet where the player is walking to. */
export class WalkMarker {
    private readonly mesh: Mesh;

    constructor(kit: FloorKit) {
        const texture = kit.texture("walkMarker", PIXELS, PIXELS, paintMarker);
        this.mesh = kit.place(
            MeshBuilder.CreateGround(
                "walkMarker",
                { width: toScene(RADIUS * 2), height: toScene(RADIUS * 2) },
                kit.scene,
            ),
            kit.lightMaterial("walkMarker", texture),
        );
        this.mesh.position.y = toScene(HEIGHT);
        this.mesh.alphaIndex = DRAW_ORDER;
        this.mesh.isVisible = false;
    }

    public update(target: FloorPoint | null, seconds: number): void {
        this.mesh.isVisible = target !== null;
        if (target !== null) {
            this.mesh.position.x = toScene(target.x);
            this.mesh.position.z = toScene(target.z);
            this.mesh.rotation.y += SPIN * seconds;
        }
    }
}
