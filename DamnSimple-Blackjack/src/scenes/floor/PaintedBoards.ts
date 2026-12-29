import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { SCENE_UNITS_PER_METRE } from "../../casino/floor/StationPlacement";
import type { PaintedBoardKind } from "../../casino/floor/StationKinds";
import { buildTableTop, TableSize } from "../crokinole/BoardTableModel";
import { BOARD_ART } from "./BoardArt";
import { BoardArt, BoardPen } from "./BoardPen";
import { CARD_ART } from "./CardArt";
import { FloorKit } from "./FloorKit";
import { box, FELT_HEIGHT } from "./RoundEndedTable";

const ART: Readonly<Record<PaintedBoardKind, BoardArt>> = { ...BOARD_ART, ...CARD_ART };

const PIXELS_PER_CENTIMETRE = 8;
/** How far the wood under a board reaches past it, and how thick the board is, in metres. */
const EDGE = 0.012;
const THICKNESS = 0.014;
const EDGE_COLOR = "#5A3A22";
/** Beside the board, its picture has a strip of plain paint: the table's colour above, and that of the edge below. */
const STRIP_PIXELS = 24;
const TABLE_PAINT = 0.75;
const EDGE_PAINT = 0.25;

/**
 * Builds the top of a table for a game that cannot be played yet, with everything on it painted on one flat board.
 * It is all one material, so that a room full of different games draws quickly.
 */
export function buildPaintedBoard(kit: FloorKit, kind: PaintedBoardKind, size: TableSize): Mesh[] {
    const { width, depth, table, paint } = ART[kind];
    const [pixelsX, pixelsY] = [width, depth].map((centimetres) => centimetres * PIXELS_PER_CENTIMETRE);
    const wholeX = pixelsX + STRIP_PIXELS;
    const picture = kit.texture(`board-${kind}`, wholeX, pixelsY, (ctx) => {
        ctx.fillStyle = table;
        ctx.fillRect(pixelsX, 0, STRIP_PIXELS, pixelsY / 2);
        ctx.fillStyle = EDGE_COLOR;
        ctx.fillRect(pixelsX, pixelsY / 2, STRIP_PIXELS, pixelsY / 2);
        ctx.save();
        ctx.translate(pixelsX / 2, pixelsY / 2);
        ctx.scale(PIXELS_PER_CENTIMETRE, PIXELS_PER_CENTIMETRE);
        paint(new BoardPen(ctx));
        ctx.restore();
    });
    const material = kit.material(`board-${kind}`, { texture: picture, glow: 0.4, shine: 0.12 });
    const top = FELT_HEIGHT + THICKNESS;
    const board = { width: width / 100, depth: depth / 100 };
    const edge = {
        width: board.width + 2 * EDGE,
        depth: board.depth + 2 * EDGE,
        bottom: FELT_HEIGHT,
        top: top - 0.002,
    };
    const strip = 1 - STRIP_PIXELS / 2 / wholeX;
    return [
        texturedFrom(buildTableTop(kit, size, material), () => [strip, TABLE_PAINT]),
        texturedFrom(box(kit, material, edge), () => [strip, EDGE_PAINT]),
        // The player sits at +Z and looks the other way, so their right is at -X.
        texturedFrom(box(kit, material, { ...board, bottom: top - 0.004, top }), (x, z) => [
            ((0.5 - x / board.width) * pixelsX) / wholeX,
            0.5 - z / board.depth,
        ]),
    ];
}

/** Gives every corner of a mesh a place on its texture by where it is, in metres from the middle of the table. */
function texturedFrom(mesh: Mesh, placeFor: (x: number, z: number) => [number, number]): Mesh {
    const corners = mesh.getVerticesData("position") ?? [];
    const metres = 1 / SCENE_UNITS_PER_METRE;
    mesh.setVerticesData(
        "uv",
        Array.from({ length: corners.length / 3 }, (_, corner) =>
            placeFor(corners[corner * 3] * metres, corners[corner * 3 + 2] * metres),
        ).flat(),
    );
    return mesh;
}
