import { REST } from "./CharacterBones";
import { onRing, Ring } from "./Lofts";
import { ModelMesh, ModelSpot, PictureArea } from "./ModelMesh";
import type { Point } from "../Space";

/** What makes one head differ from another. Shares of the usual size, unless it says otherwise. */
export interface HeadShape {
    readonly size: number;
    readonly jaw: number;
    readonly cheeks: number;
    readonly chin: number;
    readonly nose: { readonly length: number; readonly width: number };
    /** How far the brow stands out over the eyes, in metres. */
    readonly brow: number;
    readonly ears: number;
    readonly lips: number;
    /** How far the cheeks hang out beside the chin, in metres. */
    readonly jowls?: number;
}

const HEAD_BONES = [["head", 1]] as const;
const DEGREE = Math.PI / 180;
/** The face is painted as it is seen from the front, as far round as this. */
const FACE_COLUMNS = [-74, -56, -41, -28, -18, -9, 0, 9, 18, 28, 41, 56, 74];
const BACK_COLUMNS = [74, 92, 114, 138, 162, 180, 198, 222, 246, 268, 286];
/** What the picture of a face shows, in metres from the middle of the head. */
export const FACE_VIEW = { halfWidth: 0.082, top: 0.132, bottom: -0.112 };

/** How high above the middle of the head: how wide it is there, and how deep. */
const PROFILE = [
    [-0.112, 0.026, 0.028, 0.006, 2],
    [-0.106, 0.036, 0.07, 0.012, 2],
    [-0.094, 0.047, 0.086, 0.024, 2.1],
    [-0.078, 0.057, 0.09, 0.042, 2.2],
    [-0.062, 0.064, 0.087, 0.056, 2.3],
    [-0.053, 0.067, 0.0915, 0.064, 2.3],
    [-0.044, 0.069, 0.0895, 0.07, 2.3],
    [-0.035, 0.0705, 0.0925, 0.076, 2.3],
    [-0.022, 0.0725, 0.0885, 0.084, 2.3],
    [-0.01, 0.0745, 0.089, 0.09, 2.3],
    [0.012, 0.0765, 0.088, 0.098, 2.3],
    [0.032, 0.0765, 0.0845, 0.102, 2.4],
    [0.05, 0.0765, 0.09, 0.104, 2.4],
    [0.074, 0.077, 0.0915, 0.104, 2.3],
    [0.098, 0.0745, 0.085, 0.099, 2.2],
    [0.12, 0.066, 0.07, 0.088, 2.1],
    [0.136, 0.05, 0.05, 0.068, 2],
    [0.146, 0.026, 0.026, 0.036, 2],
    [0.1485, 0.0005, 0.0005, 0.006, 2],
] as const;

/** Rises from 0 to 1 and falls back, over so much to each side of its middle. */
function bump(at: number, middle: number, reach: number): number {
    const away = Math.abs(at - middle) / reach;
    return away >= 1 ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * away);
}

function ringOf(row: (typeof PROFILE)[number], { jaw, cheeks, chin }: HeadShape): Ring {
    const [height, wide, front, back, square] = row;
    const isLow = bump(height, -0.066, 0.06);
    const isCheek = bump(height, -0.012, 0.05);
    const width = wide * (1 + (jaw - 1) * isLow + (cheeks - 1) * isCheek);
    return {
        height,
        wide: width,
        front: front * (1 + (chin - 1) * bump(height, -0.095, 0.03)),
        back,
        square,
        bones: HEAD_BONES,
    };
}

/** Pushes the surface out for the nose, the lips and the brow, and in for the eyes. */
function sculpt({ x, y, z }: Point, { nose, brow, lips, jowls = 0 }: HeadShape): Point {
    if (z < 0.03) {
        return { x, y, z };
    }
    const aside = Math.abs(x);
    const wing = 0.017 * nose.width;
    const across = bump(aside, 0, wing * 1.25);
    const ridge = bump(aside, 0, 0.012 * nose.width + 0.004);
    const tip = bump(y, -0.0105, 0.017) * 0.0255 * nose.length;
    const bridge = bump(y, 0.02, 0.034) * 0.0145 * nose.length;
    const under = bump(y, -0.022, 0.009) * 0.009;
    const socket = bump(y, 0.03, 0.021) * bump(aside, 0.033, 0.026) * -0.0105;
    const ledge = bump(y, 0.053, 0.014) * (aside < 0.062 ? 1 : 0) * brow;
    const mouth = bump(aside, 0, 0.034) * (bump(y, -0.035, 0.008) + bump(y, -0.053, 0.009)) * 0.0035 * lips;
    const jowl = bump(y, -0.074, 0.036) * bump(aside, 0.052, 0.034) * jowls;
    const pouch = bump(y, -0.106, 0.022) * bump(aside, 0, 0.06) * jowls * 0.9;
    return {
        x: x + Math.sign(x) * jowl * 0.8,
        y,
        z: jowl + pouch + z + tip * across + bridge * ridge + under * across + socket + ledge + mouth,
    };
}

/** The surface of a bare head at a height and an angle from the front, from the middle of the head. */
export function onHead(shape: HeadShape, height: number, angle: number): Point {
    const above = Math.max(
        1,
        PROFILE.findIndex(([at]) => at >= height),
    );
    const [low, high] = [ringOf(PROFILE[above - 1], shape), ringOf(PROFILE[above], shape)];
    const share = Math.min(1, Math.max(0, (height - low.height) / (high.height - low.height)));
    const [a, b] = [onRing(low, angle), onRing(high, angle)];
    return { x: a.x + (b.x - a.x) * share, y: height, z: a.z + (b.z - a.z) * share };
}

/** Puts a spot of the head in its place on the body. */
export function onBody({ x, y, z }: Point, { size }: HeadShape): Point {
    // It grows from the chin, so that a large head still sits on its neck.
    const chin = -0.1;
    return { x: x * size, y: REST.head.y + chin + (y - chin) * size, z: z * size };
}

export function addHead(mesh: ModelMesh, shape: HeadShape, face: PictureArea, skin: PictureArea): void {
    const { halfWidth, top, bottom } = FACE_VIEW;
    const rings = PROFILE.map((row) => ringOf(row, shape));
    const spotsOf = (columns: readonly number[], paint: (at: Point) => { u: number; v: number }): ModelSpot[][] =>
        rings.map((ring) =>
            columns.map((degrees) => {
                const at = sculpt(onRing(ring, degrees * DEGREE), shape);
                return { place: onBody(at, shape), ...paint(at), bones: HEAD_BONES };
            }),
        );
    const clamp = (share: number): number => Math.min(0.995, Math.max(0.005, share));
    mesh.addGrid(
        "head",
        spotsOf(FACE_COLUMNS, ({ x, y }) => ({
            u: face.x + clamp(0.5 - x / (2 * halfWidth)) * face.width,
            v: face.y + clamp((top - y) / (top - bottom)) * face.height,
        })),
    );
    mesh.addGrid(
        "head",
        spotsOf(BACK_COLUMNS, ({ z, y }) => ({
            u: skin.x + clamp((z + 0.11) / 0.16) * skin.width,
            v: skin.y + clamp((top - y) / (top - bottom)) * skin.height,
        })),
    );
    addEars(mesh, shape, skin);
}

/** From the front edge to the back one, and from the lobe up: how far out, up and back. */
const EAR = [
    [
        [0.002, -0.022, 0.006],
        [0.006, -0.025, -0.004],
        [0.004, -0.022, -0.01],
    ],
    [
        [0.004, -0.004, 0.01],
        [0.014, -0.006, -0.012],
        [0.006, -0.006, -0.018],
    ],
    [
        [0.004, 0.014, 0.012],
        [0.02, 0.016, -0.016],
        [0.006, 0.014, -0.024],
    ],
    [
        [0.001, 0.027, 0.004],
        [0.014, 0.031, -0.01],
        [0.004, 0.026, -0.02],
    ],
] as const;

function addEars(mesh: ModelMesh, shape: HeadShape, skin: PictureArea): void {
    for (const side of [1, -1]) {
        const rows = EAR.map((row, up) =>
            row.map(([out, rise, ahead], across): ModelSpot => {
                const root = onHead(shape, 0.008, side * 92 * DEGREE);
                const at = {
                    x: root.x + side * (out * shape.ears - 0.003),
                    y: 0.008 + rise * shape.ears,
                    z: root.z - 0.012 + ahead * shape.ears,
                };
                return {
                    place: onBody(at, shape),
                    // The first row and column of the skin's lower corner is where the ears are painted.
                    u: skin.x + skin.width * (0.86 + across * 0.05),
                    v: skin.y + skin.height * (0.97 - up * 0.05),
                    bones: HEAD_BONES,
                };
            }),
        );
        mesh.addLeaf(`ear${side}`, side === 1 ? rows : rows.map((row) => [...row].reverse()));
    }
}
