import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { BULL_HEIGHT, NUMBERS, RINGS } from "../../games/darts/rules/DartBoard";
import { Theme } from "../../ui/Theme";
import { FloorKit, toScene } from "../floor/FloorKit";
import { box, TableMaterials } from "../floor/RoundEndedTable";
import { BOARD_Z, CABINET, LINE_Z, SLATE } from "./DartPlan";

/** The mat that players stand on, up to the line, which is a strip of brass. */
const MAT = { width: 0.72, thickness: 0.004, behindLine: 0.75 };
const LINE = { width: 0.62, depth: 0.03, thickness: 0.012 };
const PIXELS = 1024;
const COLORS = { dark: "#14110F", light: "#E9D8AE", red: "#C22B2F", green: "#1F7A46", wire: "#C9CDD0" };

/** Paints the face with the bull in the middle. Everything is in millimetres. */
function paintFace(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.translate(PIXELS / 2, PIXELS / 2);
    // A round mesh shows its picture upside down.
    ctx.scale(PIXELS / (2 * RINGS.board), -PIXELS / (2 * RINGS.board));
    const disc = (radius: number, color: string): void => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, 2 * Math.PI);
        ctx.fill();
    };
    disc(RINGS.board, "#0B0A0A");
    const half = Math.PI / NUMBERS.length;
    const bands: readonly (readonly [number, readonly [string, string]])[] = [
        [RINGS.doubleOutside, [COLORS.red, COLORS.green]],
        [RINGS.doubleInside, [COLORS.dark, COLORS.light]],
        [RINGS.trebleOutside, [COLORS.red, COLORS.green]],
        [RINGS.trebleInside, [COLORS.dark, COLORS.light]],
    ];
    for (const [radius, colors] of bands) {
        NUMBERS.forEach((_, index) => {
            const middle = index * 2 * half - Math.PI / 2;
            ctx.fillStyle = colors[index % 2];
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.arc(0, 0, radius, middle - half, middle + half);
            ctx.fill();
        });
    }
    disc(RINGS.outerBull, COLORS.green);
    disc(RINGS.bull, COLORS.red);
    ctx.strokeStyle = COLORS.wire;
    ctx.lineWidth = 1.1;
    const { bull, outerBull, trebleInside, trebleOutside, doubleInside, doubleOutside } = RINGS;
    for (const radius of [bull, outerBull, trebleInside, trebleOutside, doubleInside, doubleOutside]) {
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, 2 * Math.PI);
        ctx.stroke();
    }
    NUMBERS.forEach((number, index) => {
        const edge = (index * 2 + 1) * half;
        ctx.beginPath();
        ctx.moveTo(Math.sin(edge) * outerBull, -Math.cos(edge) * outerBull);
        ctx.lineTo(Math.sin(edge) * (doubleOutside + 3), -Math.cos(edge) * (doubleOutside + 3));
        ctx.stroke();
        const angle = index * 2 * half;
        ctx.fillStyle = "#F4EFE2";
        ctx.font = `30px ${Theme.displayFontFamily}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(number), Math.sin(angle) * 196, -Math.cos(angle) * 196 + 2);
    });
    ctx.restore();
}

function buildLine(kit: FloorKit, brass: StandardMaterial, rubber: StandardMaterial): Mesh[] {
    const start = CABINET.z + CABINET.depth / 2;
    const end = LINE_Z + MAT.behindLine;
    const mat = { width: MAT.width, depth: end - start, bottom: 0.002, top: 0.002 + MAT.thickness };
    return [
        box(kit, rubber, mat, 0, (start + end) / 2),
        // Its near edge is what nobody may step over.
        box(
            kit,
            brass,
            { width: LINE.width, depth: LINE.depth, bottom: 0, top: LINE.thickness },
            0,
            LINE_Z - LINE.depth / 2,
        ),
    ];
}

/** Builds a dartboard on a wooden cabinet that stands on the floor, facing +Z. */
export function buildDartboard(kit: FloorKit, { walnut, brass }: TableMaterials): Mesh[] {
    const picture = kit.texture("dartboard", PIXELS, PIXELS, paintFace);
    const face = kit.place(
        MeshBuilder.CreateDisc("part", { radius: toScene(RINGS.board / 1000), tessellation: 64 }, kit.scene),
        kit.material("dartboardFace", { texture: picture, glow: 0.72 }),
    );
    face.position.set(0, toScene(BULL_HEIGHT), toScene(BOARD_Z));
    face.rotation.y = Math.PI;
    const baize = kit.material("dartboardSurround", { color: "#17402B", glow: 0.35 });
    const slate = kit.material("dartboardSlate", { color: "#20262A", glow: 0.45 });
    const round = (radius: number, depth: number, z: number, material = baize): Mesh => {
        const mesh = MeshBuilder.CreateCylinder(
            "part",
            { height: toScene(depth), diameter: toScene(radius * 2), tessellation: 48 },
            kit.scene,
        );
        mesh.rotation.x = Math.PI / 2;
        mesh.position.set(0, toScene(BULL_HEIGHT), toScene(z));
        return kit.place(mesh, material);
    };
    const front = CABINET.z + CABINET.depth / 2;
    return [
        box(kit, walnut, CABINET, 0, CABINET.z),
        box(kit, brass, { width: 0.84, depth: 0.2, bottom: 0, top: 0.12 }, 0, CABINET.z),
        box(kit, brass, { width: 0.84, depth: 0.2, bottom: CABINET.top, top: CABINET.top + 0.05 }, 0, CABINET.z),
        box(kit, baize, { width: 0.7, depth: 0.012, bottom: 1.36, top: 2.12 }, 0, front),
        round(0.25, 0.03, front + 0.018, walnut),
        box(
            kit,
            brass,
            {
                width: SLATE.width + SLATE.frame * 2,
                depth: 0.014,
                bottom: SLATE.bottom - SLATE.frame,
                top: SLATE.top + SLATE.frame,
            },
            0,
            front,
        ),
        box(kit, slate, { ...SLATE, depth: (SLATE.front - front) * 2 }, 0, front),
        face,
        ...buildLine(kit, brass, slate),
    ];
}
