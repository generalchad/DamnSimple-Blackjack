import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { buildCrokinoleTable, buildPlainTable, TableSize } from "../crokinole/BoardTableModel";
import { FloorKit } from "./FloorKit";
import { box, cylinder, FELT_HEIGHT, TableMaterials } from "./RoundEndedTable";

type BuildBoardTable = (kit: FloorKit, size: TableSize, materials: TableMaterials) => Mesh[];

const PIXELS = 512;

/** A carrom board: pale ply in a dark frame, with a pocket in every corner and its lines in red and black. */
function buildCarromTable(kit: FloorKit, size: TableSize, materials: TableMaterials): Mesh[] {
    const cloth = kit.material("carromTable", { color: "#7B2442", glow: 0.3, shine: 0.05 });
    const [half, frame, top] = [0.37, 0.065, FELT_HEIGHT + 0.04];
    const picture = kit.texture("carromBoard", PIXELS, PIXELS, (ctx) => {
        ctx.fillStyle = "#E4C48C";
        ctx.fillRect(0, 0, PIXELS, PIXELS);
        ctx.translate(PIXELS / 2, PIXELS / 2);
        const circle = (x: number, y: number, radius: number, color: string, isFilled: boolean): void => {
            ctx.beginPath();
            ctx.arc(x, y, radius, 0, 2 * Math.PI);
            ctx.fillStyle = ctx.strokeStyle = color;
            ctx.lineWidth = 3;
            if (isFilled) {
                ctx.fill();
            } else {
                ctx.stroke();
            }
        };
        for (const turn of [0, 1, 2, 3]) {
            ctx.save();
            ctx.rotate((turn * Math.PI) / 2);
            circle(PIXELS * 0.46, PIXELS * 0.46, PIXELS * 0.034, "#120B08", true);
            ctx.strokeStyle = "#2A1712";
            ctx.lineWidth = 2;
            ctx.strokeRect(-PIXELS * 0.31, PIXELS * 0.315, PIXELS * 0.62, PIXELS * 0.04);
            circle(PIXELS * 0.31, PIXELS * 0.335, PIXELS * 0.02, "#B3262B", true);
            circle(-PIXELS * 0.31, PIXELS * 0.335, PIXELS * 0.02, "#B3262B", true);
            ctx.restore();
        }
        circle(0, 0, PIXELS * 0.115, "#2A1712", false);
        circle(0, 0, PIXELS * 0.022, "#B3262B", true);
        for (let man = 0; man < 6; man++) {
            const angle = (man * Math.PI) / 3;
            const color = man % 2 === 0 ? "#F7ECD2" : "#231A16";
            circle(Math.cos(angle) * PIXELS * 0.047, Math.sin(angle) * PIXELS * 0.047, PIXELS * 0.021, color, true);
        }
    });
    const ply = kit.material("carromBoard", { texture: picture, glow: 0.45, shine: 0.2 });
    return [
        ...buildPlainTable(kit, size, materials, cloth),
        box(kit, materials.leather, {
            width: 2 * (half + frame),
            depth: 2 * (half + frame),
            bottom: FELT_HEIGHT,
            top: top - 0.008,
        }),
        ...[-1, 1].flatMap((side) => [
            box(
                kit,
                materials.walnut,
                { width: 2 * (half + frame), depth: frame, bottom: FELT_HEIGHT, top: top + 0.012 },
                0,
                side * (half + frame / 2),
            ),
            box(
                kit,
                materials.walnut,
                { width: frame, depth: 2 * half, bottom: FELT_HEIGHT, top: top + 0.012 },
                side * (half + frame / 2),
                0,
            ),
        ]),
        box(kit, ply, { width: 2 * half, depth: 2 * half, bottom: top - 0.01, top }),
    ];
}

/** A thick go board on low feet, with some stones played and a bowl for each player. */
function buildGoTable(kit: FloorKit, size: TableSize, materials: TableMaterials): Mesh[] {
    const lacquer = kit.material("goTable", { color: "#3B1C17", glow: 0.25, shine: 0.5 });
    const [width, depth, top] = [0.424, 0.455, FELT_HEIGHT + 0.11];
    const picture = kit.texture("goBoard", PIXELS, PIXELS, (ctx) => {
        ctx.fillStyle = "#DDB067";
        ctx.fillRect(0, 0, PIXELS, PIXELS);
        const [margin, step] = [PIXELS * 0.045, (PIXELS * 0.91) / 18];
        const at = (line: number): number => margin + line * step;
        ctx.strokeStyle = "#2B1B0E";
        ctx.lineWidth = 1.4;
        for (let line = 0; line < 19; line++) {
            ctx.beginPath();
            ctx.moveTo(at(0), at(line));
            ctx.lineTo(at(18), at(line));
            ctx.moveTo(at(line), at(0));
            ctx.lineTo(at(line), at(18));
            ctx.stroke();
        }
        const stone = (x: number, y: number, color: string, share: number): void => {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(at(x), at(y), step * share, 0, 2 * Math.PI);
            ctx.fill();
        };
        [3, 9, 15].forEach((x) => [3, 9, 15].forEach((y) => stone(x, y, "#2B1B0E", 0.13)));
        const black = [
            [15, 3],
            [16, 15],
            [3, 16],
            [13, 2],
            [2, 13],
            [9, 15],
        ];
        const white = [
            [3, 3],
            [15, 16],
            [5, 2],
            [16, 13],
            [2, 5],
            [13, 16],
        ];
        black.forEach(([x, y]) => stone(x, y, "#141214", 0.47));
        white.forEach(([x, y]) => stone(x, y, "#F5F1E6", 0.47));
    });
    const kaya = kit.material("goWood", { color: "#D3A45C", glow: 0.35, shine: 0.1 });
    const face = kit.material("goBoard", { texture: picture, glow: 0.45, shine: 0.1 });
    return [
        ...buildPlainTable(kit, size, materials, lacquer),
        box(kit, kaya, { width, depth, bottom: FELT_HEIGHT + 0.03, top }),
        box(kit, face, { width: width - 0.002, depth: depth - 0.002, bottom: top, top: top + 0.001 }),
        ...[-1, 1].flatMap((x) =>
            [-1, 1].map((z) =>
                cylinder(
                    kit,
                    materials.walnut,
                    { bottom: FELT_HEIGHT, top: FELT_HEIGHT + 0.03, radius: 0.028 },
                    x * 0.16,
                    z * 0.17,
                ),
            ),
        ),
        cylinder(
            kit,
            materials.walnut,
            { bottom: FELT_HEIGHT, top: FELT_HEIGHT + 0.07, radius: 0.05, topRadius: 0.06 },
            -0.36,
            0.14,
        ),
        cylinder(
            kit,
            materials.walnut,
            { bottom: FELT_HEIGHT, top: FELT_HEIGHT + 0.07, radius: 0.05, topRadius: 0.06 },
            0.36,
            -0.14,
        ),
    ];
}

export const BOARD_TABLES: Readonly<Record<"crokinole" | "carrom" | "go", BuildBoardTable>> = {
    crokinole: buildCrokinoleTable,
    carrom: buildCarromTable,
    go: buildGoTable,
};
