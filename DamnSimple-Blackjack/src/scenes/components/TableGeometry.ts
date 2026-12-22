import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { Scene } from "@babylonjs/core/scene";
import { TABLE_ARC_CENTRE_Z } from "../../Constants";

/** One point of a cross-section swept round the table's arc: its distance from the arc centre and its height. */
export interface ProfilePoint {
    radius: number;
    height: number;
}

/**
 * Sweeps a cross-section round the table's arc, from `-halfAngle` to `+halfAngle` (0 points at the player).
 * U runs along the arc and V across the profile, so a texture can shade the section.
 */
export function createArcSweepMesh(
    name: string,
    profile: readonly ProfilePoint[],
    halfAngle: number,
    segments: number,
    scene: Scene,
): Mesh {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const ring = profile.length;

    for (let i = 0; i <= segments; i++) {
        const angle = -halfAngle + (2 * halfAngle * i) / segments;
        const sin = Math.sin(angle);
        const cos = Math.cos(angle);
        profile.forEach((point, k) => {
            positions.push(point.radius * sin, point.height, TABLE_ARC_CENTRE_Z + point.radius * cos);
            uvs.push(i / segments, k / (ring - 1));
        });
    }
    for (let i = 0; i < segments; i++) {
        for (let k = 0; k < ring - 1; k++) {
            const inner = i * ring + k;
            const outer = inner + 1;
            const nextInner = inner + ring;
            const nextOuter = nextInner + 1;
            pushFacingCamera(indices, inner, outer, nextOuter);
            pushFacingCamera(indices, inner, nextOuter, nextInner);
        }
    }
    return buildMesh(name, positions, uvs, indices, scene);
}

/**
 * The felt's outline: the arc out to `radius`, closed by a straight edge on the dealer's side.
 * `uvAt` maps a table position to texture coordinates, so a texture painted in table units lines up.
 */
export function createHalfMoonMesh(
    name: string,
    radius: number,
    halfAngle: number,
    segments: number,
    uvAt: (x: number, z: number) => [number, number],
    scene: Scene,
): Mesh {
    const positions: number[] = [0, 0, TABLE_ARC_CENTRE_Z];
    const uvs: number[] = [...uvAt(0, TABLE_ARC_CENTRE_Z)];
    const indices: number[] = [];

    for (let i = 0; i <= segments; i++) {
        const angle = -halfAngle + (2 * halfAngle * i) / segments;
        const x = radius * Math.sin(angle);
        const z = TABLE_ARC_CENTRE_Z + radius * Math.cos(angle);
        positions.push(x, 0, z);
        uvs.push(...uvAt(x, z));
    }
    const centre = 0;
    const first = 1;
    const last = segments + 1;
    for (let vertex = first; vertex < last; vertex++) {
        pushFacingCamera(indices, centre, vertex, vertex + 1);
    }
    // The triangle behind the centre reaches back to the straight dealer's edge.
    pushFacingCamera(indices, centre, last, first);
    return buildMesh(name, positions, uvs, indices, scene);
}

/**
 * Adds a triangle wound so its front faces the camera above the table.
 * The vertices arrive counter-clockwise when seen from above, and Babylon's default
 * culling keeps clockwise faces, so the order is reversed here. Without it the rail
 * was culled and never drew.
 */
function pushFacingCamera(indices: number[], a: number, b: number, c: number): void {
    indices.push(a, c, b);
}

function buildMesh(name: string, positions: number[], uvs: number[], indices: number[], scene: Scene): Mesh {
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    const vertexData = new VertexData();
    vertexData.positions = positions;
    vertexData.normals = normals;
    vertexData.uvs = uvs;
    vertexData.indices = indices;
    const mesh = new Mesh(name, scene);
    vertexData.applyToMesh(mesh);
    mesh.isPickable = false;
    return mesh;
}
