import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import "@babylonjs/core/Meshes/thinInstanceMesh"; // mesh.thinInstanceSetBuffer
import { FloorKit, toScene } from "../floor/FloorKit";
import { CharacterBodies } from "./characters/CharacterBodies";
import type { Character } from "./characters/Characters";
import { EmberSmoke } from "./characters/EmberSmoke";
import type { BodyFrame, FigurePart, FigureShape } from "./Skeleton";
import { crossed, Point, squareTo, wayTo } from "./Space";

/** One colour for each player, from the neon and the sixties furniture round them. */
const COLORS = ["#2F9C95", "#E2822F", "#8E5BB0", "#C8404F"];
/** How much darker the joints are. */
const JOINT_SHADE = 0.45;
const LIMB = [
    [0, 0],
    [0.01, 0.3],
    [0.05, 0.42],
    [0.22, 0.5],
    [0.5, 0.45],
    [0.8, 0.36],
    [0.97, 0.31],
    [1, 0.2],
    [1.005, 0],
] as const;
/** From one end of each shape to the other: how far along, and how thick it is there, as shares of the whole. */
const PROFILES: Readonly<Record<Exclude<FigureShape, "ball">, readonly (readonly [along: number, radius: number])[]>> =
    {
        limb: LIMB,
        finger: LIMB,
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
/** How finely the shapes are made: for a few figures close by, or for a whole room of them. */
const DETAIL = {
    fine: { roundness: 18, steps: 3, ball: 7 },
    plain: { roundness: 12, steps: 2, ball: 5 },
};
/** Most of the parts of a figure are its fingers, and they are too thin for anybody to see their corners. */
const FINGER = { roundness: 8, steps: 1 };
export type FigureDetail = keyof typeof DETAIL;
const SHAPES: readonly FigureShape[] = ["limb", "finger", "ball", "chest", "head"];
const NUMBERS_PER_PART = 16;
const NUMBERS_PER_COLOR = 4;
const FIRST_PARTS = 64;

export interface DrawnFigure {
    readonly parts: readonly FigurePart[];
    readonly frame: BodyFrame;
    /** Whose body it has, or null for a mannequin's. */
    readonly character: Character | null;
    /** Decides the colour of a mannequin. */
    readonly look: number;
    /** Leaves out what the figure's own eyes would look through. */
    readonly isSeenFromInside: boolean;
}

/** A profile as a smooth curve through its points, each step of it drawn as several. */
function smoothProfile(points: readonly (readonly [along: number, radius: number])[], steps: number): Vector3[] {
    const spots = points.map(([along, radius]) => new Vector3(radius, along, 0));
    const curve = spots.slice(1).flatMap((next, index) => {
        const start = spots[index];
        const [before, after] = [spots[index - 1] ?? start, spots[index + 2] ?? next];
        return Array.from({ length: steps }, (_, step) => {
            const spot = Vector3.CatmullRom(before, start, next, after, step / steps);
            spot.x = Math.max(0, spot.x);
            return spot;
        });
    });
    return [...curve, spots.at(-1)!];
}

function buildShape({ scene }: FloorKit, shape: FigureShape, detail: FigureDetail): Mesh {
    const { ball } = DETAIL[detail];
    const { roundness, steps } = shape === "finger" ? FINGER : DETAIL[detail];
    const name = `figure-${shape}`;
    return shape === "ball"
        ? MeshBuilder.CreateSphere(name, { diameter: 1, segments: ball }, scene)
        : MeshBuilder.CreateLathe(
              name,
              { shape: smoothProfile(PROFILES[shape], steps), tessellation: roundness },
              scene,
          );
}

/** All the copies of one shape. They draw in one go, each in its own colour. */
class ShapeCopies {
    private places = new Float32Array(0);
    private colors = new Float32Array(0);
    private count = 0;

    constructor(public readonly mesh: Mesh) {
        // The copies go wherever the players go, far from where the shape itself is.
        mesh.alwaysSelectAsActiveMesh = true;
        this.makeRoomFor(FIRST_PARTS);
    }

    private makeRoomFor(parts: number): void {
        const [places, colors] = [this.places, this.colors];
        this.places = new Float32Array(parts * NUMBERS_PER_PART);
        this.places.set(places);
        this.colors = new Float32Array(parts * NUMBERS_PER_COLOR);
        this.colors.set(colors);
        this.mesh.thinInstanceSetBuffer("matrix", this.places, NUMBERS_PER_PART, false);
        this.mesh.thinInstanceSetBuffer("color", this.colors, NUMBERS_PER_COLOR, false);
    }

    public clear(): void {
        this.count = 0;
    }

    public add(part: FigurePart, color: readonly number[]): void {
        const most = this.places.length / NUMBERS_PER_PART;
        if (this.count === most) {
            this.makeRoomFor(most * 2);
        }
        writePart(part, this.places, this.count * NUMBERS_PER_PART);
        this.colors.set(color, this.count * NUMBERS_PER_COLOR);
        this.count += 1;
    }

    public show(): void {
        this.mesh.setEnabled(this.count > 0);
        if (this.count > 0) {
            this.mesh.thinInstanceCount = this.count;
            this.mesh.thinInstanceBufferUpdated("matrix");
            this.mesh.thinInstanceBufferUpdated("color");
        }
    }
}

type Tint = readonly number[];
const tintOf = ({ r, g, b }: Color3): Tint => [r, g, b, 1];
const TINTS = COLORS.map((hex) => {
    const skin = Color3.FromHexString(hex);
    return { skin: tintOf(skin), joints: tintOf(skin.scale(JOINT_SHADE)) };
});

/** Everybody in a scene: characters with their own hands, and smooth, faceless mannequins with darker joints. */
export class Mannequins {
    private readonly copies: Readonly<Record<FigureShape, ShapeCopies>>;
    private readonly bodies: CharacterBodies;
    private readonly smoke: EmberSmoke;
    private readonly drawn: Mesh[];
    private readonly skins = new Map<string, Tint>();

    /** @param onNewMesh Told about each mesh that comes later, because a character gets its body when it is needed. */
    constructor(kit: FloorKit, detail: FigureDetail, onNewMesh: (mesh: Mesh) => void = () => undefined) {
        const material = kit.material("mannequins", { color: "#FFFFFF", glow: 0.22, shine: 0.22 });
        material.specularPower = 40;
        const copiesOf = (shape: FigureShape) => new ShapeCopies(kit.place(buildShape(kit, shape, detail), material));
        this.copies = {
            limb: copiesOf("limb"),
            finger: copiesOf("finger"),
            ball: copiesOf("ball"),
            chest: copiesOf("chest"),
            head: copiesOf("head"),
        };
        this.drawn = SHAPES.map((shape) => this.copies[shape].mesh);
        this.bodies = new CharacterBodies(kit, (mesh) => {
            this.drawn.push(mesh);
            onNewMesh(mesh);
        });
        this.smoke = new EmberSmoke(kit);
    }

    public get meshes(): readonly Mesh[] {
        return this.drawn;
    }

    /** Draws these figures, and no others. */
    public draw(figures: readonly DrawnFigure[]): void {
        SHAPES.forEach((shape) => this.copies[shape].clear());
        for (const { parts, look, character, isSeenFromInside } of figures) {
            const { skin, joints } = character === null ? TINTS[look % TINTS.length] : this.skinOf(character);
            for (const part of parts) {
                const isShown = character === null ? !(isSeenFromInside && part.isNearEyes) : part.isHand;
                if (isShown) {
                    this.copies[part.shape].add(part, part.isJoint ? joints : skin);
                }
            }
        }
        SHAPES.forEach((shape) => this.copies[shape].show());
        this.smoke.show(
            this.bodies.draw(
                figures.flatMap(({ character, frame, isSeenFromInside }) =>
                    character === null ? [] : [{ character, frame, isSeenFromInside }],
                ),
            ),
        );
    }

    private skinOf({ id, skin }: Character): { readonly skin: Tint; readonly joints: Tint } {
        const tint = this.skins.get(id) ?? tintOf(Color3.FromHexString(skin));
        this.skins.set(id, tint);
        return { skin: tint, joints: tint };
    }
}

/** Stretches the shape from one end of the part to the other. */
function writePart({ from, to, width, depth, side, shape }: FigurePart, buffer: Float32Array, at: number): void {
    const along: Point = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
    const way = wayTo(from, to);
    const wide = squareTo(way, side);
    const deep = crossed(wide, way);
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
