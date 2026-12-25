import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { BaccaratBet, PAIR_ODDS, TIE_ODDS } from "../../games/baccarat/rules/BaccaratBets";
import type { Winner } from "../../games/baccarat/rules/Coup";
import { paintStarburst } from "../../ui/Motifs";
import { Theme } from "../../ui/Theme";
import { SURFACE_DRAW_ORDER } from "../components/CardDrawOrder";
import { ZONE_CORNER } from "../components/FeltZoneLayout";
import { FloorKit, toScene } from "../floor/FloorKit";
import { FELT_HEIGHT } from "../floor/RoundEndedTable";
import { BACCARAT_ZONES, BEAD_GRID, BEAD_PLATE, FeltArea, placeBeads } from "./BaccaratLayout";

type Context = CanvasRenderingContext2D;

/** Everything printed on the felt lies inside this. */
const PRINT: FeltArea = { x: 0, z: 0, width: 12.4, depth: 6 };
const PRINT_PIXELS_PER_UNIT = 165;

/** Player's blue and Banker's red are the same on the felt, the scoreboard and the totals. */
export const WINNER_COLORS: Readonly<Record<Winner, string>> = {
    player: "#2F7BE0",
    banker: "#E23A3F",
    tie: "#2FA866",
};
const WINNER_LETTERS: Readonly<Record<Winner, string>> = { player: "P", banker: "B", tie: "T" };

const ZONE_PRINT: Readonly<Record<BaccaratBet, { name: string; pays: string; color: string }>> = {
    player: { name: "PLAYER", pays: "1 TO 1", color: WINNER_COLORS.player },
    banker: { name: "BANKER", pays: "1 TO 1, LESS 5%", color: WINNER_COLORS.banker },
    tie: { name: "TIE", pays: `${TIE_ODDS.pays} TO 1`, color: WINNER_COLORS.tie },
    playerPair: { name: "PLAYER PAIR", pays: `${PAIR_ODDS.pays} TO 1`, color: WINNER_COLORS.player },
    bankerPair: { name: "BANKER PAIR", pays: `${PAIR_ODDS.pays} TO 1`, color: WINNER_COLORS.banker },
};

function write(ctx: Context, text: string, x: number, y: number, size: number, color: string, maxWidth: number): void {
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `${size}px ${Theme.displayFontFamily}`;
    const fit = Math.min(1, maxWidth / ctx.measureText(text).width);
    ctx.font = `${size * fit}px ${Theme.displayFontFamily}`;
    ctx.fillText(text, x, y);
}

/** Paints in scene units, with the player at the bottom of the picture. */
function paintPrint(ctx: Context): void {
    ctx.scale(PRINT_PIXELS_PER_UNIT, PRINT_PIXELS_PER_UNIT);
    ctx.translate(PRINT.width / 2, PRINT.depth / 2);
    for (const { id, x, z, width, depth, labelDepth = 0 } of BACCARAT_ZONES) {
        const { name, pays, color } = ZONE_PRINT[id];
        const [left, top] = [-x - width / 2, z - depth / 2];
        ctx.beginPath();
        ctx.roundRect(left, top, width, depth, ZONE_CORNER);
        ctx.fillStyle = "rgba(6, 18, 23, 0.28)";
        ctx.fill();
        ctx.strokeStyle = Theme.color.feltPrint;
        ctx.lineWidth = 0.035;
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(left + 0.07, top + 0.07, width - 0.14, labelDepth - 0.07, ZONE_CORNER * 0.6);
        ctx.fill();
        const middle = top + (labelDepth + 0.07) / 2;
        if (labelDepth > 0.5) {
            write(ctx, name, -x, middle - 0.1, 0.34, Theme.color.signFace, width - 0.4);
            write(ctx, pays, -x, middle + 0.17, 0.17, Theme.color.signFace, width - 0.4);
        } else {
            write(ctx, `${name}  ${pays}`, -x, middle + 0.01, 0.21, Theme.color.signFace, width - 0.3);
        }
    }
    const { x, z, width, depth } = BEAD_PLATE;
    ctx.beginPath();
    ctx.roundRect(-x - width / 2 - 0.05, z - depth / 2 - 0.05, width + 0.1, depth + 0.1, 0.08);
    ctx.fillStyle = Theme.color.signFace;
    ctx.fill();
    ctx.strokeStyle = Theme.color.brass;
    ctx.lineWidth = 0.05;
    ctx.stroke();
    ctx.strokeStyle = "rgba(6, 18, 23, 0.18)";
    ctx.lineWidth = 0.012;
    ctx.beginPath();
    for (let column = 1; column < BEAD_GRID.columns; column++) {
        const line = -x - width / 2 + (column * width) / BEAD_GRID.columns;
        ctx.moveTo(line, z - depth / 2);
        ctx.lineTo(line, z + depth / 2);
    }
    for (let row = 1; row < BEAD_GRID.rows; row++) {
        const line = z - depth / 2 + (row * depth) / BEAD_GRID.rows;
        ctx.moveTo(-x - width / 2, line);
        ctx.lineTo(-x + width / 2, line);
    }
    ctx.stroke();
    for (const side of [-1, 1]) {
        paintStarburst(ctx, side * 0.2, 2.45, 0.13, 0.03, 4, Theme.color.feltPrint);
    }
    paintStarburst(ctx, 0, 2.45, 0.22, 0.05, 8, Theme.color.feltPrint);
}

/** Lays a picture flat on the felt, the right way up for the player. Heights are in scene units above the felt. */
export function layPicture(
    kit: FloorKit,
    name: string,
    area: FeltArea,
    height: number,
    material: StandardMaterial,
): Mesh {
    const mesh = kit.place(
        MeshBuilder.CreateGround(name, { width: area.width, height: area.depth }, kit.scene),
        material,
    );
    mesh.position.set(area.x, toScene(FELT_HEIGHT) + height, area.z);
    mesh.rotation.y = Math.PI;
    mesh.alphaIndex = SURFACE_DRAW_ORDER;
    return mesh;
}

/** A see-through picture that is lit a little by the room, as print on felt is. */
export function printMaterial(kit: FloorKit, name: string, texture: DynamicTexture, glow: number): StandardMaterial {
    const material = kit.material(name, { texture, glow });
    material.opacityTexture = texture;
    return material;
}

const PRINT_CLEARANCE = 0.004;

/** The betting spots and the empty scoreboard. A table that nobody sits at has them too. */
export function layFeltPrint(kit: FloorKit): Mesh {
    const texture = kit.texture(
        "baccaratFelt",
        Math.round(PRINT.width * PRINT_PIXELS_PER_UNIT),
        Math.round(PRINT.depth * PRINT_PIXELS_PER_UNIT),
        paintPrint,
    );
    return layPicture(kit, "baccaratPrint", PRINT, PRINT_CLEARANCE, printMaterial(kit, "baccaratPrint", texture, 0.45));
}

/** A dot for each coup on the scoreboard, with its winner's letter. */
export function paintBeads(ctx: Context, width: number, height: number, winners: readonly Winner[]): void {
    ctx.clearRect(0, 0, width, height);
    const pitch = width / BEAD_GRID.columns;
    for (const { winner, column, row } of placeBeads(winners)) {
        const [x, y] = [(column + 0.5) * pitch, (row + 0.5) * pitch];
        ctx.fillStyle = WINNER_COLORS[winner];
        ctx.beginPath();
        ctx.arc(x, y, pitch * 0.42, 0, Math.PI * 2);
        ctx.fill();
        write(ctx, WINNER_LETTERS[winner], x, y + pitch * 0.03, pitch * 0.56, "#FFFFFF", pitch);
    }
}

export function paintMessage(ctx: Context, width: number, height: number, text: string, isWin: boolean): void {
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "rgba(6, 18, 23, 0.72)";
    ctx.beginPath();
    ctx.roundRect(0, 0, width, height, height / 2);
    ctx.fill();
    const color = isWin ? Theme.color.bulbLit : Theme.color.mustard;
    ctx.shadowColor = Theme.color.bulbGlow;
    ctx.shadowBlur = isWin ? height * 0.25 : 0;
    write(ctx, text, width / 2, height * 0.53, height * 0.6, color, width - height);
    ctx.shadowBlur = 0;
}

export function paintTotal(ctx: Context, size: number, side: "player" | "banker", total: number | null): void {
    ctx.clearRect(0, 0, size, size);
    if (total === null) {
        return;
    }
    ctx.fillStyle = WINNER_COLORS[side];
    ctx.strokeStyle = Theme.color.signFace;
    ctx.lineWidth = size * 0.05;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.46, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    write(ctx, String(total), size / 2, size * 0.53, size * 0.66, "#FFFFFF", size);
}
