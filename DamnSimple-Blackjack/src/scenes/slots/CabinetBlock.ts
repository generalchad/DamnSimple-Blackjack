import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { FloorKit, toScene } from "../floor/FloorKit";
import type { FrontPanel } from "./CabinetLayout";

/** A block by its limits in metres. X runs to the player's right, and Z away from them. */
export interface Block {
    readonly x?: number;
    readonly width: number;
    readonly bottom: number;
    readonly top: number;
    readonly front: number;
    readonly back: number;
}

export function buildBlock(
    kit: FloorKit,
    material: StandardMaterial,
    { x = 0, width, bottom, top, front, back }: Block,
): Mesh {
    const mesh = MeshBuilder.CreateBox(
        "slotBlock",
        { width: toScene(width), height: toScene(top - bottom), depth: toScene(back - front) },
        kit.scene,
    );
    mesh.position.set(toScene(x), toScene((bottom + top) / 2), toScene((front + back) / 2));
    return kit.place(mesh, material);
}

type PaintScreen = (ctx: CanvasRenderingContext2D, width: number, height: number) => void;

/** A picture that can be painted again. */
export interface Screen {
    readonly mesh: Mesh;
    paint(paint: PaintScreen): void;
}

/**
 * An upright picture on the front of a machine.
 * @param isClear Whether what is behind shows wherever nothing is painted.
 */
export function buildScreen(
    kit: FloorKit,
    name: string,
    { x, y, width, height }: FrontPanel,
    z: number,
    isClear: boolean,
    pixelsPerMetre: number,
): Screen {
    const [pixelsX, pixelsY] = [width, height].map((metres) => Math.round(metres * pixelsPerMetre));
    const texture: DynamicTexture = kit.texture(name, pixelsX, pixelsY, () => undefined);
    const material = isClear ? kit.lightMaterial(name, texture) : kit.material(name, { texture, glow: 1 });
    const mesh = kit.place(
        MeshBuilder.CreatePlane(name, { width: toScene(width), height: toScene(height) }, kit.scene),
        material,
    );
    mesh.position.set(toScene(x), toScene(y), toScene(z));
    return {
        mesh,
        paint: (paint) => {
            paint(texture.getContext() as unknown as CanvasRenderingContext2D, pixelsX, pixelsY);
            texture.update();
        },
    };
}
