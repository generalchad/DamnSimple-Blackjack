import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector4 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import { CHIP_DIAMETER, CHIP_THICKNESS } from "../../Constants";
import { ChipDenomination } from "../../ui/BetChips";
import { paintChipFace } from "../../ui/ChipArt";
import { Theme } from "../../ui/Theme";
import type { ChipPlacement } from "./BetLayout";

/** Pixels across one chip face; the texture holds the face and, beside it, the chip's edge. */
const FACE_PIXELS = 256;
const EDGE_INSERTS = 6;
const CHIP_TESSELLATION = 40;
/** Lifts the chips off the felt so the two never fight over the same depth. */
export const FELT_CLEARANCE = 0.002;

/** Makes the chips on a table. Every chip of one value shares its shape and paint with the others. */
export class ChipMeshes {
    private readonly templates = new Map<number, Mesh>();

    constructor(private readonly scene: Scene) {}

    /** Puts chips on a node, in place of any that it holds. */
    public place(placements: readonly ChipPlacement[], node: TransformNode): void {
        node.getChildMeshes().forEach((chip) => chip.dispose());
        placements.forEach(({ denomination, x, y, z }, index) => {
            const chip = this.templateFor(denomination).clone(`${node.name}Chip${index}`, node);
            chip.position.set(x, y, z);
            chip.setEnabled(true);
        });
    }

    /** The hidden chip that others of its value are copied from. */
    private templateFor(denomination: ChipDenomination): Mesh {
        const cached = this.templates.get(denomination.value);
        if (cached) {
            return cached;
        }
        // The cylinder's caps run u along +X, which the top-down camera shows leftward; reading u
        // backwards keeps the printed value from appearing mirrored.
        const face = new Vector4(0.5, 0, 0, 1);
        const edge = new Vector4(0.5, 0, 1, 1);
        const template = MeshBuilder.CreateCylinder(
            `chipTemplate${denomination.value}`,
            {
                diameter: CHIP_DIAMETER,
                height: CHIP_THICKNESS,
                tessellation: CHIP_TESSELLATION,
                faceUV: [face, edge, face],
            },
            this.scene,
        );
        template.material = this.createMaterial(denomination);
        template.isPickable = false;
        template.setEnabled(false);
        this.templates.set(denomination.value, template);
        return template;
    }

    private createMaterial(denomination: ChipDenomination): StandardMaterial {
        const texture = new DynamicTexture(
            `chipTexture${denomination.value}`,
            { width: FACE_PIXELS * 2, height: FACE_PIXELS },
            this.scene,
            true,
        );
        // Babylon types its own narrow canvas interface; the browser hands back the full 2D context.
        const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;
        paintChipFace(ctx, FACE_PIXELS / 2, FACE_PIXELS / 2 - 1, denomination);
        paintChipEdge(ctx, denomination);
        texture.update(false);

        const material = new StandardMaterial(`chipMaterial${denomination.value}`, this.scene);
        material.diffuseTexture = texture;
        material.specularColor = Color3.FromHexString(Theme.color.lamp).scale(0.12);
        return material;
    }

    /** Removes the shared shapes and paint. Dispose of the nodes that hold chips first. */
    public dispose(): void {
        this.templates.forEach((template) => {
            template.material?.dispose(false, true);
            template.dispose();
        });
        this.templates.clear();
    }
}

/** Paints the right half of the chip texture: the rim seen side-on, wrapped round the chip. */
function paintChipEdge(ctx: CanvasRenderingContext2D, denomination: ChipDenomination): void {
    ctx.fillStyle = denomination.face;
    ctx.fillRect(FACE_PIXELS, 0, FACE_PIXELS, FACE_PIXELS);
    const slot = FACE_PIXELS / EDGE_INSERTS;
    ctx.fillStyle = denomination.trim;
    for (let i = 0; i < EDGE_INSERTS; i++) {
        ctx.fillRect(FACE_PIXELS + i * slot + slot * 0.3, 0, slot * 0.4, FACE_PIXELS);
    }
}
