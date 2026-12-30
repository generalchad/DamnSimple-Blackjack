import type { Point } from "../Space";
import { BoneShares, BONES } from "./CharacterBones";

/** A part of the character's picture, in its pixels from the top left. */
export interface PictureArea {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

/** A corner of the model. `u` and `v` are pixels of the picture. */
export interface ModelSpot {
    readonly place: Point;
    readonly u: number;
    readonly v: number;
    readonly bones: BoneShares;
}

export interface ModelData {
    readonly positions: readonly number[];
    readonly normals: readonly number[];
    /** From 0 to 1, with 0 at the bottom of the picture. */
    readonly uvs: readonly number[];
    readonly indices: readonly number[];
    /** Four to a corner. */
    readonly boneIndices: readonly number[];
    readonly boneShares: readonly number[];
}

/** How many pixels the picture of a character has. */
export const PICTURE_SIZE = { width: 512, height: 640 };
const BONES_PER_SPOT = 4;

/** Collects the surfaces of a character. */
export class ModelMesh {
    private readonly spots: { readonly spot: ModelSpot; readonly piece: string }[] = [];
    private readonly indices: number[] = [];

    /**
     * Adds a grid of spots. The rows go up, and the spots of a row go to the character's right as they are seen from
     * the front, or else the surface faces inward.
     * @param piece Surfaces of one piece are smooth where they meet.
     */
    public addGrid(piece: string, rows: readonly (readonly ModelSpot[])[]): void {
        const first = this.spots.length;
        const across = rows[0].length;
        rows.forEach((row) => row.forEach((spot) => this.spots.push({ spot, piece })));
        for (let row = 0; row + 1 < rows.length; row++) {
            for (let column = 0; column + 1 < across; column++) {
                const a = first + row * across + column;
                const [b, c, d] = [a + 1, a + 1 + across, a + across];
                this.indices.push(a, d, c, a, c, b);
            }
        }
    }

    /** Adds the same grid from both sides, for something as thin as a leaf. */
    public addLeaf(piece: string, rows: readonly (readonly ModelSpot[])[]): void {
        this.addGrid(piece, rows);
        this.addGrid(
            `${piece}-back`,
            rows.map((row) => [...row].reverse()),
        );
    }

    public build(): ModelData {
        const { spots, indices } = this;
        const keys = spots.map(({ spot: { place }, piece }) =>
            [piece, ...[place.x, place.y, place.z].map((at) => Math.round(at * 1e5))].join(),
        );
        const sums = new Map<string, [number, number, number]>();
        for (let corner = 0; corner < indices.length; corner += 3) {
            const [a, b, c] = [0, 1, 2].map((offset) => spots[indices[corner + offset]].spot.place);
            const [ux, uy, uz] = [c.x - a.x, c.y - a.y, c.z - a.z];
            const [vx, vy, vz] = [b.x - a.x, b.y - a.y, b.z - a.z];
            const normal = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
            for (let offset = 0; offset < 3; offset++) {
                const key = keys[indices[corner + offset]];
                const sum = sums.get(key) ?? [0, 0, 0];
                normal.forEach((part, axis) => (sum[axis] += part));
                sums.set(key, sum);
            }
        }
        const sharesOf = ({ spot }: { spot: ModelSpot }, pick: (share: BoneShares[number]) => number): number[] =>
            Array.from({ length: BONES_PER_SPOT }, (_, index) => {
                const share = spot.bones[index];
                return share === undefined ? 0 : pick(share);
            });
        return {
            positions: spots.flatMap(({ spot: { place } }) => [place.x, place.y, place.z]),
            normals: keys.flatMap((key) => {
                const [x, y, z] = sums.get(key) ?? [0, 1, 0];
                const size = Math.hypot(x, y, z) || 1;
                return [x / size, y / size, z / size];
            }),
            uvs: spots.flatMap(({ spot: { u, v } }) => [u / PICTURE_SIZE.width, 1 - v / PICTURE_SIZE.height]),
            indices,
            boneIndices: spots.flatMap((spot) => sharesOf(spot, ([bone]) => BONES.indexOf(bone))),
            boneShares: spots.flatMap((spot) => sharesOf(spot, ([, share]) => share)),
        };
    }
}
