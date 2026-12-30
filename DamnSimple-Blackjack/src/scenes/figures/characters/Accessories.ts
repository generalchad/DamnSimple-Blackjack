import type { Point } from "../Space";
import { BoneShares, REST } from "./CharacterBones";
import { HeadShape, onBody, onHead } from "./HeadModel";
import { addRod } from "./Lofts";
import type { ModelMesh, PictureArea } from "./ModelMesh";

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
