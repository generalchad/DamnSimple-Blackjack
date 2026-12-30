import type { Point } from "../Space";
import { BoneShares, REST } from "./CharacterBones";
import { HeadShape, onBody, onHead } from "./HeadModel";
import { addRod, ringAt } from "./Lofts";
import type { ModelMesh, ModelSpot, PictureArea } from "./ModelMesh";
import { BodyShape, jacketRings } from "./SuitModel";

const ON_HEAD: BoneShares = [["head", 1]];
const ON_CHEST: BoneShares = [["chest", 1]];

/** Glasses with a heavy bar over each lens and a thin wire under it. */
export function addBrowlineGlasses(
    mesh: ModelMesh,
    shape: HeadShape,
    { bar, wire }: { bar: PictureArea; wire: PictureArea },
): void {
    const ahead = 0.1;
    const at = (x: number, y: number, z = ahead - Math.abs(x) * 0.13): Point => onBody({ x, y, z }, shape);
    const tidy = shape.size;
    for (const side of [1, -1]) {
        const upper = [
            [0.0095, 0.04],
            [0.016, 0.049],
            [0.034, 0.052],
            [0.054, 0.049],
            [0.063, 0.041],
        ].map(([x, y]) => at(side * x, y));
        addRod(mesh, `bar${side}`, upper, { thick: 0.0045 * tidy, tall: 0.0095 * tidy }, bar, ON_HEAD);
        const lower = [
            [0.0095, 0.038],
            [0.011, 0.024],
            [0.02, 0.012],
            [0.035, 0.008],
            [0.05, 0.012],
            [0.0595, 0.025],
            [0.0615, 0.038],
        ].map(([x, y]) => at(side * x, y));
        addRod(mesh, `wire${side}`, lower, { thick: 0.002 * tidy, tall: 0.0026 * tidy }, wire, ON_HEAD);
        const ear = onHead(shape, 0.03, (side * 96 * Math.PI) / 180);
        const temple = [
            at(side * 0.064, 0.043),
            at(side * 0.0805, 0.041, 0.075),
            at(side * (Math.abs(ear.x) + 0.0035), 0.038, ear.z),
            at(side * (Math.abs(ear.x) + 0.002), 0.026, ear.z - 0.025),
        ];
        addRod(mesh, `temple${side}`, temple, { thick: 0.003 * tidy, tall: 0.006 * tidy }, bar, ON_HEAD);
        const rivet = [at(side * 0.0585, 0.0435, ahead - 0.0045), at(side * 0.0645, 0.0425, ahead - 0.0055)];
        addRod(mesh, `rivet${side}`, rivet, { thick: 0.003 * tidy, tall: 0.004 * tidy }, wire, ON_HEAD);
    }
    const bridge = [at(-0.0095, 0.037), at(-0.004, 0.0405), at(0.004, 0.0405), at(0.0095, 0.037)];
    addRod(mesh, "bridge", bridge, { thick: 0.0024 * tidy, tall: 0.0032 * tidy }, wire, ON_HEAD);
}

/** A bow tie with coloured tips. */
export function addBowTie(
    mesh: ModelMesh,
    { ahead, height, size }: { ahead: number; height: number; size: number },
    { cloth, tips }: { cloth: PictureArea; tips: PictureArea },
): void {
    const at = (x: number, y: number, z: number): Point => ({
        x: x * size,
        y: REST.chest.y + height + y * size,
        z: ahead + z * size,
    });
    const middle = (area: PictureArea) => ({ u: area.x + area.width / 2, v: area.y + area.height / 2 });
    for (const side of [1, -1]) {
        const wing = (from: number, to: number, area: PictureArea, piece: string): void => {
            const half = (x: number): number => 0.2 + x * 0.32;
            const puff = (x: number): number => 0.1 + Math.sin(Math.min(1, x) * Math.PI) * 0.12;
            const columns = [from, (from + to) / 2, to].map((x) => (side === 1 ? x : -x));
            const ordered = side === 1 ? columns : [...columns].reverse();
            const row = (up: number, bulge: number) =>
                ordered.map((x) => ({
                    place: at(x, up * half(Math.abs(x)), puff(Math.abs(x)) * bulge - Math.abs(x) * 0.18),
                    ...middle(area),
                    bones: ON_CHEST,
                }));
            mesh.addLeaf(`${piece}${side}`, [row(-1, 0.2), row(0, 1), row(1, 0.2)]);
        };
        wing(0.08, 0.74, cloth, "bow");
        wing(0.74, 1, tips, "tip");
    }
    addRod(
        mesh,
        "knot",
        [at(0, -0.2, 0.16), at(0, 0, 0.22), at(0, 0.2, 0.16)],
        { thick: 0.16 * size, tall: 0.3 * size },
        cloth,
        ON_CHEST,
    );
}

/** A cigar in the corner of the mouth. Returns where its glowing end is, from the beginning of the head's bone. */
export function addCigar(
    mesh: ModelMesh,
    shape: HeadShape,
    { leaf, band, ember }: { leaf: PictureArea; band: PictureArea; ember: PictureArea },
): Point {
    const start = { x: -0.018, y: -0.0455, z: 0.088 };
    const way = { x: -0.42, y: -0.1, z: 0.9 };
    const at = (along: number): Point =>
        onBody({ x: start.x + way.x * along, y: start.y + way.y * along, z: start.z + way.z * along }, shape);
    const rod = (piece: string, from: number, to: number, thick: number, area: PictureArea): void =>
        addRod(mesh, piece, [at(from), at(to)], { thick, facing: { x: 0, y: 1, z: 0 }, sides: 8 }, area, ON_HEAD);
    rod("cigar", 0, 0.092, 0.0145, leaf);
    rod("cigar-band", 0.026, 0.036, 0.0158, band);
    rod("cigar-ember", 0.091, 0.097, 0.0125, ember);
    const tip = at(0.1);
    return { x: tip.x, y: tip.y - REST.head.y, z: tip.z };
}

/** A ring in each ear. */
export function addEarrings(mesh: ModelMesh, shape: HeadShape, metal: PictureArea, size = 0.017): void {
    for (const side of [1, -1]) {
        const ear = onHead(shape, 0, (side * 92 * Math.PI) / 180);
        const points = Array.from({ length: 9 }, (_, step) => {
            const way = (step / 8) * 2 * Math.PI;
            const turn = Math.sin(way) * size;
            return onBody(
                {
                    x: ear.x + side * (0.006 + Math.abs(turn) * 0.1),
                    y: -0.02 - size + Math.cos(way) * size,
                    z: ear.z - 0.012 + turn,
                },
                shape,
            );
        });
        addRod(mesh, `earring${side}`, points, { thick: 0.0035, facing: { x: 1, y: 0, z: 0 } }, metal, ON_HEAD);
    }
}

const full = 2 * Math.PI;

/** A hat with a brim. `crown` is how high it is, `brim` how wide, and `curl` how far the brim's sides turn up. */
export function addHat(
    mesh: ModelMesh,
    shape: HeadShape,
    { crown, brim, curl }: { crown: number; brim: number; curl: number },
    { felt, band }: { felt: PictureArea; band: PictureArea },
): void {
    const base = 0.088;
    const sides = 20;
    const row = (wide: number, height: number, area: PictureArea, bend = 0): ModelSpot[] =>
        Array.from({ length: sides + 1 }, (_, side): ModelSpot => {
            const angle = (side / sides - 0.5) * full;
            const [aside, ahead] = [Math.sin(angle), Math.cos(angle)];
            const place = {
                x: aside * wide,
                y: height + bend * (Math.abs(aside) ** 3 - 0.35),
                z: ahead * wide * 1.22 - 0.006,
            };
            const spot = { u: area.x + area.width / 2, v: area.y + area.height / 2 };
            return { place: onBody(place, shape), ...spot, bones: ON_HEAD };
        });
    const inside = 0.094;
    mesh.addLeaf("brim", [row(inside + brim, base, felt, curl), row(inside, base, felt)].reverse());
    mesh.addGrid("hat-band", [row(inside + 0.001, base, band), row(inside, base + 0.022, band)]);
    mesh.addGrid("hat", [
        row(inside, base + 0.022, felt),
        row(inside * 0.93, base + crown * 0.8, felt),
        row(inside * 0.72, base + crown, felt),
        row(inside * 0.3, base + crown * 0.9, felt),
        row(0, base + crown * 0.88, felt),
    ]);
}

/** A thick moustache that hangs down at its ends. */
export function addMoustache(mesh: ModelMesh, shape: HeadShape, area: PictureArea): void {
    const points = [
        [-0.034, -0.062, 0.078],
        [-0.028, -0.043, 0.088],
        [-0.013, -0.034, 0.0975],
        [0, -0.033, 0.0995],
        [0.013, -0.034, 0.0975],
        [0.028, -0.043, 0.088],
        [0.034, -0.062, 0.078],
    ].map(([x, y, z]) => onBody({ x, y, z }, shape));
    addRod(mesh, "moustache", points, { thick: 0.01, tall: 0.014, sides: 6 }, area, ON_HEAD);
}

/** Two dark lenses in a thin frame. */
export function addSunglasses(
    mesh: ModelMesh,
    shape: HeadShape,
    { frame, lens }: { frame: PictureArea; lens: PictureArea },
): void {
    addTemples(mesh, shape, frame);
    const at = (x: number, y: number): Point => onBody({ x, y, z: 0.101 - Math.abs(x) * 0.16 }, shape);
    const middle = { u: lens.x + lens.width / 2, v: lens.y + lens.height / 2 };
    for (const side of [1, -1]) {
        const spot = (x: number, y: number): ModelSpot => ({ place: at(side * x, y), ...middle, bones: ON_HEAD });
        const across = side === 1 ? [0.009, 0.034, 0.06] : [0.06, 0.034, 0.009];
        const [low, high] = [
            [0.013, 0.006, 0.014],
            [0.045, 0.048, 0.046],
        ];
        const order = side === 1 ? [0, 1, 2] : [2, 1, 0];
        mesh.addLeaf(`lens${side}`, [
            across.map((x, column) => spot(x, low[order[column]])),
            across.map((x, column) => spot(x, high[order[column]])),
        ]);
    }
    addRod(mesh, "bridge", [at(-0.012, 0.043), at(0.012, 0.043)], { thick: 0.004 }, frame, ON_HEAD);
}

/** Glasses whose outer corners sweep up, on a chain's gilded hinges. */
export function addCatEyeGlasses(mesh: ModelMesh, shape: HeadShape, frame: PictureArea, metal: PictureArea): void {
    addTemples(mesh, shape, frame);
    const at = (x: number, y: number): Point => onBody({ x, y, z: 0.1 - Math.abs(x) * 0.14 }, shape);
    for (const side of [1, -1]) {
        const rim = [
            [0.0095, 0.038],
            [0.03, 0.046],
            [0.05, 0.051],
            [0.069, 0.06],
            [0.061, 0.034],
            [0.05, 0.015],
            [0.032, 0.009],
            [0.015, 0.015],
            [0.0095, 0.038],
        ].map(([x, y]) => at(side * x, y));
        addRod(mesh, `rim${side}`, rim, { thick: 0.004, tall: 0.0055 }, frame, ON_HEAD);
        addRod(
            mesh,
            `gem${side}`,
            [at(side * 0.062, 0.053), at(side * 0.067, 0.057)],
            { thick: 0.007 },
            metal,
            ON_HEAD,
        );
    }
    addRod(mesh, "bridge", [at(-0.0095, 0.037), at(0, 0.04), at(0.0095, 0.037)], { thick: 0.0035 }, frame, ON_HEAD);
}

/** What goes from a pair of glasses to the ears. */
function addTemples(mesh: ModelMesh, shape: HeadShape, area: PictureArea): void {
    for (const side of [1, -1]) {
        const ear = onHead(shape, 0.03, (side * 96 * Math.PI) / 180);
        const temple = [
            onBody({ x: side * 0.062, y: 0.043, z: 0.091 }, shape),
            onBody({ x: side * 0.0805, y: 0.041, z: 0.075 }, shape),
            onBody({ x: side * (Math.abs(ear.x) + 0.0035), y: 0.038, z: ear.z }, shape),
            onBody({ x: side * (Math.abs(ear.x) + 0.002), y: 0.026, z: ear.z - 0.025 }, shape),
        ];
        addRod(mesh, `temple${side}`, temple, { thick: 0.003, tall: 0.006 }, area, ON_HEAD);
    }
}

/** The knot of a long tie, which is painted on the shirt below it. */
export function addTieKnot(
    mesh: ModelMesh,
    { ahead, height, size }: { ahead: number; height: number; size: number },
    cloth: PictureArea,
): void {
    const middle = { u: cloth.x + cloth.width / 2, v: cloth.y + cloth.height / 2 };
    const row = (up: number, half: number, out: number): ModelSpot[] =>
        [-1, -0.5, 0.5, 1].map((side) => ({
            place: {
                x: side * half * size,
                y: REST.chest.y + height + up * size,
                z: ahead + (Math.abs(side) < 1 ? out : 0) * size,
            },
            ...middle,
            bones: ON_CHEST,
        }));
    mesh.addLeaf("tie-knot", [row(-0.7, 0.32, 0.5), row(0, 0.52, 0.42), row(0.5, 0.6, 0.2)]);
}

/**
 * A chain or a string of pearls that lies on a shirt, as far as a jacket shows it. `top` is from the shoulders, and
 * `drop` is how far it hangs down from there.
 */
export function addNecklace(
    mesh: ModelMesh,
    body: BodyShape,
    { top, drop, thick }: { top: number; drop: number; thick: number },
    area: PictureArea,
): void {
    const rings = jacketRings(body);
    const points = Array.from({ length: 13 }, (_, step): Point => {
        const across = step / 6 - 1;
        const x = across * 0.044;
        const y = REST.chest.y + top - drop * (1 - across * across);
        const { wide, front, z = 0, square = 2 } = ringAt(rings, y);
        const ahead = (1 - (Math.abs(x) / wide) ** square) ** (1 / square);
        return { x, y, z: z + front * ahead + thick * 0.5 };
    });
    addRod(mesh, "necklace", points, { thick, facing: { x: 0, y: 1, z: 0 }, sides: 6 }, area, ON_CHEST);
}

/** A cord round the collar with a stone in silver. @param ahead How far before the middle of the neck it hangs. */
export function addBoloTie(
    mesh: ModelMesh,
    ahead: number,
    { cord, metal, stone }: { cord: PictureArea; metal: PictureArea; stone: PictureArea },
): void {
    const at = (x: number, down: number, out = 0): Point => ({
        x,
        y: REST.chest.y + 0.062 - down,
        z: ahead - 0.012 + down * 0.24 + out,
    });
    for (const side of [1, -1]) {
        const cords = [at(side * 0.022, -0.012, -0.01), at(side * 0.004, 0.03), at(side * 0.009, 0.15, 0.002)];
        addRod(mesh, `cord${side}`, cords, { thick: 0.005, sides: 6 }, cord, ON_CHEST);
        addRod(
            mesh,
            `cord-end${side}`,
            [at(side * 0.009, 0.148, 0.002), at(side * 0.01, 0.175, 0.002)],
            { thick: 0.007 },
            metal,
            ON_CHEST,
        );
    }
    addRod(mesh, "clasp", [at(0, 0.012, 0.004), at(0, 0.05, 0.004)], { thick: 0.007, tall: 0.03 }, metal, ON_CHEST);
    addRod(mesh, "stone", [at(0, 0.019, 0.008), at(0, 0.043, 0.008)], { thick: 0.007, tall: 0.019 }, stone, ON_CHEST);
}
