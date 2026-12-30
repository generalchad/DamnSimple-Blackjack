import { moved, Point, squareTo, wayTo } from "../Space";
import type { BoneShares } from "./CharacterBones";
import { ModelMesh, ModelSpot, PictureArea } from "./ModelMesh";

/** One cut through a body, level with the floor. */
export interface Ring {
    readonly height: number;
    /** Half as wide as it is. */
    readonly wide: number;
    /** How far it goes to the front and to the back of its middle. */
    readonly front: number;
    readonly back: number;
    readonly x?: number;
    readonly z?: number;
    /** 2 is round, and more is closer to a box. */
    readonly square?: number;
    readonly bones: BoneShares;
    /** For a ring whose sides do not move alike: from -1 at the left to 1 at the right, and from the back to the front. */
    readonly bonesAt?: (aside: number, ahead: number) => BoneShares;
}

const full = 2 * Math.PI;

/** Where a ring is at an angle from the front, toward the character's right. */
export function onRing({ height, wide, front, back, x = 0, z = 0, square = 2 }: Ring, angle: number): Point {
    const bent = (part: number): number => Math.sign(part) * Math.abs(part) ** (2 / square);
    const [aside, ahead] = [Math.sin(angle), Math.cos(angle)];
    return { x: x + bent(aside) * wide, y: height, z: z + bent(ahead) * (ahead >= 0 ? front : back) };
}

/** The number of the first ring that is not below a height, or of the last one. Never the lowest. */
function ringAbove(rings: readonly Ring[], height: number): number {
    const above = rings.findIndex((ring) => ring.height >= height);
    return above === -1 ? rings.length - 1 : Math.max(1, above);
}

/** The ring at any height between those of a body. */
export function ringAt(rings: readonly Ring[], height: number): Ring {
    const above = ringAbove(rings, height);
    const [low, high] = [rings[above - 1], rings[above]];
    const share = Math.min(1, Math.max(0, (height - low.height) / (high.height - low.height)));
    const mix = (from: number, to: number): number => from + (to - from) * share;
    return {
        height,
        wide: mix(low.wide, high.wide),
        front: mix(low.front, high.front),
        back: mix(low.back, high.back),
        x: mix(low.x ?? 0, high.x ?? 0),
        z: mix(low.z ?? 0, high.z ?? 0),
        square: mix(low.square ?? 2, high.square ?? 2),
        bones: share < 0.5 ? low.bones : high.bones,
    };
}

/**
 * How far up the side of a body each of its rings is, as a share of the whole way. Along the body and not straight up,
 * so that a picture does not stretch where shoulders are nearly level.
 */
function sharesOf(rings: readonly Ring[]): number[] {
    let way = 0;
    const ways = rings.map((ring, index) => {
        const below = rings[index - 1] ?? ring;
        way += Math.hypot(ring.height - below.height, ring.wide - below.wide);
        return way;
    });
    return ways.map((at) => at / (way || 1));
}

/** How far up the side of a body a height is, as a share of the whole way. */
export function shareAt(rings: readonly Ring[], height: number): number {
    const shares = sharesOf(rings);
    const above = ringAbove(rings, height);
    const [low, high] = [rings[above - 1].height, rings[above].height];
    const within = Math.min(1, Math.max(0, (height - low) / (high - low)));
    return shares[above - 1] + (shares[above] - shares[above - 1]) * within;
}

/**
 * Closes a surface round rings, from the lowest to the highest. The picture's middle is at the front and its two
 * sides meet at the back.
 */
export function addRings(
    mesh: ModelMesh,
    piece: string,
    rings: readonly Ring[],
    { x, y, width, height }: PictureArea,
    sides: number,
): void {
    const shares = sharesOf(rings);
    mesh.addGrid(
        piece,
        rings.map((ring, index) =>
            Array.from({ length: sides + 1 }, (_, side): ModelSpot => {
                const share = side / sides;
                const angle = (share - 0.5) * full;
                return {
                    place: onRing(ring, angle),
                    // Seen from the front, the character's right is on the left.
                    u: x + (1 - share) * width,
                    v: y + (1 - shares[index]) * height,
                    bones: ring.bonesAt?.(Math.sin(angle), Math.cos(angle)) ?? ring.bones,
                };
            }),
        ),
    );
}

/** Closes the end of a body with a flat face. */
export function addCap(
    mesh: ModelMesh,
    piece: string,
    ring: Ring,
    faces: 1 | -1,
    at: PictureArea,
    sides: number,
): void {
    const [u, v] = [at.x + at.width / 2, at.y + at.height / 2];
    const middle: ModelSpot = { place: { x: ring.x ?? 0, y: ring.height, z: ring.z ?? 0 }, u, v, bones: ring.bones };
    const edge = Array.from({ length: sides + 1 }, (_, side): ModelSpot => ({
        place: onRing(ring, (side / sides - 0.5) * full),
        u,
        v,
        bones: ring.bones,
    }));
    const inner = edge.map(() => middle);
    mesh.addGrid(piece, faces === 1 ? [edge, inner] : [inner, edge]);
}

/** A thin rod through some points, such as the rim of a pair of glasses. With four sides, it has hard edges. */
export function addRod(
    mesh: ModelMesh,
    piece: string,
    points: readonly Point[],
    {
        thick,
        tall = thick,
        facing = { x: 0, y: 0, z: 1 },
        sides = 4,
    }: { thick: number; tall?: number; facing?: Point; sides?: number },
    { x, y, width, height }: PictureArea,
    bones: BoneShares,
): void {
    const [u, v] = [x + width / 2, y + height / 2];
    const rows = points.map((point, index) => {
        const way = wayTo(points[Math.max(0, index - 1)], points[Math.min(points.length - 1, index + 1)]);
        const out = squareTo(way, facing);
        const side = {
            x: way.y * out.z - way.z * out.y,
            y: way.z * out.x - way.x * out.z,
            z: way.x * out.y - way.y * out.x,
        };
        // The corners of a square reach as far as its sides are asked to.
        const reach = 1 / Math.cos(Math.PI / sides);
        return Array.from({ length: sides + 1 }, (_, corner): ModelSpot => {
            const turn = ((corner + 0.5) / sides) * full;
            return {
                place: moved(
                    point,
                    [side, (Math.cos(turn) * reach * tall) / 2],
                    [out, (Math.sin(turn) * reach * thick) / 2],
                ),
                u,
                v,
                bones,
            };
        });
    });
    if (sides > 4) {
        mesh.addGrid(piece, rows);
        return;
    }
    for (let face = 0; face < sides; face++) {
        mesh.addGrid(
            `${piece}-${face}`,
            rows.map((row) => [row[face], row[face + 1]]),
        );
    }
}
