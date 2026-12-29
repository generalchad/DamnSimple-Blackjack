import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { FloorPoint } from "../../casino/floor/FloorGeometry";
import { TABLE_TOP_HEIGHT } from "../../casino/floor/StationPlacement";
import type { CueTableKind } from "../../casino/floor/StationKinds";
import { FloorKit, toScene } from "./FloorKit";
import { box, cylinder, FELT_HEIGHT, FELT_LOOK, TableMaterials } from "./RoundEndedTable";

/** A round thing on the cloth: where it lies, how large it is in metres, and its colour. */
interface Ball extends FloorPoint {
    readonly color: "ivory" | "red";
}

interface CueTable {
    /** The cloth between the cushions, in metres. */
    readonly length: number;
    readonly width: number;
    readonly cloth: string;
    /** Where balls go down: over the edge of the cloth, or through it. */
    readonly pockets: readonly FloorPoint[];
    readonly pocketRadius: number;
    readonly balls: readonly Ball[];
    readonly ballRadius: number;
    /** The little mushrooms that must stay standing. */
    readonly pegs?: readonly FloorPoint[];
}

const RAIL = 0.13;
const CUSHION = 0.05;

/** Balls that touch, in rows of one more each time, the first of them nearest the middle of the table. */
function triangle(rows: number, x: number, radius: number): Ball[] {
    return Array.from({ length: rows }, (_, row) =>
        Array.from({ length: row + 1 }, (_ball, index): Ball => ({
            x: x + row * radius * Math.sqrt(3),
            z: (index - row / 2) * radius * 2,
            color: "red",
        })),
    ).flat();
}

const TABLES: Readonly<Record<CueTableKind, CueTable>> = {
    "three-cushion": {
        length: 2.84,
        width: 1.42,
        cloth: "#1F5FA8",
        pockets: [],
        pocketRadius: 0,
        balls: [
            { x: -0.71, z: 0, color: "ivory" },
            { x: -0.71, z: 0.18, color: "ivory" },
            { x: 0.71, z: 0, color: "red" },
        ],
        ballRadius: 0.031,
    },
    snooker: {
        length: 3.57,
        width: 1.78,
        cloth: "#17683F",
        pockets: [-1, 0, 1].flatMap((x) => [-1, 1].map((z) => ({ x: x * 1.785, z: z * 0.89 }))),
        pocketRadius: 0.048,
        balls: [...triangle(5, 0.95, 0.027), { x: -1.15, z: 0.12, color: "ivory" }],
        ballRadius: 0.026,
    },
    "bar-billiards": {
        length: 1.8,
        width: 0.8,
        cloth: "#1B6B45",
        pockets: [
            ...[-0.24, 0, 0.24].map((z) => ({ x: 0.72, z })),
            ...[-0.24, 0.24].map((z) => ({ x: 0.45, z })),
            ...[-0.3, 0, 0.3].map((z) => ({ x: 0.18, z })),
        ],
        pocketRadius: 0.027,
        balls: [
            { x: -0.62, z: 0, color: "ivory" },
            { x: -0.2, z: 0, color: "red" },
        ],
        ballRadius: 0.024,
        pegs: [
            { x: 0.45, z: 0 },
            { x: 0.32, z: -0.24 },
            { x: 0.32, z: 0.24 },
        ],
    },
};

/** Builds a table for a cue game that cannot be played yet, with its length along X. */
export function buildCueTable(kit: FloorKit, kind: CueTableKind, { walnut, brass, leather }: TableMaterials): Mesh[] {
    const { length, width, cloth, pockets, pocketRadius, balls, ballRadius, pegs = [] } = TABLES[kind];
    const bed = kit.material(`cloth-${kind}`, { color: cloth, ...FELT_LOOK });
    const cushion = kit.material(`cushion-${kind}`, { color: cloth, glow: 0.32, shine: 0.05 });
    const colors = {
        ivory: kit.material(`ivory-${kind}`, { color: "#F3EAD0", glow: 0.4, shine: 0.6 }),
        red: kit.material(`red-${kind}`, { color: "#B3262B", glow: 0.35, shine: 0.6 }),
    };
    const [halfX, halfZ] = [length / 2, width / 2];
    const [outX, outZ] = [halfX + RAIL, halfZ + RAIL];
    const top = FELT_HEIGHT + 0.045;
    /** The four sides of a frame round the cloth, from one distance to another. */
    const frame = (material: StandardMaterial, from: number, to: number, bottom: number, upTo: number): Mesh[] =>
        [-1, 1].flatMap((side) => [
            box(
                kit,
                material,
                { width: 2 * (halfX + to), depth: to - from, bottom, top: upTo },
                0,
                side * (halfZ + (from + to) / 2),
            ),
            box(
                kit,
                material,
                { width: to - from, depth: 2 * (halfZ + from), bottom, top: upTo },
                side * (halfX + (from + to) / 2),
                0,
            ),
        ]);
    return [
        box(kit, bed, {
            width: length + 2 * CUSHION,
            depth: width + 2 * CUSHION,
            bottom: TABLE_TOP_HEIGHT,
            top: FELT_HEIGHT,
        }),
        ...frame(cushion, 0, CUSHION, FELT_HEIGHT, top - 0.008),
        ...frame(walnut, CUSHION, RAIL, TABLE_TOP_HEIGHT - 0.06, top),
        box(kit, brass, { width: 2 * outX + 0.01, depth: 2 * outZ + 0.01, bottom: 0.77, top: 0.79 }),
        box(kit, walnut, { width: 2 * outX - 0.1, depth: 2 * outZ - 0.1, bottom: 0.56, top: 0.77 }),
        ...[-1, 1].flatMap((sideX) =>
            [-1, 1].map((sideZ) =>
                cylinder(
                    kit,
                    walnut,
                    { bottom: 0, top: 0.56, radius: 0.06, topRadius: 0.11 },
                    sideX * (outX - 0.22),
                    sideZ * (outZ - 0.2),
                ),
            ),
        ),
        ...pockets.map(({ x, z }) => {
            const isInTheBed = Math.abs(x) < halfX && Math.abs(z) < halfZ;
            const height = isInTheBed ? FELT_HEIGHT : top;
            return cylinder(kit, leather, { bottom: height - 0.02, top: height + 0.002, radius: pocketRadius }, x, z);
        }),
        ...pegs.flatMap(({ x, z }) => [
            cylinder(kit, colors.ivory, { bottom: FELT_HEIGHT, top: FELT_HEIGHT + 0.09, radius: 0.011 }, x, z),
            cylinder(
                kit,
                colors.ivory,
                { bottom: FELT_HEIGHT + 0.09, top: FELT_HEIGHT + 0.11, radius: 0.03, topRadius: 0.012 },
                x,
                z,
            ),
        ]),
        ...balls.map(({ x, z, color }) => {
            const ball = MeshBuilder.CreateSphere(
                "part",
                { diameter: toScene(ballRadius * 2), segments: 10 },
                kit.scene,
            );
            ball.position.set(toScene(x), toScene(FELT_HEIGHT + ballRadius), toScene(z));
            return kit.place(ball, colors[color]);
        }),
    ];
}
