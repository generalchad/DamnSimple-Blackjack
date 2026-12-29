import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { EDGE_RADIUS, HOLE_RADIUS, LINES, PEG_PLACES, PEG_RADIUS } from "../../games/crokinole/rules/CrokinoleBoard";
import { FloorKit, toScene } from "../floor/FloorKit";
import { cylinder, FELT_HEIGHT, roundEndedSlab, TableMaterials } from "../floor/RoundEndedTable";

/** The table that a board game stands on, by its middle and its rounded ends, in metres. */
export interface TableSize {
    readonly reach: number;
    readonly radius: number;
}

export const DITCH_RADIUS = 0.405;
const RIM_RADIUS = 0.435;
const RIM_TOP = FELT_HEIGHT + 0.045;
const DITCH_TOP = RIM_TOP + 0.001;
/** How high the wood that discs slide on is above the floor. */
export const CROKINOLE_HEIGHT = RIM_TOP + 0.012;
const PEG_HEIGHT = 0.016;
const PIXELS = 1024;

/** Maple with its rings and quarters inked on, painted in metres round the middle. */
function paintBoard(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = "#D9A968";
    ctx.fillRect(0, 0, PIXELS, PIXELS);
    for (let line = 0; line < 90; line++) {
        // Long pale and dark streaks, like the grain of a plank.
        const y = ((line * 0.618) % 1) * PIXELS;
        ctx.strokeStyle = line % 3 === 0 ? "rgba(255, 232, 190, 0.22)" : "rgba(120, 72, 28, 0.13)";
        ctx.lineWidth = 1 + (line % 5);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(PIXELS / 3, y + 14 * Math.sin(line), (PIXELS * 2) / 3, y - 14 * Math.cos(line), PIXELS, y);
        ctx.stroke();
    }
    ctx.save();
    ctx.translate(PIXELS / 2, PIXELS / 2);
    ctx.scale(PIXELS / (2 * EDGE_RADIUS), PIXELS / (2 * EDGE_RADIUS));
    const ring = (radius: number, color: string): void => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, 2 * Math.PI);
        ctx.fill();
    };
    ring(LINES.fifteen, "rgba(158, 43, 37, 0.24)");
    ctx.strokeStyle = "#3A2312";
    ctx.lineWidth = 0.0021;
    for (const radius of Object.values(LINES)) {
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, 2 * Math.PI);
        ctx.stroke();
    }
    for (const angle of [1, 3, 5, 7].map((quarter) => (quarter * Math.PI) / 4)) {
        ctx.beginPath();
        ctx.moveTo(Math.cos(angle) * LINES.ten, Math.sin(angle) * LINES.ten);
        ctx.lineTo(Math.cos(angle) * LINES.outer, Math.sin(angle) * LINES.outer);
        ctx.stroke();
    }
    ring(HOLE_RADIUS + 0.0015, "#3A2312");
    ring(HOLE_RADIUS, "#1B0F07");
    ctx.restore();
}

/** A plain table with rounded ends, for games that bring their own board. */
export function buildPlainTable(
    kit: FloorKit,
    size: TableSize,
    materials: TableMaterials,
    wood: StandardMaterial,
): Mesh[] {
    return [...buildTableBase(kit, size, materials), buildTableTop(kit, size, wood)];
}

/** What a plain table stands on, with the edge under its top. */
export function buildTableBase(
    kit: FloorKit,
    { reach, radius }: TableSize,
    { walnut, brass }: Pick<TableMaterials, "walnut" | "brass">,
): Mesh[] {
    return [
        cylinder(kit, brass, { bottom: 0, top: 0.04, radius: 0.34, topRadius: 0.3 }),
        cylinder(kit, walnut, { bottom: 0.04, top: 0.5, radius: 0.15, topRadius: 0.08 }),
        cylinder(kit, walnut, { bottom: 0.5, top: FELT_HEIGHT - 0.05, radius: 0.08, topRadius: 0.3 }),
        roundEndedSlab(kit, walnut, reach, { radius, bottom: FELT_HEIGHT - 0.06, top: FELT_HEIGHT - 0.012 }),
    ];
}

export function buildTableTop(kit: FloorKit, { reach, radius }: TableSize, material: StandardMaterial): Mesh {
    return roundEndedSlab(kit, material, reach, {
        radius: radius - 0.012,
        bottom: FELT_HEIGHT - 0.012,
        top: FELT_HEIGHT,
    });
}

/** Builds a table of light wood, with a crokinole board on it. */
export function buildCrokinoleTable(kit: FloorKit, size: TableSize, materials: TableMaterials): Mesh[] {
    const pine = kit.material("crokinoleTable", { color: "#B98549", glow: 0.25, shine: 0.15 });
    const ditch = kit.material("crokinoleDitch", { color: "#2A1A10", glow: 0.4 });
    const wood = kit.texture("crokinoleBoard", PIXELS, PIXELS, paintBoard);
    const board = kit.material("crokinoleBoard", { texture: wood, glow: 0.45, shine: 0.12 });
    const top = kit.place(
        MeshBuilder.CreateDisc("part", { radius: toScene(EDGE_RADIUS), tessellation: 72 }, kit.scene),
        board,
    );
    top.rotation.x = Math.PI / 2;
    top.position.y = toScene(CROKINOLE_HEIGHT);
    return [
        ...buildPlainTable(kit, size, materials, pine),
        cylinder(kit, materials.walnut, { bottom: FELT_HEIGHT, top: RIM_TOP, radius: RIM_RADIUS }),
        cylinder(kit, ditch, { bottom: FELT_HEIGHT, top: DITCH_TOP, radius: DITCH_RADIUS }),
        cylinder(kit, pine, { bottom: DITCH_TOP, top: CROKINOLE_HEIGHT - 0.001, radius: EDGE_RADIUS }),
        top,
        ...PEG_PLACES.map(({ x, z }) =>
            cylinder(
                kit,
                materials.brass,
                { bottom: CROKINOLE_HEIGHT, top: CROKINOLE_HEIGHT + PEG_HEIGHT, radius: PEG_RADIUS },
                x,
                z,
            ),
        ),
    ];
}
