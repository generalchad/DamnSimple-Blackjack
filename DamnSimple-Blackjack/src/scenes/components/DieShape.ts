import { DIE_FACES, DieFace } from "../../core/dice/Dice";
import { FACE_NORMALS, Vector } from "../../core/dice/DiceMotion";

/** The six faces share one texture, laid out in this many columns and rows. */
export const DIE_ATLAS = { columns: 3, rows: 2 } as const;

/** Where the pips of each face are, from -1 to 1 across it. */
export const PIPS: Readonly<Record<DieFace, readonly (readonly [number, number])[]>> = {
    1: [[0, 0]],
    2: [
        [-1, -1],
        [1, 1],
    ],
    3: [
        [-1, -1],
        [0, 0],
        [1, 1],
    ],
    4: [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
    ],
    5: [
        [-1, -1],
        [-1, 1],
        [0, 0],
        [1, -1],
        [1, 1],
    ],
    6: [
        [-1, -1],
        [-1, 0],
        [-1, 1],
        [1, -1],
        [1, 0],
        [1, 1],
    ],
};

export interface DieShape {
    readonly positions: number[];
    readonly normals: number[];
    readonly uvs: number[];
    readonly indices: number[];
}

/** Where a face's part of the shared texture starts, in columns and rows. */
export function atlasPlace(face: DieFace): { column: number; row: number } {
    const index = DIE_FACES.indexOf(face);
    return { column: index % DIE_ATLAS.columns, row: Math.floor(index / DIE_ATLAS.columns) };
}

/** Steps across a rounded corner. */
const CORNER_STEPS = 4;

/** A cube with round edges and corners, with each face where `FACE_NORMALS` says. */
export function shapeDie(size: number, corner: number): DieShape {
    const half = size / 2;
    const flat = half - corner;
    const bends = Array.from({ length: CORNER_STEPS + 1 }, (_, step) => flat + (corner * step) / CORNER_STEPS);
    const lines = [...[...bends].reverse().map((at) => -at), ...bends];
    const shape: DieShape = { positions: [], normals: [], uvs: [], indices: [] };
    for (const face of DIE_FACES) {
        const out = FACE_NORMALS[face];
        // Any two directions along the face will do, as long as they are square to each other.
        const across: Vector = { x: out.y, y: out.z, z: out.x };
        const up: Vector = {
            x: out.y * across.z - out.z * across.y,
            y: out.z * across.x - out.x * across.z,
            z: out.x * across.y - out.y * across.x,
        };
        const { column, row } = atlasPlace(face);
        const first = shape.positions.length / 3;
        for (const a of lines) {
            for (const b of lines) {
                const onCube = (["x", "y", "z"] as const).map(
                    (axis) => out[axis] * half + across[axis] * a + up[axis] * b,
                );
                // Points of a rounded cube are all as far as the corner's radius from a smaller, sharp one.
                const inner = onCube.map((value) => Math.min(flat, Math.max(-flat, value)));
                const away = onCube.map((value, axis) => value - inner[axis]);
                const length = Math.hypot(...away);
                const normal = away.map((value) => value / length);
                shape.normals.push(...normal);
                shape.positions.push(...inner.map((value, axis) => value + normal[axis] * corner));
                shape.uvs.push((column + a / size + 0.5) / DIE_ATLAS.columns, (row + b / size + 0.5) / DIE_ATLAS.rows);
            }
        }
        for (let i = 0; i < lines.length - 1; i++) {
            for (let j = 0; j < lines.length - 1; j++) {
                const at = first + i * lines.length + j;
                const next = at + lines.length;
                shape.indices.push(at, next, at + 1, at + 1, next, next + 1);
            }
        }
    }
    return shape;
}
