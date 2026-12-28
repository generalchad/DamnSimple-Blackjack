import { DIE_FACES } from "../../../core/dice/Dice";
import { FACE_NORMALS } from "../../../core/dice/DiceMotion";
import { atlasPlace, DIE_ATLAS, PIPS, shapeDie } from "../DieShape";

const SIZE = 2;
const { positions, normals, uvs, indices } = shapeDie(SIZE, 0.3);
const pointAt = (list: number[], index: number) => list.slice(index * 3, index * 3 + 3);
const dot = (a: number[], b: number[]) => a.reduce((sum, value, axis) => sum + value * b[axis], 0);

describe("the shape of a die", () => {
    it("has as many pips on each face as its number", () => {
        expect(DIE_FACES.map((face) => PIPS[face].length)).toEqual([...DIE_FACES]);
    });

    it("stays inside its cube, with corners rounded off", () => {
        expect(Math.max(...positions.map(Math.abs))).toBeCloseTo(SIZE / 2);
        const reach = Array.from({ length: positions.length / 3 }, (_, i) => Math.hypot(...pointAt(positions, i)));
        expect(Math.max(...reach)).toBeLessThan((SIZE / 2) * Math.sqrt(3) - 0.1);
    });

    it("shows each face's pips on the side that lands on top for that number", () => {
        for (const face of DIE_FACES) {
            const { x, y, z } = FACE_NORMALS[face];
            const { column, row } = atlasPlace(face);
            for (let i = 0; i < positions.length / 3; i++) {
                if (dot(pointAt(normals, i), [x, y, z]) > 0.999) {
                    expect(Math.floor(uvs[i * 2] * DIE_ATLAS.columns)).toBe(column);
                    expect(Math.floor(uvs[i * 2 + 1] * DIE_ATLAS.rows)).toBe(row);
                }
            }
        }
    });

    it("turns every triangle the same way, so that none is see-through", () => {
        const ways = new Set<number>();
        for (let i = 0; i < indices.length; i += 3) {
            const [a, b, c] = [0, 1, 2].map((corner) => pointAt(positions, indices[i + corner]));
            const [u, v] = [b, c].map((end) => end.map((value, axis) => value - a[axis]));
            const facing = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
            ways.add(Math.sign(dot(facing, a)));
        }
        expect(ways.size).toBe(1);
    });
});
