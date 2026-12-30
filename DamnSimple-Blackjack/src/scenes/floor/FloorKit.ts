import { Node } from "@babylonjs/core/node";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import "@babylonjs/core/Meshes/thinInstanceMesh"; // mesh.thinInstanceSetBuffer
import { FloorPoint } from "../../casino/floor/FloorGeometry";
import { insetPoints, triangulate } from "../../casino/floor/FloorOutline";
import { WallPanel } from "../../casino/floor/FloorSurfaces";
import { SCENE_UNITS_PER_METRE, StationPlacement } from "../../casino/floor/StationPlacement";
import { FLOOR_LAYER } from "../SceneLayers";

export interface MaterialLook {
    readonly color?: string;
    readonly texture?: DynamicTexture;
    /** How much of its colour or texture shows without any light, from 0 to 1. */
    readonly glow?: number;
    readonly shine?: number;
}

const MIRROR_PIXELS = 256;
const MIRROR_STRENGTH = 0.5;

/** Where a copy of a mesh stands. A mesh one metre high and wide takes its real size from its spot. */
export interface Spot extends FloorPoint {
    readonly turn?: number;
    readonly bottom?: number;
    readonly height?: number;
    readonly width?: number;
}

/** A point in a room, in metres, with the floor at height 0. */
export interface ScenePoint extends FloorPoint {
    readonly y: number;
}

interface Disposable {
    dispose(): void;
}

/** Converts metres on the floor plan to scene units. */
export function toScene(metres: number): number {
    return metres * SCENE_UNITS_PER_METRE;
}

/** Flat pieces gathered into one mesh, so that a whole room's walls draw in a few calls. */
export class SurfaceBatch {
    private readonly positions: number[] = [];
    private readonly normals: number[] = [];
    private readonly uvs: number[] = [];
    private readonly indices: number[] = [];

    /** Adds what a panel has between two heights. The texture repeats in metres. */
    public addPanel(panel: WallPanel, lowest = 0, highest = Number.POSITIVE_INFINITY): void {
        const { from, to, facings, start } = panel;
        const bottom = Math.max(panel.bottom, lowest);
        const top = Math.min(panel.top, highest);
        if (top > bottom) {
            this.addUpright(from, to, bottom, top, facings, [bottom, top], start);
        }
    }

    /** Adds an upright rectangle with the texture once from bottom to top, repeating only along it. */
    public addStrip(from: FloorPoint, to: FloorPoint, bottom: number, top: number, facing: FloorPoint): void {
        this.addUpright(from, to, bottom, top, [facing, facing], [0, 1], 0);
    }

    private addUpright(
        from: FloorPoint,
        to: FloorPoint,
        bottom: number,
        top: number,
        [facingFrom, facingTo]: readonly [FloorPoint, FloorPoint],
        [low, high]: [number, number],
        start: number,
    ): void {
        const end = start + Math.hypot(to.x - from.x, to.z - from.z);
        const [normalFrom, normalTo] = [facingFrom, facingTo].map(({ x, z }) => [x, 0, z]);
        const first = this.vertexCount;
        this.addVertex([from.x, bottom, from.z], normalFrom, [start, low]);
        this.addVertex([to.x, bottom, to.z], normalTo, [end, low]);
        this.addVertex([to.x, top, to.z], normalTo, [end, high]);
        this.addVertex([from.x, top, from.z], normalFrom, [start, high]);
        this.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }

    /**
     * Adds a rectangle that stands anywhere, with a piece of a picture on it.
     * @param corners Where the piece's bottom left, bottom right, top right and top left go.
     */
    public addPicture(
        [a, b, c, d]: readonly ScenePoint[],
        { from, to, low, high }: Record<"from" | "to" | "low" | "high", number>,
    ): void {
        const along = new Vector3(b.x - a.x, b.y - a.y, b.z - a.z);
        const normal = Vector3.Cross(along, new Vector3(d.x - a.x, d.y - a.y, d.z - a.z)).normalize();
        const first = this.vertexCount;
        for (const [{ x, y, z }, u, v] of [
            [a, from, low],
            [b, to, low],
            [c, to, high],
            [d, from, high],
        ] as const) {
            this.addVertex([x, y, z], [normal.x, normal.y, normal.z], [u, v]);
        }
        this.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }

    /** Adds a level surface of any shape that faces up or down. The texture repeats in metres. */
    public addLevel(corners: readonly FloorPoint[], height: number, faces: 1 | -1): void {
        const first = this.vertexCount;
        for (const { x, z } of corners) {
            this.addVertex([x, height, z], [0, faces, 0], [x, z]);
        }
        this.indices.push(...triangulate(corners).flatMap((triangle) => triangle.map((corner) => first + corner)));
    }

    /** Closes the space between a shape at two heights with walls that face out of it. */
    public addEdge(corners: readonly FloorPoint[], bottom: number, top: number): void {
        let start = 0;
        corners.forEach((from, index) => {
            const to = corners[(index + 1) % corners.length];
            const length = Math.hypot(to.x - from.x, to.z - from.z);
            if (length > 0) {
                const facing = { x: (to.z - from.z) / length, z: (from.x - to.x) / length };
                this.addUpright(from, to, bottom, top, [facing, facing], [bottom, top], start);
                start += length;
            }
        });
    }

    /**
     * Runs a moulding along a closed line of points.
     * @param profile Its bends, each this far inside the line and at this height, in metres.
     */
    public addMoulding(
        corners: readonly FloorPoint[],
        profile: readonly (readonly [inward: number, height: number])[],
    ): void {
        const rings = profile.map(([inward, height]) =>
            insetPoints(corners, inward).map(({ x, z }) => ({ x, y: height, z })),
        );
        for (let bend = 1; bend < rings.length; bend++) {
            this.addBand(rings[bend - 1], rings[bend]);
        }
    }

    /**
     * Joins two closed lines that have as many points as each other. It faces the inside of the lines where the second
     * is above the first, and down where the second is inside the first.
     */
    public addBand(first: readonly ScenePoint[], second: readonly ScenePoint[]): void {
        first.forEach((a, index) => {
            const next = (index + 1) % first.length;
            const [b, c, d] = [first[next], second[next], second[index]];
            const across = { x: c.x + d.x - a.x - b.x, y: c.y + d.y - a.y - b.y, z: c.z + d.z - a.z - b.z };
            const along = { x: b.x + c.x - a.x - d.x, y: b.y + c.y - a.y - d.y, z: b.z + c.z - a.z - d.z };
            const normal = [
                across.z * along.y - across.y * along.z,
                across.x * along.z - across.z * along.x,
                across.y * along.x - across.x * along.y,
            ];
            const length = Math.hypot(...normal) || 1;
            this.addQuad(
                [a, b, c, d],
                normal.map((part) => part / length),
            );
        });
    }

    /** A round bar from one point to another, open at its ends. */
    public addTube(from: ScenePoint, to: ScenePoint, radius: number, sides = 10): void {
        const [x, y, z] = [to.x - from.x, to.y - from.y, to.z - from.z];
        const length = Math.hypot(x, y, z);
        const way = new Vector3(x / length, y / length, z / length);
        const first = Vector3.Cross(way, Math.abs(way.y) > 0.9 ? Vector3.Right() : Vector3.Up()).normalize();
        const second = Vector3.Cross(way, first);
        const start = this.vertexCount;
        for (let side = 0; side <= sides; side++) {
            const angle = (side / sides) * Math.PI * 2;
            const out = first.scale(Math.cos(angle)).add(second.scale(Math.sin(angle)));
            for (const [end, along] of [
                [from, 0],
                [to, length],
            ] as const) {
                this.addVertex(
                    [end.x + out.x * radius, end.y + out.y * radius, end.z + out.z * radius],
                    [out.x, out.y, out.z],
                    [side / sides, along],
                );
            }
            if (side > 0) {
                const at = start + side * 2;
                this.indices.push(at - 2, at - 1, at + 1, at - 2, at + 1, at);
            }
        }
    }

    private addQuad(corners: readonly ScenePoint[], normal: readonly number[]): void {
        const first = this.vertexCount;
        corners.forEach(({ x, y, z }) => this.addVertex([x, y, z], normal, [x + z, y]));
        this.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }

    private get vertexCount(): number {
        return this.positions.length / 3;
    }

    /** Positions are in metres. */
    private addVertex(position: readonly number[], normal: readonly number[], uv: readonly number[]): void {
        this.positions.push(...position.map(toScene));
        this.normals.push(...normal);
        this.uvs.push(...uv);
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

/**
 * Painted textures by what is on them. Painting takes much longer than building a room's walls, so the map
 * editor, which builds the rooms anew after each change, keeps the textures from one time to the next.
 */
export class TextureShelf {
    private readonly textures = new Map<string, DynamicTexture>();
    private readonly taken = new Set<string>();

    /** @param key Tells everything about the picture, because two that share a key share a texture. */
    public take(key: string, paint: () => DynamicTexture): DynamicTexture {
        const texture = this.textures.get(key) ?? paint();
        this.textures.set(key, texture);
        this.taken.add(key);
        return texture;
    }

    /** Throws away whatever was not taken since the last time. */
    public clearUnused(): void {
        for (const [key, texture] of this.textures) {
            if (!this.taken.has(key)) {
                texture.dispose();
                this.textures.delete(key);
            }
        }
        this.taken.clear();
    }

    public dispose(): void {
        this.taken.clear();
        this.clearUnused();
    }
}

/** Makes the floor's meshes and materials, and remembers them all so that leaving the floor removes every one. */
export class FloorKit {
    private readonly root: TransformNode;
    private readonly owned: Disposable[] = [];

    private readonly shelf: TextureShelf;

    /** @param shelf Textures that outlive this kit. Without it, the kit keeps its own. */
    constructor(
        public readonly scene: Scene,
        shelf?: TextureShelf,
    ) {
        this.root = new TransformNode("floorRoot", scene);
        this.owned.push(this.root);
        this.shelf = shelf ?? this.own(new TextureShelf());
    }

    public own<T extends Disposable>(item: T): T {
        this.owned.push(item);
        return item;
    }

    /** Puts the floor's root somewhere else. Do it first, because some of what hangs from it never moves again. */
    public moveTo({ x, y, z, rotationY }: StationPlacement): void {
        this.root.position.set(x, y, z);
        this.root.rotation.y = rotationY;
        this.root.computeWorldMatrix(true);
    }

    /** Hangs a camera or another node from the floor's root. */
    public hang<T extends Node>(node: T): T {
        node.parent = this.root;
        return this.own(node);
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

    /** Metal that mirrors a room like this one, so that its light moves as somebody walks past. */
    public polished(name: string, look: MaterialLook): StandardMaterial {
        const material = this.material(name, look);
        const room = this.texture("mirroredRoom", MIRROR_PIXELS, MIRROR_PIXELS, paintMirroredRoom);
        room.coordinatesMode = Texture.SPHERICAL_MODE;
        room.level = MIRROR_STRENGTH;
        material.reflectionTexture = room;
        return material;
    }

    /** A picture that shines by itself and is clear wherever the texture is. */
    public lightMaterial(name: string, texture: DynamicTexture): StandardMaterial {
        const material = this.material(name, { texture, glow: 1 });
        material.opacityTexture = texture;
        return material;
    }

    /** @param name Tells everything about the picture. */
    public texture(
        name: string,
        width: number,
        height: number,
        paint: (ctx: CanvasRenderingContext2D) => void,
    ): DynamicTexture {
        return this.painted(name, () => {
            const texture = new DynamicTexture(name, { width, height }, this.scene, true);
            // Babylon types its own narrow canvas interface; the browser hands back the full 2D context.
            paint(texture.getContext() as unknown as CanvasRenderingContext2D);
            texture.hasAlpha = true;
            texture.wrapU = Texture.WRAP_ADDRESSMODE;
            texture.wrapV = Texture.WRAP_ADDRESSMODE;
            texture.update();
            return texture;
        });
    }

    /** A texture from the shelf, painted now if it is not there yet. */
    public painted(name: string, paint: () => DynamicTexture): DynamicTexture {
        return this.shelf.take(name, paint);
    }

    public surface(name: string, batch: SurfaceBatch, material: StandardMaterial): Mesh {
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

    /**
     * Draws one mesh at many spots in one call, in place of any it was drawn at before. Turns are about the
     * upright axis. Returns where each copy went.
     */
    public repeat(mesh: Mesh, spots: readonly Spot[]): Matrix[] {
        const matrices = spots.map(({ x, z, turn = 0, bottom = 0, height = 1, width = 1 }) =>
            Matrix.Compose(
                new Vector3(width, height, width),
                Quaternion.RotationAxis(Vector3.Up(), turn),
                new Vector3(toScene(x), toScene(bottom), toScene(z)),
            ),
        );
        // Without copies, Babylon would draw the mesh itself in the middle of the floor.
        mesh.setEnabled(matrices.length > 0);
        if (matrices.length > 0) {
            const buffer = new Float32Array(matrices.length * 16);
            matrices.forEach((matrix, index) => matrix.copyToArray(buffer, index * 16));
            mesh.thinInstanceSetBuffer("matrix", buffer, 16, false);
            mesh.thinInstanceRefreshBoundingInfo(true);
        }
        return matrices;
    }

    public dispose(): void {
        // Children go before the root they hang from.
        for (const item of this.owned.reverse()) {
            item.dispose();
        }
    }
}

/** A lamp overhead, brass walls, a bright line where they catch the light, and a red carpet. */
function paintMirroredRoom(ctx: CanvasRenderingContext2D): void {
    const walls = ctx.createLinearGradient(0, 0, 0, MIRROR_PIXELS);
    (
        [
            [0, "#FFF6DC"],
            [0.16, "#E9C27A"],
            [0.36, "#7A4E1C"],
            [0.47, "#D9A94F"],
            [0.52, "#FFF0C4"],
            [0.57, "#A8752C"],
            [0.74, "#3E2410"],
            [1, "#5A1016"],
        ] as const
    ).forEach(([at, color]) => walls.addColorStop(at, color));
    ctx.fillStyle = walls;
    ctx.fillRect(0, 0, MIRROR_PIXELS, MIRROR_PIXELS);
    // The corners of the room, so that the light changes sideways too.
    for (const [at, width, color] of [
        [0.2, 0.05, "rgba(40, 20, 5, 0.35)"],
        [0.42, 0.03, "rgba(255, 244, 210, 0.4)"],
        [0.7, 0.07, "rgba(40, 20, 5, 0.3)"],
        [0.86, 0.02, "rgba(255, 244, 210, 0.35)"],
    ] as const) {
        const band = ctx.createLinearGradient((at - width) * MIRROR_PIXELS, 0, (at + width) * MIRROR_PIXELS, 0);
        band.addColorStop(0, "rgba(0, 0, 0, 0)");
        band.addColorStop(0.5, color);
        band.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = band;
        ctx.fillRect(0, 0, MIRROR_PIXELS, MIRROR_PIXELS);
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
