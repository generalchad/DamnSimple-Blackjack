import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import "@babylonjs/core/Meshes/thinInstanceMesh"; // mesh.thinInstanceAdd
import { FloorPoint } from "../../casino/floor/FloorGeometry";
import { SCENE_UNITS_PER_METRE } from "../../casino/floor/StationPlacement";
import { FLOOR_LAYER } from "../SceneLayers";

export interface MaterialLook {
    readonly color?: string;
    readonly texture?: DynamicTexture;
    /** How much of its colour or texture shows without any light, from 0 to 1. */
    readonly glow?: number;
    readonly shine?: number;
}

interface Disposable {
    dispose(): void;
}

/** Converts metres on the floor plan to scene units. */
export function toScene(metres: number): number {
    return metres * SCENE_UNITS_PER_METRE;
}

/** Flat rectangles gathered into one mesh, so that a whole room's walls draw in a few calls. */
export class QuadBatch {
    private readonly positions: number[] = [];
    private readonly normals: number[] = [];
    private readonly uvs: number[] = [];
    private readonly indices: number[] = [];

    /** Adds an upright rectangle over a line on the floor. The texture repeats in metres. */
    public addWall(from: FloorPoint, to: FloorPoint, bottom: number, top: number, facing: FloorPoint): void {
        this.addUpright(from, to, bottom, top, facing, [bottom, top]);
    }

    /** Adds an upright rectangle with the texture once from bottom to top, repeating only along it. */
    public addStrip(from: FloorPoint, to: FloorPoint, bottom: number, top: number, facing: FloorPoint): void {
        this.addUpright(from, to, bottom, top, facing, [0, 1]);
    }

    private addUpright(
        from: FloorPoint,
        to: FloorPoint,
        bottom: number,
        top: number,
        facing: FloorPoint,
        [low, high]: [number, number],
    ): void {
        const length = Math.hypot(to.x - from.x, to.z - from.z);
        this.add(
            [
                [from.x, bottom, from.z, 0, low],
                [to.x, bottom, to.z, length, low],
                [to.x, top, to.z, length, high],
                [from.x, top, from.z, 0, high],
            ],
            [facing.x, 0, facing.z],
        );
    }

    /** Adds a level rectangle that faces up or down. */
    public addLevel(minX: number, maxX: number, minZ: number, maxZ: number, height: number, faces: 1 | -1): void {
        this.add(
            [
                [minX, height, minZ, minX, minZ],
                [maxX, height, minZ, maxX, minZ],
                [maxX, height, maxZ, maxX, maxZ],
                [minX, height, maxZ, minX, maxZ],
            ],
            [0, faces, 0],
        );
    }

    /** Corners are x, y and z in metres, then the texture's u and v. */
    private add(corners: number[][], normal: number[]): void {
        const first = this.positions.length / 3;
        for (const [x, y, z, u, v] of corners) {
            this.positions.push(toScene(x), toScene(y), toScene(z));
            this.normals.push(...normal);
            this.uvs.push(u, v);
        }
        this.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }

    public applyTo(mesh: Mesh): void {
        const data = new VertexData();
        data.positions = this.positions;
        data.normals = this.normals;
        data.uvs = this.uvs;
        data.indices = this.indices;
        data.applyToMesh(mesh);
    }
}

/** Makes the floor's meshes and materials, and remembers them all so that leaving the floor removes every one. */
export class FloorKit {
    private readonly root: TransformNode;
    private readonly owned: Disposable[] = [];

    constructor(public readonly scene: Scene) {
        this.root = new TransformNode("floorRoot", scene);
        this.owned.push(this.root);
    }

    public own<T extends Disposable>(item: T): T {
        this.owned.push(item);
        return item;
    }

    /** A surface seen from either side. */
    public material(name: string, { color, texture, glow = 0, shine = 0 }: MaterialLook): StandardMaterial {
        const material = this.own(new StandardMaterial(name, this.scene));
        const tint = color === undefined ? Color3.White() : Color3.FromHexString(color);
        material.diffuseColor = tint.scale(1 - glow);
        material.specularColor = tint.scale(shine);
        material.emissiveColor = tint.scale(glow);
        material.backFaceCulling = false;
        if (texture !== undefined) {
            // This tints the glow too. An emissive texture would be added to it at full strength.
            material.diffuseTexture = texture;
        }
        return material;
    }

    /** A picture that shines by itself and is clear wherever the texture is. */
    public lightMaterial(name: string, texture: DynamicTexture): StandardMaterial {
        const material = this.material(name, { texture, glow: 1 });
        material.opacityTexture = texture;
        return material;
    }

    public texture(
        name: string,
        width: number,
        height: number,
        paint: (ctx: CanvasRenderingContext2D) => void,
    ): DynamicTexture {
        const texture = this.own(new DynamicTexture(name, { width, height }, this.scene, true));
        // Babylon types its own narrow canvas interface; the browser hands back the full 2D context.
        paint(texture.getContext() as unknown as CanvasRenderingContext2D);
        texture.hasAlpha = true;
        texture.wrapU = Texture.WRAP_ADDRESSMODE;
        texture.wrapV = Texture.WRAP_ADDRESSMODE;
        texture.update();
        return texture;
    }

    public quads(name: string, batch: QuadBatch, material: StandardMaterial): Mesh {
        const mesh = this.place(new Mesh(name, this.scene), material);
        batch.applyTo(mesh);
        mesh.freezeWorldMatrix();
        return mesh;
    }

    /** Hangs a mesh from the floor's root. Nothing on the floor is clicked by its mesh. */
    public place(mesh: Mesh, material: StandardMaterial): Mesh {
        mesh.parent = this.root;
        mesh.material = material;
        mesh.isPickable = false;
        mesh.layerMask = FLOOR_LAYER;
        return mesh;
    }

    /** Draws one mesh at many spots in one call. Turns are about the upright axis. Returns where each copy went. */
    public repeat(mesh: Mesh, spots: readonly { x: number; z: number; turn?: number }[]): Matrix[] {
        const matrices = spots.map(({ x, z, turn = 0 }) =>
            Matrix.Compose(
                Vector3.One(),
                Quaternion.RotationAxis(Vector3.Up(), turn),
                new Vector3(toScene(x), 0, toScene(z)),
            ),
        );
        mesh.thinInstanceAdd(matrices);
        mesh.thinInstanceRefreshBoundingInfo();
        return matrices;
    }

    public dispose(): void {
        // Children go before the root they hang from.
        for (const item of this.owned.reverse()) {
            item.dispose();
        }
    }
}

/** A soft round spot, solid in the middle and clear at the rim. */
export function paintSoftSpot(ctx: CanvasRenderingContext2D, size: number, color: string): void {
    const half = size / 2;
    const gradient = ctx.createRadialGradient(half, half, 0, half, half, half);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
}
