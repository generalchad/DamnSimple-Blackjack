import { blend, BoneName, BoneShares, REST } from "./CharacterBones";
import { addCap, addRings, Ring } from "./Lofts";
import type { ModelMesh, PictureArea } from "./ModelMesh";
import { Point } from "../Space";

/** Half widths and depths of a body in metres, clothes included. */
export interface BodyShape {
    readonly shoulders: number;
    readonly chest: readonly [wide: number, front: number, back: number];
    readonly waist: readonly [wide: number, front: number, back: number];
    readonly hips: readonly [wide: number, front: number, back: number];
    /** How far down a jacket goes, in metres below the top of the legs. */
    readonly hem: number;
    readonly upperArm: number;
    readonly lowerArm: number;
    readonly thigh: number;
    readonly shin: number;
    readonly neck: number;
}

export interface SuitAreas {
    readonly jacket: PictureArea;
    readonly sleeve: PictureArea;
    readonly trousers: PictureArea;
    readonly shoes: PictureArea;
    readonly collar: PictureArea;
    readonly cuff: PictureArea;
    readonly skin: PictureArea;
}

export const TORSO_SIDES = 22;
const LIMB_SIDES = 12;
const HIPS = REST.pelvis.y;
const SHOULDERS = REST.chest.y;

const onPelvis: BoneShares = [["pelvis", 1]];
const onChest: BoneShares = [["chest", 1]];

/** The front of a jacket lies on the thighs of somebody who sits, and its back hangs behind them. */
function skirt(share: number): (aside: number, ahead: number) => BoneShares {
    return (aside, ahead) => {
        const lifted = share * Math.min(1, Math.max(0, 0.5 + ahead * 0.9));
        const toRight = Math.min(1, Math.max(0, 0.5 + aside));
        return [
            ["pelvis", 1 - lifted],
            ["leftThigh", lifted * (1 - toRight)],
            ["rightThigh", lifted * toRight],
        ];
    };
}

/** A jacket from its hem to its collar. Its picture is painted with the same rings. */
export function jacketRings({ shoulders, chest, waist, hips, hem, neck }: BodyShape): readonly Ring[] {
    const ring = (
        height: number,
        [wide, front, back]: readonly [number, number, number],
        bones: BoneShares,
        rest: Partial<Ring> = {},
    ): Ring => ({ height, wide, front, back, bones, square: 2.3, ...rest });
    const mix = (a: BodyShape["chest"], b: BodyShape["chest"], share: number): [number, number, number] => [
        a[0] + (b[0] - a[0]) * share,
        a[1] + (b[1] - a[1]) * share,
        a[2] + (b[2] - a[2]) * share,
    ];
    const grown = ([wide, front, back]: BodyShape["chest"], by: number): [number, number, number] => [
        wide + by,
        front + by,
        back + by,
    ];
    return [
        ring(HIPS - hem, grown(hips, 0.014), onPelvis, { bonesAt: skirt(0.85) }),
        ring(HIPS - hem * 0.45, grown(hips, 0.008), onPelvis, { bonesAt: skirt(0.6) }),
        ring(HIPS + 0.04, mix(hips, waist, 0.35), onPelvis),
        ring(HIPS + 0.13, waist, blend("pelvis", "chest", 0.35)),
        ring(HIPS + 0.2, mix(waist, chest, 0.3), blend("pelvis", "chest", 0.7)),
        ring(HIPS + 0.29, mix(waist, chest, 0.8), onChest),
        ring(HIPS + 0.36, chest, onChest),
        ring(HIPS + 0.43, [shoulders, chest[1] * 0.93, chest[2] * 1.02], onChest),
        ring(SHOULDERS + 0.015, [shoulders * 0.97, chest[1] * 0.76, chest[2] * 0.92], onChest, { z: -0.006 }),
        ring(SHOULDERS + 0.045, [shoulders * 0.72, chest[1] * 0.58, chest[2] * 0.72], onChest, { z: -0.01 }),
        ring(SHOULDERS + 0.07, [neck + 0.03, neck + 0.02, neck + 0.022], onChest, { z: -0.006, square: 2 }),
        ring(SHOULDERS + 0.098, [neck + 0.014, neck + 0.004, neck + 0.018], onChest, { z: -0.004, square: 2 }),
    ];
}

export function addSuit(mesh: ModelMesh, shape: BodyShape, areas: SuitAreas): void {
    addRings(mesh, "jacket", jacketRings(shape), areas.jacket, TORSO_SIDES);
    addNeck(mesh, shape, areas);
    for (const side of ["left", "right"] as const) {
        addArm(mesh, side, shape, areas);
        addLeg(mesh, side, shape, areas);
    }
    // What closes the trousers between the legs and under the jacket.
    const { hips } = shape;
    const seat = [
        { height: HIPS - 0.1, wide: hips[0] * 0.62, front: hips[1] * 0.5, back: hips[2] * 0.55 },
        { height: HIPS - 0.05, wide: hips[0] * 0.93, front: hips[1] * 0.88, back: hips[2] * 0.92 },
        { height: HIPS + 0.05, wide: hips[0] * 0.95, front: hips[1] * 0.92, back: hips[2] * 0.95 },
    ].map((ring): Ring => ({ ...ring, bones: onPelvis }));
    addCap(mesh, "seat", seat[0], -1, areas.trousers, LIMB_SIDES);
    addRings(mesh, "seat", seat, areas.trousers, LIMB_SIDES);
}

function addNeck(mesh: ModelMesh, { neck }: BodyShape, { skin, collar }: SuitAreas): void {
    const ring = (height: number, wide: number, z: number, share: number): Ring => ({
        height: SHOULDERS + height,
        wide,
        front: wide * 0.98,
        back: wide * 1.04,
        z,
        bones: blend("chest", "head", share),
    });
    const rings = [ring(0.04, neck * 1.06, 0, 0), ring(0.09, neck, 0.004, 0.35), ring(0.15, neck * 0.97, 0.008, 1)];
    const throat = { ...skin, height: skin.height * 0.3, y: skin.y + skin.height * 0.62, width: skin.width * 0.7 };
    addRings(mesh, "neck", rings, throat, LIMB_SIDES);
    addCap(mesh, "neck", rings[2], 1, throat, LIMB_SIDES);
    addRings(
        mesh,
        "collar",
        [ring(0.062, neck + 0.012, -0.001, 0), ring(0.112, neck + 0.006, 0.001, 0.15)],
        collar,
        LIMB_SIDES,
    );
}

type Side = "left" | "right";

function limbRing({ x, z }: Point, height: number, size: number, bones: BoneShares, rest: Partial<Ring> = {}): Ring {
    return { height, wide: size, front: size, back: size, x, z, bones, ...rest };
}

function addArm(
    mesh: ModelMesh,
    side: Side,
    { upperArm, lowerArm }: BodyShape,
    { sleeve, cuff, skin }: SuitAreas,
): void {
    const [upper, lower]: [BoneName, BoneName] =
        side === "left" ? ["leftUpperArm", "leftLowerArm"] : ["rightUpperArm", "rightLowerArm"];
    const [root, elbow] = [REST[upper], REST[lower]];
    const inward = side === "left" ? 1 : -1;
    const at = (below: number, size: number, bones: BoneShares, rest: Partial<Ring> = {}): Ring =>
        limbRing(root, root.y - below, size, bones, rest);
    const bend = (below: number): BoneShares => blend(upper, lower, 0.5 + (below - (root.y - elbow.y)) / 0.09);
    const rings = [
        at(0.522, lowerArm * 0.86, [[lower, 1]]),
        at(0.5, lowerArm * 0.88, [[lower, 1]]),
        at(0.4, lowerArm, bend(0.4)),
        at(0.33, (lowerArm + upperArm) / 2, bend(0.33)),
        at(0.29, (lowerArm + upperArm) / 2 + 0.001, bend(0.29)),
        at(0.25, (lowerArm + upperArm * 2) / 3, bend(0.25)),
        at(0.17, upperArm * 0.96, bend(0.17)),
        at(0.08, upperArm * 1.02, [[upper, 1]]),
        at(0.03, upperArm * 1.0, [[upper, 1]], { x: root.x + inward * 0.004 }),
        at(-0.004, upperArm * 0.88, [[upper, 1]], { x: root.x + inward * 0.013 }),
        at(-0.022, upperArm * 0.64, [[upper, 1]], { x: root.x + inward * 0.03 }),
        at(-0.031, upperArm * 0.3, [[upper, 1]], { x: root.x + inward * 0.048 }),
        at(-0.033, 0.002, [[upper, 1]], { x: root.x + inward * 0.054 }),
    ];
    addRings(mesh, `sleeve-${side}`, rings, sleeve, LIMB_SIDES);
    addCap(mesh, `sleeve-end-${side}`, rings[0], -1, cuff, LIMB_SIDES);
    const shirt = [at(0.545, lowerArm * 0.74, [[lower, 1]]), at(0.515, lowerArm * 0.76, [[lower, 1]])];
    addRings(mesh, `cuff-${side}`, shirt, cuff, LIMB_SIDES);
    addCap(mesh, `cuff-end-${side}`, shirt[0], -1, cuff, LIMB_SIDES);
    // The hand begins below it.
    const wrist = [at(0.59, 0.019, [[lower, 1]]), at(0.56, 0.024, [[lower, 1]]), at(0.535, 0.027, [[lower, 1]])];
    addRings(mesh, `wrist-${side}`, wrist, { ...skin, height: skin.height / 4 }, LIMB_SIDES);
}

function addLeg(mesh: ModelMesh, side: Side, { thigh, shin }: BodyShape, { trousers, shoes }: SuitAreas): void {
    const names: readonly [BoneName, BoneName, BoneName] =
        side === "left" ? ["leftThigh", "leftShin", "leftFoot"] : ["rightThigh", "rightShin", "rightFoot"];
    const [upper, lower, foot] = names;
    const [root, knee, ankle] = names.map((name) => REST[name]);
    const outward = side === "left" ? -1 : 1;
    const at = (height: number, size: number, bones: BoneShares, rest: Partial<Ring> = {}): Ring =>
        limbRing(root, height, size, bones, rest);
    const bend = (height: number): BoneShares => blend(lower, upper, 0.5 + (height - knee.y) / 0.11);
    const middle = (thigh + shin) / 2;
    const rings = [
        at(ankle.y - 0.035, shin * 1.06, [[lower, 1]], { z: 0.012 }),
        at(ankle.y + 0.03, shin * 0.98, [[lower, 1]]),
        at(ankle.y + 0.2, shin * 1.06, [[lower, 1]], { z: -0.006 }),
        at(knee.y - 0.09, middle * 0.95, bend(knee.y - 0.09)),
        at(knee.y - 0.03, middle * 0.97, bend(knee.y - 0.03), { z: 0.004 }),
        at(knee.y + 0.03, middle * 0.99, bend(knee.y + 0.03), { z: 0.006 }),
        at(knee.y + 0.09, middle * 1.05, bend(knee.y + 0.09)),
        at(root.y - 0.2, thigh * 0.97, [[upper, 1]]),
        at(root.y - 0.09, thigh * 1.04, blend("pelvis", upper, 0.75), { x: root.x + outward * 0.002 }),
        at(root.y - 0.01, thigh * 1.02, blend("pelvis", upper, 0.4)),
        at(root.y + 0.05, thigh * 0.8, onPelvis),
    ];
    addRings(mesh, `leg-${side}`, rings, trousers, LIMB_SIDES);
    addShoe(mesh, side, ankle, foot, shoes);
}

/** From the heel to the toes: how far ahead of the ankle, half as wide, how high the top is. */
const SHOE = [
    [-0.079, 0.001, 0.034],
    [-0.077, 0.02, 0.044],
    [-0.066, 0.032, 0.062],
    [-0.03, 0.037, 0.088],
    [0.03, 0.04, 0.086],
    [0.08, 0.046, 0.06],
    [0.135, 0.047, 0.042],
    [0.175, 0.036, 0.034],
    [0.192, 0.016, 0.022],
] as const;
/** The bottom of the shoe, below the ankle. */
const SOLE = 0.0825;

function addShoe(
    mesh: ModelMesh,
    side: Side,
    ankle: Point,
    bone: BoneName,
    { x, y, width, height }: PictureArea,
): void {
    const floor = ankle.y - SOLE;
    const outline = [-1, -1, -0.72, 0, 0.72, 1, 1];
    const rises = [0, 0.35, 0.8, 1, 0.8, 0.35, 0];
    // The rows go from the toes to the heel, so that the shoe faces outward.
    const rows = [...SHOE].reverse().map(([ahead, wide, top], row) =>
        outline.map((aside, column) => ({
            place: { x: ankle.x + aside * wide, y: floor + rises[column] * top, z: ankle.z + ahead },
            u: x + (1 - column / 6) * width,
            v: y + (row / 8) * height,
            bones: [[bone, 1]] as const,
        })),
    );
    mesh.addGrid(`shoe-${side}`, rows);
    const sole = [...SHOE].reverse().map(([ahead, wide], row) =>
        [1, -1].map((aside) => ({
            place: { x: ankle.x + aside * wide, y: floor, z: ankle.z + ahead },
            u: x + 1,
            v: y + (row / 8) * height,
            bones: [[bone, 1]] as const,
        })),
    );
    mesh.addGrid(`sole-${side}`, sole);
}
