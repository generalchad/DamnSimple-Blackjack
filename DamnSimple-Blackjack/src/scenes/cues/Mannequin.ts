import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import "@babylonjs/core/Meshes/thinInstanceMesh"; // mesh.thinInstanceSetBuffer
import { FloorKit, toScene } from "../floor/FloorKit";
import type { FigurePart, FigureShape } from "./FigurePose";
import { Point, squareTo, wayTo } from "./Space";

/** One colour for each player, from the neon and the sixties furniture round them. */
const COLORS = ["#2F9C95", "#E2822F", "#8E5BB0", "#C8404F"];
/** How much darker the joints are. */
const JOINT_SHADE = 0.45;
/** From one end of each shape to the other: how far along, and how thick it is there, as shares of the whole. */
const PROFILES: Readonly<Record<Exclude<FigureShape, "ball">, readonly (readonly [along: number, radius: number])[]>> =
    {
        limb: [
            [0, 0],
            [0.01, 0.3],
            [0.05, 0.42],
            [0.22, 0.5],
            [0.5, 0.45],
            [0.8, 0.36],
            [0.97, 0.31],
            [1, 0.2],
            [1.005, 0],
        ],
        chest: [
            [0, 0],
            [0.02, 0.27],
            [0.12, 0.31],
            [0.35, 0.39],
            [0.62, 0.48],
            [0.8, 0.5],
            [0.92, 0.41],
            [0.98, 0.24],
            [1, 0],
        ],
        head: [
            [0, 0],
            [0.03, 0.2],
            [0.12, 0.33],
            [0.3, 0.43],
            [0.55, 0.5],
            [0.75, 0.47],
            [0.9, 0.33],
            [0.97, 0.18],
            [1, 0],
        ],
    };
const ROUNDNESS = 24;
/** Each step of a profile is drawn as this many, so that nothing looks cut from paper. */
const PROFILE_STEPS = 4;
const NUMBERS_PER_PART = 16;
const MOST_PARTS = 80;

/** A profile as a smooth curve through its points. */
function smoothProfile(points: readonly (readonly [along: number, radius: number])[]): Vector3[] {
    const spots = points.map(([along, radius]) => new Vector3(radius, along, 0));
    const curve = spots.slice(1).flatMap((next, index) => {
        const start = spots[index];
        const [before, after] = [spots[index - 1] ?? start, spots[index + 2] ?? next];
        return Array.from({ length: PROFILE_STEPS }, (_, step) => {
            const spot = Vector3.CatmullRom(before, start, next, after, step / PROFILE_STEPS);
            spot.x = Math.max(0, spot.x);
            return spot;
        });
    });
    return [...curve, spots.at(-1)!];
}

function buildShape(kit: FloorKit, shape: FigureShape): Mesh {
    if (shape === "ball") {
        const ball = MeshBuilder.CreateSphere("figureBall", { diameter: 1, segments: 10 }, kit.scene);
        return ball;
    }
    return MeshBuilder.CreateLathe(
        `figure-${shape}`,
        { shape: smoothProfile(PROFILES[shape]), tessellation: ROUNDNESS },
        kit.scene,
    );
}

/** A smooth, faceless figure of one colour with darker joints. Each kind of part draws in one go. */
export class Mannequin {
    public readonly meshes: readonly Mesh[];
    private readonly groups: readonly {
        readonly shape: FigureShape;
        readonly isJoint: boolean;
        readonly mesh: Mesh;
        readonly buffer: Float32Array;
    }[];

    /** @param seat Decides the colour. */
    constructor(kit: FloorKit, seat: number) {
        const color = COLORS[seat % COLORS.length];
        const shade = Color3.FromHexString(color).scale(JOINT_SHADE).toHexString();
        const skin = kit.material(`figure${seat}`, { color, glow: 0.22, shine: 0.35 });
        const joints = kit.material(`figureJoints${seat}`, { color: shade, glow: 0.22, shine: 0.5 });
        [skin, joints].forEach((material) => (material.specularPower = 40));
        const group = (shape: FigureShape, isJoint: boolean, material: StandardMaterial) => {
            const mesh = kit.place(buildShape(kit, shape), material);
            const buffer = new Float32Array(MOST_PARTS * NUMBERS_PER_PART);
            mesh.thinInstanceSetBuffer("matrix", buffer, NUMBERS_PER_PART, false);
            // Its parts go wherever the player goes, far from where the shape itself is.
            mesh.alwaysSelectAsActiveMesh = true;
            return { shape, isJoint, mesh, buffer };
        };
        this.groups = [
            group("limb", false, skin),
            group("limb", true, joints),
            group("ball", false, skin),
            group("ball", true, joints),
            group("chest", false, skin),
            group("head", false, skin),
        ];
        this.meshes = this.groups.map(({ mesh }) => mesh);
    }

    /** @param isSeenFromInside Leaves out what the figure's own eyes would look through. */
    public show(parts: readonly FigurePart[], isSeenFromInside: boolean): void {
        for (const { shape, isJoint, mesh, buffer } of this.groups) {
            let count = 0;
            for (const part of parts) {
                if (part.shape === shape && part.isJoint === isJoint && !(isSeenFromInside && part.isNearEyes)) {
                    writePart(part, buffer, count * NUMBERS_PER_PART);
                    count += 1;
                }
            }
            mesh.setEnabled(count > 0);
            if (count > 0) {
                mesh.thinInstanceCount = count;
                mesh.thinInstanceBufferUpdated("matrix");
            }
        }
    }

    public hide(): void {
        this.meshes.forEach((mesh) => mesh.setEnabled(false));
    }
}

/** Stretches the shape from one end of the part to the other. */
function writePart({ from, to, width, depth, side, shape }: FigurePart, buffer: Float32Array, at: number): void {
    const along: Point = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
    const way = wayTo(from, to);
    const wide = squareTo(way, side);
    const deep = {
        x: wide.y * way.z - wide.z * way.y,
        y: wide.z * way.x - wide.x * way.z,
        z: wide.x * way.y - wide.y * way.x,
    };
    // A ball is round its middle, and every other shape starts at its lower end.
    const start = shape === "ball" ? { x: along.x / 2, y: along.y / 2, z: along.z / 2 } : { x: 0, y: 0, z: 0 };
    const rows = [
        [wide, width, 0],
        [along, 1, 0],
        [deep, depth, 0],
    ] as const;
    rows.forEach(([{ x, y, z }, size, last], row) => {
        buffer.set([toScene(x * size), toScene(y * size), toScene(z * size), last], at + row * 4);
    });
    buffer.set([toScene(from.x + start.x), toScene(from.y + start.y), toScene(from.z + start.z), 1], at + 12);
}
