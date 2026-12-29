import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { FloorGameKind } from "../../casino/floor/StationKinds";
import { FloorKit, toScene } from "./FloorKit";
import { box, cylinder, TableMaterials } from "./RoundEndedTable";

/** The size of a game in metres: `width` from left to right for its player, and `depth` away from them. */
interface GameSize {
    readonly width: number;
    readonly depth: number;
}

type BuildFloorGame = (kit: FloorKit, size: GameSize, materials: TableMaterials) => Mesh[];

const MAPLE = { color: "#D9A968", glow: 0.25, shine: 0.45 };
const IVORY = { color: "#F5EEDC", glow: 0.4, shine: 0.4 };
const RED = { color: "#C4302B", glow: 0.3, shine: 0.4 };
const GRASS = { color: "#3F8F4A", glow: 0.25, shine: 0.02 };

function ball(kit: FloorKit, material: StandardMaterial, radius: number, x: number, y: number, z: number): Mesh {
    const mesh = MeshBuilder.CreateSphere("part", { diameter: toScene(radius * 2), segments: 12 }, kit.scene);
    mesh.position.set(toScene(x), toScene(y), toScene(z));
    return kit.place(mesh, material);
}

/** An upright picture that faces the player. */
function picture(
    kit: FloorKit,
    name: string,
    { width, height, y, z, tilt = 0 }: { width: number; height: number; y: number; z: number; tilt?: number },
    paint: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
): Mesh {
    const [pixelsX, pixelsY] = [width, height].map((metres) => Math.round(metres * 512));
    const texture = kit.texture(name, pixelsX, pixelsY, (ctx) => paint(ctx, pixelsX, pixelsY));
    const mesh = MeshBuilder.CreatePlane("part", { width: toScene(width), height: toScene(height) }, kit.scene);
    mesh.position.set(0, toScene(y), toScene(z));
    mesh.rotation.set(tilt, Math.PI, 0);
    return kit.place(mesh, kit.material(name, { texture, glow: 0.6 }));
}

function disc(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, radius: number): void {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 2 * Math.PI);
    ctx.fill();
}

const LANE = { width: 1.06, gutter: 0.23, length: 18.29 };

/** Two lanes side by side that share the ball return between them. The foul line is at the front edge. */
function buildBowling(kit: FloorKit, { width, depth }: GameSize, { walnut, leather }: TableMaterials): Mesh[] {
    const maple = kit.material("bowlingLane", { ...MAPLE, shine: 0.8 });
    const ivory = kit.material("bowlingPins", IVORY);
    const red = kit.material("bowlingRed", RED);
    const front = depth / 2;
    const headPin = front - LANE.length;
    const middles = [-1, 1].map((side) => side * (width / 2 - LANE.gutter - LANE.width / 2 - 0.04));
    const pins = [0, 1, 2, 3].flatMap((row) =>
        Array.from({ length: row + 1 }, (_, index) => ({ x: (index - row / 2) * 0.305, z: headPin - row * 0.264 })),
    );
    return [
        box(kit, leather, { width, depth, bottom: 0, top: 0.02 }),
        box(kit, walnut, { width: 0.42, depth, bottom: 0, top: 0.1 }),
        ...[-1, 1].map((side) =>
            box(kit, walnut, { width: 0.04, depth, bottom: 0, top: 0.1 }, side * (width / 2 - 0.02)),
        ),
        ...middles.flatMap((x) => [
            box(kit, maple, { width: LANE.width, depth, bottom: 0, top: 0.07 }, x),
            box(kit, red, { width: LANE.width, depth: 0.04, bottom: 0.07, top: 0.072 }, x, front - 0.02),
            // The arrows that players aim at.
            ...[-3, -2, -1, 0, 1, 2, 3].map((step) =>
                box(
                    kit,
                    red,
                    { width: 0.03, depth: 0.16, bottom: 0.07, top: 0.072 },
                    x + step * 0.13,
                    front - 4.6 + Math.abs(step) * 0.2,
                ),
            ),
            ...pins.flatMap((pin) => [
                cylinder(kit, ivory, { bottom: 0.07, top: 0.24, radius: 0.045, topRadius: 0.06 }, x + pin.x, pin.z),
                cylinder(kit, ivory, { bottom: 0.24, top: 0.37, radius: 0.06, topRadius: 0.022 }, x + pin.x, pin.z),
                cylinder(kit, red, { bottom: 0.36, top: 0.38, radius: 0.025 }, x + pin.x, pin.z),
                ball(kit, ivory, 0.032, x + pin.x, 0.42, pin.z),
            ]),
        ]),
        // The pit behind the pins, and the board that hides the machine over them.
        box(kit, leather, { width, depth: 0.05, bottom: 0, top: 1.7 }, 0, -front + 0.025),
        ...[-1, 0, 1].map((side) =>
            box(kit, walnut, { width: 0.08, depth: 1.6, bottom: 0, top: 1.7 }, side * (width / 2 - 0.04), -front + 0.8),
        ),
        box(kit, red, { width, depth: 0.08, bottom: 0.75, top: 1.75 }, 0, headPin + 0.5),
        box(kit, ivory, { width: width - 0.2, depth: 0.02, bottom: 1.2, top: 1.26 }, 0, headPin + 0.55),
        box(kit, leather, { width: 0.4, depth: 1.5, bottom: 0.1, top: 0.5 }, 0, front - 0.95),
        ...[0.45, 0.72, 0.99, 1.26].map((back, index) =>
            ball(kit, index % 2 === 0 ? red : walnut, 0.108, 0, 0.58, front - back),
        ),
    ];
}

/** A lane that ends in a hump, with rings behind it that are worth more the smaller they are. */
function buildSkeeBall(kit: FloorKit, { width, depth }: GameSize, { walnut, leather, brass }: TableMaterials): Mesh[] {
    const cork = kit.material("skeeLane", { color: "#A5643A", glow: 0.25, shine: 0.1 });
    const [front, back] = [depth / 2, -depth / 2];
    const hump = box(kit, cork, { width: width - 0.16, depth: 0.42, bottom: 0.42, top: 0.45 }, 0, back + 1.06);
    hump.rotation.x = 0.4;
    return [
        box(kit, walnut, { width: width - 0.16, depth: depth - 0.9, bottom: 0.08, top: 0.38 }, 0, 0.45),
        box(kit, cork, { width: width - 0.16, depth: depth - 1.1, bottom: 0.38, top: 0.4 }, 0, 0.55),
        ...[-1, 1].flatMap((side) => [
            box(
                kit,
                walnut,
                { width: 0.08, depth: depth - 1, bottom: 0.08, top: 0.52 },
                side * (width / 2 - 0.04),
                0.5,
            ),
            box(kit, walnut, { width: 0.06, depth: 1, bottom: 0, top: 1.75 }, side * (width / 2 - 0.03), back + 0.5),
        ]),
        box(kit, brass, { width, depth: depth - 0.04, bottom: 0, top: 0.08 }),
        box(kit, leather, { width, depth: 0.04, bottom: 0, top: 1.9 }, 0, back + 0.02),
        box(kit, brass, { width, depth: 1, bottom: 1.75, top: 1.9 }, 0, back + 0.5),
        hump,
        picture(kit, "skeeTarget", { width: 0.76, height: 1.24, y: 1.08, z: back + 0.42, tilt: -0.45 }, (ctx, w, h) => {
            ctx.fillStyle = "#1D3F77";
            ctx.fillRect(0, 0, w, h);
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            const ring = (x: number, y: number, radius: number, score: string): void => {
                disc(ctx, "#F5EEDC", x, y, radius);
                disc(ctx, "#C4302B", x, y, radius * 0.88);
                disc(ctx, "#120B08", x, y, Math.min(radius * 0.7, w * 0.085));
                ctx.fillStyle = "#F5EEDC";
                ctx.font = `bold ${Math.round(w * 0.07)}px sans-serif`;
                ctx.fillText(score, x, y + radius * 0.88 - w * 0.045);
            };
            ring(w / 2, h * 0.66, w * 0.45, "10");
            ring(w / 2, h * 0.63, w * 0.3, "20");
            ring(w / 2, h * 0.6, w * 0.17, "30");
            ring(w / 2, h * 0.32, w * 0.15, "40");
            ring(w / 2, h * 0.13, w * 0.14, "50");
            [w * 0.15, w * 0.85].forEach((x) => ring(x, h * 0.12, w * 0.13, "100"));
        }),
        ...[0, 1, 2].map((index) => ball(kit, brass, 0.038, (index - 1) * 0.09, 0.44, front - 0.12)),
    ];
}

function buildAirHockey(kit: FloorKit, { width, depth }: GameSize, { leather, brass }: TableMaterials): Mesh[] {
    const body = kit.material("airHockeyBody", { color: "#1E5BB8", glow: 0.2, shine: 0.6 });
    const red = kit.material("airHockeyRed", RED);
    const top = 0.8;
    const [innerX, innerZ] = [width - 0.2, depth - 0.2];
    const ice = kit.texture("airHockeyIce", 384, 768, (ctx) => {
        ctx.fillStyle = "#EAF4F7";
        ctx.fillRect(0, 0, 384, 768);
        ctx.fillStyle = "#C4302B";
        ctx.fillRect(0, 380, 384, 8);
        ctx.strokeStyle = "#C4302B";
        ctx.lineWidth = 6;
        for (const y of [0, 384, 768]) {
            ctx.beginPath();
            ctx.arc(192, y, y === 384 ? 70 : 110, 0, 2 * Math.PI);
            ctx.stroke();
        }
        ctx.fillStyle = "#1E5BB8";
        [250, 510].forEach((y) => ctx.fillRect(0, y, 384, 7));
    });
    const mallet = (x: number, z: number): Mesh[] => [
        cylinder(kit, red, { bottom: top + 0.005, top: top + 0.035, radius: 0.05 }, x, z),
        cylinder(kit, red, { bottom: top + 0.035, top: top + 0.09, radius: 0.018, topRadius: 0.024 }, x, z),
    ];
    return [
        box(kit, body, { width: width - 0.06, depth: depth - 0.06, bottom: 0.46, top }),
        box(kit, kit.material("airHockeyIce", { texture: ice, glow: 0.55, shine: 0.4 }), {
            width: innerX,
            depth: innerZ,
            bottom: top - 0.01,
            top: top + 0.004,
        }),
        ...[-1, 1].flatMap((side) => [
            box(kit, body, { width: 0.1, depth, bottom: 0.7, top: top + 0.07 }, side * (width / 2 - 0.05)),
            box(kit, body, { width, depth: 0.1, bottom: 0.7, top: top + 0.07 }, 0, side * (depth / 2 - 0.05)),
            box(
                kit,
                leather,
                { width: 0.36, depth: 0.02, bottom: top, top: top + 0.045 },
                0,
                side * (innerZ / 2 - 0.005),
            ),
            ...[-1, 1].map((end) =>
                cylinder(
                    kit,
                    brass,
                    { bottom: 0, top: 0.46, radius: 0.05, topRadius: 0.08 },
                    side * (width / 2 - 0.2),
                    end * (depth / 2 - 0.3),
                ),
            ),
            ...mallet(side * 0.12, side * (innerZ / 2 - 0.3)),
        ]),
        cylinder(kit, leather, { bottom: top + 0.005, top: top + 0.012, radius: 0.04 }, 0.1, 0.12),
    ];
}

/** A long polished table in a cradle, with the scoring lines at both ends. */
function buildShuffleboard(kit: FloorKit, { width, depth }: GameSize, { walnut, leather, brass }: TableMaterials) {
    const maple = kit.material("shuffleboardTop", { ...MAPLE, shine: 0.9 });
    const red = kit.material("shuffleboardRed", RED);
    const top = 0.78;
    const line = (x: number): Mesh => box(kit, leather, { width: 0.012, depth: 0.5, bottom: top, top: top + 0.001 }, x);
    return [
        box(kit, walnut, { width, depth, bottom: 0.5, top: 0.6 }),
        ...[-1, 1].flatMap((side) => [
            box(kit, walnut, { width, depth: 0.05, bottom: 0.6, top: 0.84 }, 0, side * (depth / 2 - 0.025)),
            box(kit, walnut, { width: 0.05, depth, bottom: 0.6, top: 0.84 }, side * (width / 2 - 0.025)),
            line(side * (width / 2 - 0.36)),
            line(side * (width / 2 - 0.51)),
            line(side * (width / 2 - 1.98)),
        ]),
        box(kit, leather, { width: width - 0.1, depth: depth - 0.1, bottom: 0.6, top: 0.62 }),
        box(kit, maple, { width: width - 0.36, depth: 0.5, bottom: 0.68, top }),
        ...[-0.4, 0, 0.4].map((share) =>
            box(kit, walnut, { width: 0.16, depth: depth - 0.2, bottom: 0, top: 0.5 }, share * width),
        ),
        ...[
            [2.8, 0.1, red],
            [2.45, -0.12, brass],
            [1.6, 0.05, brass],
            [2.95, -0.05, red],
        ].map(([x, z, material]) =>
            cylinder(
                kit,
                material as StandardMaterial,
                { bottom: top, top: top + 0.022, radius: 0.03 },
                Number(x),
                Number(z),
            ),
        ),
    ];
}

/** Two sloping boards that face each other across the grass, each with a hole near its top. */
function buildCornhole(kit: FloorKit, { width, depth }: GameSize, { leather }: TableMaterials): Mesh[] {
    const court = kit.material("cornholeCourt", { color: "#6FA85A", glow: 0.25, shine: 0 });
    const maple = kit.material("cornholeBoard", { ...MAPLE, shine: 0.15 });
    const red = kit.material("cornholeRed", RED);
    const blue = kit.material("cornholeBlue", { color: "#2B4FA0", glow: 0.3, shine: 0.1 });
    const [length, slope] = [1.22, 0.17];
    const ends = [-1, 1].flatMap((side) => {
        const middle = side * (width / 2 - length / 2);
        const heightAt = (along: number): number => 0.18 + along * Math.tan(slope);
        const board = box(kit, maple, { width: length, depth: 0.61, bottom: 0.16, top: 0.18 }, middle);
        board.rotation.z = side * slope;
        const hole = cylinder(
            kit,
            leather,
            { bottom: heightAt(0.38) - 0.004, top: heightAt(0.38) + 0.004, radius: 0.076 },
            middle + side * 0.38,
        );
        hole.rotation.z = side * slope;
        const bag = (material: StandardMaterial, along: number, z: number): Mesh => {
            const mesh = box(
                kit,
                material,
                { width: 0.15, depth: 0.15, bottom: heightAt(along), top: heightAt(along) + 0.035 },
                middle + side * along,
                z,
            );
            mesh.rotation.set(0, z * 4, side * slope);
            return mesh;
        };
        return [
            board,
            hole,
            box(kit, maple, { width: 0.04, depth: 0.56, bottom: 0, top: 0.26 }, middle + side * (length / 2 - 0.04)),
            box(kit, maple, { width: 0.04, depth: 0.56, bottom: 0, top: 0.07 }, middle - side * (length / 2 - 0.04)),
            bag(red, 0.12, 0.14),
            bag(blue, -0.2, -0.12),
            bag(side > 0 ? red : blue, -0.38, 0.1),
        ];
    });
    // Shorter grass shows where players throw, and that nobody walks through.
    return [box(kit, court, { width, depth, bottom: 0, top: 0.012 }), ...ends];
}

/** Three greens side by side, one of them with a windmill to putt through. */
function buildMiniGolf(kit: FloorKit, { width, depth }: GameSize, { leather, brass }: TableMaterials): Mesh[] {
    const grass = kit.material("golfGreen", GRASS);
    const ivory = kit.material("golfIvory", IVORY);
    const red = kit.material("golfRed", RED);
    const holeWidth = 2.6;
    const greens = [-1, 0, 1].flatMap((hole) => {
        const x = hole * ((width - holeWidth) / 2);
        const cup = -depth / 2 + 0.8;
        return [
            box(kit, grass, { width: holeWidth, depth, bottom: 0, top: 0.05 }, x),
            ...[-1, 1].flatMap((side) => [
                box(kit, red, { width: 0.12, depth, bottom: 0, top: 0.16 }, x + side * (holeWidth / 2 - 0.06)),
                box(kit, red, { width: holeWidth, depth: 0.12, bottom: 0, top: 0.16 }, x, side * (depth / 2 - 0.06)),
            ]),
            cylinder(kit, leather, { bottom: 0.045, top: 0.052, radius: 0.06 }, x, cup),
            cylinder(kit, brass, { bottom: 0.05, top: 1.3, radius: 0.012 }, x, cup),
            box(kit, red, { width: 0.3, depth: 0.01, bottom: 1.08, top: 1.28 }, x + 0.16, cup),
            ball(kit, ivory, 0.03, x, 0.08, depth / 2 - 0.7),
        ];
    });
    const [left, right] = [-1, 1].map((side) => (side * (width - holeWidth)) / 2);
    const blades = [0, Math.PI / 2].map((turn) => {
        const blade = box(kit, red, { width: 1.5, depth: 0.03, bottom: 1.385, top: 1.515 }, 0, 0.46);
        blade.rotation.z = turn + 0.4;
        return blade;
    });
    return [
        ...greens,
        ...[-1, 1].map((side) => box(kit, ivory, { width: 0.3, depth: 0.7, bottom: 0.05, top: 0.35 }, side * 0.3)),
        cylinder(kit, ivory, { bottom: 0.35, top: 1.6, radius: 0.5, topRadius: 0.32 }),
        cylinder(kit, red, { bottom: 1.6, top: 2, radius: 0.42, topRadius: 0.02 }),
        ...blades,
        // A bank to play off on the left, and a hump on the right.
        box(kit, red, { width: 1.5, depth: 0.14, bottom: 0.05, top: 0.18 }, left - 0.4, 0.4),
        box(kit, red, { width: 1.5, depth: 0.14, bottom: 0.05, top: 0.18 }, left + 0.4, -0.9),
        box(kit, grass, { width: holeWidth - 0.24, depth: 0.9, bottom: 0.05, top: 0.13 }, right, -0.2),
    ];
}

/** A board with a bull's head on it, and the ring that swings to the hook in its nose. */
function buildRingTheBull(kit: FloorKit, { width, depth }: GameSize, { walnut, brass }: TableMaterials): Mesh[] {
    const back = -depth / 2;
    const ring = MeshBuilder.CreateTorus(
        "part",
        { diameter: toScene(0.075), thickness: toScene(0.011), tessellation: 20 },
        kit.scene,
    );
    ring.position.set(0, toScene(1.25), toScene(depth / 2 - 0.1));
    ring.rotation.x = Math.PI / 2;
    kit.place(ring, brass);
    return [
        box(kit, walnut, { width, depth: 0.12, bottom: 0.1, top: 1.9 }, 0, back + 0.06),
        box(kit, brass, { width, depth: 0.16, bottom: 0, top: 0.1 }, 0, back + 0.08),
        box(kit, brass, { width, depth: 0.16, bottom: 1.9, top: 1.95 }, 0, back + 0.08),
        picture(kit, "bullsHead", { width: 0.62, height: 0.62, y: 1.45, z: back + 0.125 }, (ctx, w, h) => {
            ctx.fillStyle = "#1E3A2B";
            ctx.fillRect(0, 0, w, h);
            const oval = (color: string, x: number, y: number, across: number, down: number): void => {
                ctx.fillStyle = color;
                ctx.beginPath();
                ctx.ellipse(x * w, y * h, across * w, down * h, 0, 0, 2 * Math.PI);
                ctx.fill();
            };
            ctx.lineCap = "round";
            ctx.strokeStyle = "#E9D8AE";
            ctx.lineWidth = w * 0.06;
            ctx.beginPath();
            ctx.moveTo(w * 0.12, h * 0.12);
            ctx.quadraticCurveTo(w * 0.16, h * 0.34, w * 0.5, h * 0.3);
            ctx.quadraticCurveTo(w * 0.84, h * 0.34, w * 0.88, h * 0.12);
            ctx.stroke();
            [0.2, 0.8].forEach((x) => oval("#4A2A1A", x, 0.4, 0.1, 0.05));
            oval("#5E3520", 0.5, 0.5, 0.2, 0.27);
            oval("#C79A78", 0.5, 0.72, 0.15, 0.12);
            [0.39, 0.61].forEach((x) => oval("#120B08", x, 0.43, 0.03, 0.035));
            [0.44, 0.56].forEach((x) => oval("#3A1F14", x, 0.7, 0.024, 0.03));
        }),
        cylinder(kit, brass, { bottom: 1.27, top: 1.31, radius: 0.008 }, 0, back + 0.15),
        ring,
        // The string hangs from an arm, because the ceiling is higher in some rooms than in others.
        cylinder(kit, brass, { bottom: 1.29, top: 2.6, radius: 0.003 }, 0, depth / 2 - 0.1),
        box(kit, walnut, { width: 0.06, depth: 0.06, bottom: 1.95, top: 2.62 }, 0, back + 0.06),
        box(kit, brass, { width: 0.03, depth: depth - 0.08, bottom: 2.6, top: 2.63 }),
    ];
}

export const FLOOR_GAMES: Readonly<Record<FloorGameKind, BuildFloorGame>> = {
    bowling: buildBowling,
    "skee-ball": buildSkeeBall,
    "air-hockey": buildAirHockey,
    shuffleboard: buildShuffleboard,
    cornhole: buildCornhole,
    "mini-golf": buildMiniGolf,
    "ring-the-bull": buildRingTheBull,
};
