import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TABLE_TOP_HEIGHT } from "../../casino/floor/StationPlacement";
import { Theme } from "../../ui/Theme";
import { createWalnutTexture } from "../components/WalnutTexture";
import { FloorKit, MaterialLook, toScene } from "./FloorKit";

export interface TableMaterials {
    readonly walnut: StandardMaterial;
    readonly brass: StandardMaterial;
    readonly leather: StandardMaterial;
}

export const FELT_LOOK: MaterialLook = { glow: 0.15, shine: 0.05 };
/** The top of the felt, in metres from the floor. */
export const FELT_HEIGHT = TABLE_TOP_HEIGHT + 0.035;

export function createBrass(kit: FloorKit): StandardMaterial {
    return kit.material("stationBrass", { color: Theme.color.brass, glow: 0.15, shine: 0.8 });
}

export function createTableMaterials(kit: FloorKit): TableMaterials {
    const grain = kit.painted("stationWalnut", () => createWalnutTexture(kit.scene, "stationWalnut"));
    return {
        walnut: kit.material("stationWalnut", { texture: grain, glow: 0.1, shine: 0.3 }),
        brass: createBrass(kit),
        leather: kit.material("stationLeather", { color: Theme.color.rail, glow: 0.4, shine: 1 }),
    };
}

export function cylinder(
    kit: FloorKit,
    material: StandardMaterial,
    size: { bottom: number; top: number; radius: number; topRadius?: number },
    x = 0,
    z = 0,
): Mesh {
    const { bottom, top, radius, topRadius = radius } = size;
    const mesh = MeshBuilder.CreateCylinder(
        "part",
        {
            height: toScene(top - bottom),
            diameterBottom: toScene(radius * 2),
            diameterTop: toScene(topRadius * 2),
            tessellation: 40,
        },
        kit.scene,
    );
    mesh.position.set(toScene(x), toScene((bottom + top) / 2), toScene(z));
    return kit.place(mesh, material);
}

export function box(
    kit: FloorKit,
    material: StandardMaterial,
    size: { width: number; depth: number; bottom: number; top: number },
    x = 0,
    z = 0,
): Mesh {
    const { width, depth, bottom, top } = size;
    const mesh = MeshBuilder.CreateBox(
        "part",
        { width: toScene(width), height: toScene(top - bottom), depth: toScene(depth) },
        kit.scene,
    );
    mesh.position.set(toScene(x), toScene((bottom + top) / 2), toScene(z));
    return kit.place(mesh, material);
}

const END_SEGMENTS = 32;

/**
 * A slab with rounded ends, `reach` from its middle to where each end starts to curve. It is all one piece, because
 * parts that overlap would show their edges on the felt. Nothing ever sees it from below, so it has no underside.
 */
export function roundEndedSlab(
    kit: FloorKit,
    material: StandardMaterial,
    reach: number,
    { radius, bottom, top }: { radius: number; bottom: number; top: number },
): Mesh {
    const positions = [0, toScene(top), 0];
    const normals = [0, 1, 0];
    const uvs = [0.5, 0.5];
    const indices: number[] = [];
    const count = 2 * (END_SEGMENTS + 1);
    const corners = Array.from({ length: count }, (_, corner) => {
        const isRightEnd = corner <= END_SEGMENTS;
        const angle = -Math.PI / 2 + (Math.PI * (corner - (isRightEnd ? 0 : 1))) / END_SEGMENTS;
        const [outX, outZ] = [Math.cos(angle), Math.sin(angle)];
        return { outX, outZ, x: (isRightEnd ? reach : -reach) + radius * outX, z: radius * outZ };
    });
    const addRing = (height: number, isSide: boolean): number => {
        const first = positions.length / 3;
        corners.forEach(({ x, z, outX, outZ }, corner) => {
            positions.push(toScene(x), toScene(height), toScene(z));
            normals.push(...(isSide ? [outX, 0, outZ] : [0, 1, 0]));
            uvs.push(...(isSide ? [(4 * corner) / count, height] : [x + 0.5, z + 0.5]));
        });
        return first;
    };
    const [face, upper, lower] = [addRing(top, false), addRing(top, true), addRing(bottom, true)];
    for (let corner = 0; corner < count; corner++) {
        const next = (corner + 1) % count;
        indices.push(0, face + corner, face + next);
        indices.push(lower + corner, lower + next, upper + corner, lower + next, upper + next, upper + corner);
    }
    const mesh = new Mesh("part", kit.scene);
    const data = new VertexData();
    Object.assign(data, { positions, normals, uvs, indices });
    data.applyToMesh(mesh);
    return kit.place(mesh, material);
}

/**
 * A table with rounded ends, standing on the floor. All sizes are in metres.
 * @param size `reach` is from the middle to where each end starts to curve, and `radius` is half its depth.
 */
export function buildRoundEndedTable(
    kit: FloorKit,
    { reach, radius }: { reach: number; radius: number },
    materials: TableMaterials,
    felt: StandardMaterial,
): Mesh[] {
    const top = TABLE_TOP_HEIGHT;
    const posts = [-reach * 0.75, reach * 0.75].flatMap((x) => [
        cylinder(kit, materials.walnut, { bottom: 0.05, top: 0.45, radius: 0.13, topRadius: 0.1 }, x),
        cylinder(kit, materials.walnut, { bottom: 0.45, top: top - 0.2, radius: 0.1, topRadius: 0.28 }, x),
        cylinder(kit, materials.brass, { bottom: 0, top: 0.05, radius: 0.32, topRadius: 0.28 }, x),
    ]);
    return [
        ...posts,
        roundEndedSlab(kit, materials.walnut, reach, { radius: radius - 0.06, bottom: top - 0.22, top: top - 0.07 }),
        roundEndedSlab(kit, materials.brass, reach, { radius: radius - 0.03, bottom: top - 0.07, top: top - 0.05 }),
        roundEndedSlab(kit, materials.leather, reach, { radius, bottom: top - 0.05, top: top + 0.03 }),
        roundEndedSlab(kit, felt, reach, { radius: radius - 0.14, bottom: top, top: FELT_HEIGHT }),
    ];
}
