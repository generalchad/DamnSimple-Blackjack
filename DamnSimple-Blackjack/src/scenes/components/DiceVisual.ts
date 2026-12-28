import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { DIE_FACES } from "../../core/dice/Dice";
import type { DiePose } from "../../core/dice/DiceMotion";
import { paintSoftSpot } from "../floor/FloorKit";
import { SURFACE_DRAW_ORDER } from "./CardDrawOrder";
import { atlasPlace, DIE_ATLAS, PIPS, shapeDie } from "./DieShape";

const FACE_PIXELS = 128;
const PIP_SPREAD = 0.26;
const PIP_RADIUS = 0.088;
const CORNER_SHARE = 0.17;
const SHADOW_PIXELS = 64;
const SHADOW_CLEARANCE = 0.012;
/** A die this far up, in its own sizes, throws hardly any shadow. */
const HIGHEST_SHADOW = 5;

export interface DiceLook {
    readonly size: number;
    readonly body: string;
    readonly pips: string;
}

export const RED_DICE = { body: "#C81E2C", pips: "#FFF6E4" } as const;

/** The dice on a table, wherever they are and however they are turned. Any number of them, for any dice game. */
export class DiceVisual {
    private readonly dice: readonly { readonly body: Mesh; readonly shadow: Mesh }[];
    private readonly material: StandardMaterial;
    private readonly shadowMaterial: StandardMaterial;

    /** @param felt The node the table hangs from, with its felt at height 0. */
    constructor(
        felt: TransformNode,
        count: number,
        private readonly look: DiceLook,
    ) {
        const scene = felt.getScene();
        this.material = createDieMaterial(scene, look);
        this.shadowMaterial = createShadowMaterial(scene);
        this.dice = Array.from({ length: count }, (_, index) => {
            const body = new Mesh(`die${index}`, scene);
            const data = new VertexData();
            Object.assign(data, shapeDie(look.size, look.size * CORNER_SHARE));
            data.applyToMesh(body);
            body.material = this.material;
            const shadow = MeshBuilder.CreateGround(
                `dieShadow${index}`,
                { width: look.size * 1.9, height: look.size * 1.9 },
                scene,
            );
            shadow.material = this.shadowMaterial;
            shadow.alphaIndex = SURFACE_DRAW_ORDER + 2;
            for (const mesh of [body, shadow]) {
                mesh.parent = felt;
                mesh.isPickable = false;
            }
            return { body, shadow };
        });
    }

    public show(poses: readonly DiePose[]): void {
        this.dice.forEach(({ body, shadow }, index) => {
            const { position, rotation } = poses[index];
            body.position.set(position.x, position.y, position.z);
            body.rotationQuaternion = new Quaternion(rotation.x, rotation.y, rotation.z, rotation.w);
            const height = Math.max(0, position.y / this.look.size - 0.5);
            shadow.position.set(position.x, SHADOW_CLEARANCE, position.z);
            shadow.scaling.setAll(1 + height * 0.2);
            shadow.visibility = Math.max(0, 1 - height / HIGHEST_SHADOW);
        });
    }

    public dispose(): void {
        for (const { body, shadow } of this.dice) {
            body.dispose();
            shadow.dispose();
        }
        this.material.dispose(true, true);
        this.shadowMaterial.dispose(true, true);
    }
}

function createDieMaterial(scene: Scene, { body, pips }: DiceLook): StandardMaterial {
    const { columns, rows } = DIE_ATLAS;
    const size = { width: columns * FACE_PIXELS, height: rows * FACE_PIXELS };
    const texture = new DynamicTexture("dieFaces", size, scene, true);
    // Babylon types its own narrow canvas interface; the browser hands back the full 2D context.
    const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;
    ctx.fillStyle = body;
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.fillStyle = pips;
    for (const face of DIE_FACES) {
        const { column, row } = atlasPlace(face);
        for (const [x, y] of PIPS[face]) {
            ctx.beginPath();
            ctx.arc(
                (column + 0.5 + x * PIP_SPREAD) * FACE_PIXELS,
                (row + 0.5 + y * PIP_SPREAD) * FACE_PIXELS,
                (face === 1 ? 1.35 : 1) * PIP_RADIUS * FACE_PIXELS,
                0,
                2 * Math.PI,
            );
            ctx.fill();
        }
    }
    // The canvas counts its rows from the top, as `atlasPlace` does, and a texture counts from the bottom.
    texture.update(false);
    const material = new StandardMaterial("dice", scene);
    material.diffuseTexture = texture;
    material.emissiveColor = Color3.White().scale(0.22);
    material.specularColor = Color3.White().scale(0.45);
    material.specularPower = 48;
    material.backFaceCulling = false;
    return material;
}

function createShadowMaterial(scene: Scene): StandardMaterial {
    const texture = new DynamicTexture("dieShadow", SHADOW_PIXELS, scene, true);
    paintSoftSpot(texture.getContext() as unknown as CanvasRenderingContext2D, SHADOW_PIXELS, "rgba(0, 0, 0, 0.85)");
    texture.hasAlpha = true;
    texture.update();
    const material = new StandardMaterial("dieShadow", scene);
    material.diffuseColor = Color3.Black();
    material.specularColor = Color3.Black();
    material.opacityTexture = texture;
    return material;
}
