import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { Scene } from "@babylonjs/core/scene";
import { TABLE_ARC_CENTRE_Z } from "../../Constants";

/** One point of a cross-section swept round the table's arc: its distance from the arc centre and its height. */
export interface ProfilePoint {
    radius: number;
    height: number;
}

/** A shape as plain numbers, before Babylon makes a mesh of it. */
export interface Geometry {
    positions: number[];
    uvs: number[];
    indices: number[];
}

/**
 * Sweeps a cross-section round the table's arc, from `-halfAngle` to `+halfAngle` (0 points at the player).
 * U runs along the arc and V across the profile, so a texture can shade the section. A profile that runs
 * outward faces up, and one that runs down faces outward.
 * @param closeEnds Fills the cross-section in at both ends, so a hollow shape looks solid from there.
 */
export function buildArcSweep(
    profile: readonly ProfilePoint[],
    halfAngle: number,
    segments: number,
    closeEnds = false,
): Geometry {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const ring = profile.length;

    const addRing = (angle: number, u: number): number => {
        const first = positions.length / 3;
        profile.forEach((point, k) => {
            positions.push(
                point.radius * Math.sin(angle),
                point.height,
                TABLE_ARC_CENTRE_Z + point.radius * Math.cos(angle),
            );
            uvs.push(u, k / (ring - 1));
        });
        return first;
    };

    for (let i = 0; i <= segments; i++) {
        addRing(-halfAngle + (2 * halfAngle * i) / segments, i / segments);
    }
    for (let i = 0; i < segments; i++) {
        for (let k = 0; k < ring - 1; k++) {
            const inner = i * ring + k;
            const outer = inner + 1;
            const nextInner = inner + ring;
            const nextOuter = nextInner + 1;
            pushFrontFace(indices, inner, outer, nextOuter);
            pushFrontFace(indices, inner, nextOuter, nextInner);
        }
    }
    if (closeEnds) {
        // The ends get points of their own, so their flat faces do not soften the shading of the sweep.
        const start = addRing(-halfAngle, 0);
        const end = addRing(halfAngle, 1);
        const last = ring - 1;
        for (let k = 0; k < last - 1; k++) {
            pushFrontFace(indices, start + last, start + k + 1, start + k);
            pushFrontFace(indices, end + last, end + k, end + k + 1);
        }
    }
    return { positions, uvs, indices };
}

export function createArcSweepMesh(
    name: string,
    profile: readonly ProfilePoint[],
    halfAngle: number,
    segments: number,
    scene: Scene,
    closeEnds = false,
): Mesh {
    return buildMesh(name, buildArcSweep(profile, halfAngle, segments, closeEnds), scene);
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
        pushFrontFace(indices, centre, vertex, vertex + 1);
    }
    // The triangle behind the centre reaches back to the straight dealer's edge.
    pushFrontFace(indices, centre, last, first);
    return buildMesh(name, { positions, uvs, indices }, scene);
}

/**
 * Adds a triangle whose front is the side from which its vertices run counter-clockwise.
 * Babylon's default culling keeps clockwise faces, so the order is reversed here. Without it
 * the rail was culled and never drew.
 */
function pushFrontFace(indices: number[], a: number, b: number, c: number): void {
    indices.push(a, c, b);
}

function buildMesh(name: string, { positions, uvs, indices }: Geometry, scene: Scene): Mesh {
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
