jest.mock("@babylonjs/core/Meshes/mesh", () => ({}));
jest.mock("@babylonjs/core/Meshes/mesh.vertexData", () => ({}));

import { TABLE_ARC_CENTRE_Z } from "../../../Constants";
import { buildArcSweep, Geometry } from "../TableGeometry";

type Vec = [number, number, number];

const HALF_ANGLE = 1.2;

/** Each triangle's middle, and the direction its front faces. Babylon's fronts run clockwise. */
function triangles({ positions, indices }: Geometry): { middle: Vec; front: Vec }[] {
    const at = (index: number): Vec => [positions[index * 3], positions[index * 3 + 1], positions[index * 3 + 2]];
    const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    return Array.from({ length: indices.length / 3 }, (_, i) => {
        const [a, b, c] = [at(indices[i * 3]), at(indices[i * 3 + 1]), at(indices[i * 3 + 2])];
        const [u, v] = [minus(c, a), minus(b, a)];
        return {
            middle: [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3) as Vec,
            front: [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
        };
    });
}

/** How much a triangle's front points away from the arc's centre. */
const outward = ({ middle, front }: { middle: Vec; front: Vec }) =>
    front[0] * middle[0] + front[2] * (middle[2] - TABLE_ARC_CENTRE_Z);

describe("buildArcSweep", () => {
    it("faces a flat ring upward", () => {
        const ring = buildArcSweep(
            [
                { radius: 5, height: 0 },
                { radius: 6, height: 0 },
            ],
            HALF_ANGLE,
            8,
        );
        expect(triangles(ring)).toHaveLength(16);
        expect(triangles(ring).every(({ front }) => front[1] > 0)).toBe(true);
    });

    it("faces a wall outward when its profile runs down, so a player walking up to it sees it", () => {
        const wall = buildArcSweep(
            [
                { radius: 6, height: 0 },
                { radius: 6, height: -2 },
            ],
            HALF_ANGLE,
            8,
        );
        expect(triangles(wall).every((triangle) => outward(triangle) > 0)).toBe(true);
    });

    it("faces a full circle outward all the way round", () => {
        const post = buildArcSweep(
            [
                { radius: 1, height: 0 },
                { radius: 1, height: -2 },
            ],
            Math.PI,
            12,
        );
        expect(triangles(post).every((triangle) => outward(triangle) > 0)).toBe(true);
    });

    it("closes both ends with faces that look away from the shape, and changes nothing else", () => {
        const profile = [
            { radius: 5, height: 0 },
            { radius: 5.5, height: 1 },
            { radius: 6, height: 1 },
            { radius: 6.5, height: 0 },
        ];
        const open = buildArcSweep(profile, HALF_ANGLE, 8);
        const closed = buildArcSweep(profile, HALF_ANGLE, 8, true);
        expect(closed.positions.slice(0, open.positions.length)).toEqual(open.positions);
        expect(closed.indices.slice(0, open.indices.length)).toEqual(open.indices);

        const ends = triangles(closed).slice(open.indices.length / 3);
        expect(ends).toHaveLength(4);
        for (const { middle, front } of ends) {
            const side = Math.sign(middle[0]);
            // Along the arc and away from its middle, at the end on this side.
            const away = [side * Math.cos(HALF_ANGLE), -Math.sin(HALF_ANGLE)];
            expect(front[0] * away[0] + front[2] * away[1]).toBeGreaterThan(0);
        }
    });
});
