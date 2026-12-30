import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { Theme } from "../../ui/Theme";
import { FloorKit, toScene } from "../floor/FloorKit";
import { FELT_HEIGHT } from "../floor/RoundEndedTable";
import { SURFACE_DRAW_ORDER } from "./CardDrawOrder";
import { FeltArea, FeltZone, ZONE_CORNER } from "./FeltZoneLayout";

type Context = CanvasRenderingContext2D;
export type Paint = (ctx: Context, width: number, height: number) => void;

const PRINT_PIXELS_PER_UNIT = 165;
const PRINT_CLEARANCE = 0.004;
const SIGN_PIXELS_PER_UNIT = 220;
const SIGN_CLEARANCE = 0.008;

/** Text is written at this size and then scaled, because Firefox draws nothing in a font smaller than a pixel. */
const WRITTEN_PIXELS = 100;

/** Writes one line round a point, small enough to fit its width. */
export function writeOnFelt(
    ctx: Context,
    text: string,
    x: number,
    y: number,
    size: number,
    color: string,
    maxWidth: number,
): void {
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `${WRITTEN_PIXELS}px ${Theme.displayFontFamily}`;
    const scale = Math.min(size / WRITTEN_PIXELS, maxWidth / ctx.measureText(text).width);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillText(text, 0, 0);
    ctx.restore();
}

/** Paints a betting spot's outline, with the coloured strip for its name. Sizes are in scene units. */
export function paintZone(ctx: Context, { x, z, width, depth, labelDepth = 0 }: FeltZone, color: string): void {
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
}

/** Lays a picture flat on the felt, the right way up for the player. Heights are in scene units above the felt. */
function layPicture(
    kit: FloorKit,
    name: string,
    area: FeltArea,
    height: number,
    felt: number,
    material: StandardMaterial,
): Mesh {
    const mesh = kit.place(
        MeshBuilder.CreateGround(name, { width: area.width, height: area.depth }, kit.scene),
        material,
    );
    mesh.position.set(area.x, toScene(felt) + height, area.z);
    mesh.rotation.y = Math.PI;
    mesh.alphaIndex = SURFACE_DRAW_ORDER;
    return mesh;
}

/** A see-through picture that is lit a little by the room, as print on felt is. */
function printMaterial(kit: FloorKit, name: string, texture: DynamicTexture, glow: number): StandardMaterial {
    const material = kit.material(name, { texture, glow });
    material.opacityTexture = texture;
    return material;
}

/** A picture on the felt that can be painted again. */
export interface FeltPrint {
    readonly mesh: Mesh;
    readonly repaint: (paint: Paint) => void;
}

function repainter(texture: DynamicTexture, width: number, height: number): FeltPrint["repaint"] {
    return (paint) => {
        // Babylon types its own narrow canvas interface; the browser hands back the full 2D context.
        paint(texture.getContext() as unknown as Context, width, height);
        texture.update();
    };
}

/**
 * Prints a game's betting spots on its felt.
 * @param name Tells everything about the picture, as for a texture.
 * @param paint Paints in scene units round the middle of the felt, with the player at the bottom.
 * @param felt How high the felt is above the floor, in metres.
 */
export function layPrint(
    kit: FloorKit,
    name: string,
    area: FeltArea,
    paint: (ctx: Context) => void,
    felt = FELT_HEIGHT,
): FeltPrint {
    const [width, height] = [area.width, area.depth].map((units) => Math.round(units * PRINT_PIXELS_PER_UNIT));
    const paintInUnits = (ctx: Context, painter: (ctx: Context) => void): void => {
        ctx.clearRect(0, 0, width, height);
        ctx.save();
        ctx.scale(PRINT_PIXELS_PER_UNIT, PRINT_PIXELS_PER_UNIT);
        // The player's left is at the left of the picture, and +X.
        ctx.translate(area.width / 2 + area.x, area.depth / 2 - area.z);
        painter(ctx);
        ctx.restore();
    };
    const texture = kit.texture(name, width, height, (ctx) => paintInUnits(ctx, paint));
    const repaint = repainter(texture, width, height);
    return {
        mesh: layPicture(kit, name, area, PRINT_CLEARANCE, felt, printMaterial(kit, name, texture, 0.45)),
        repaint: (painter) => repaint((ctx) => paintInUnits(ctx, (scaled) => painter(scaled, area.width, area.depth))),
    };
}

/** Lays an empty sign on the felt. It paints in pixels, from its top left corner. */
export function laySign(kit: FloorKit, name: string, area: FeltArea, felt = FELT_HEIGHT): FeltPrint {
    const [width, height] = [area.width, area.depth].map((units) => Math.round(units * SIGN_PIXELS_PER_UNIT));
    const texture = kit.texture(name, width, height, () => undefined);
    const mesh = layPicture(kit, name, area, SIGN_CLEARANCE, felt, printMaterial(kit, name, texture, 1));
    // Over the print, which can have lines that belong to the sign.
    mesh.alphaIndex = SURFACE_DRAW_ORDER + 1;
    return { mesh, repaint: repainter(texture, width, height) };
}

/** What the strip in the middle of the felt says. */
export function paintMessage(ctx: Context, width: number, height: number, text: string, isWin: boolean): void {
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "rgba(6, 18, 23, 0.72)";
    ctx.beginPath();
    ctx.roundRect(0, 0, width, height, height / 2);
    ctx.fill();
    const color = isWin ? Theme.color.bulbLit : Theme.color.mustard;
    ctx.shadowColor = Theme.color.bulbGlow;
    ctx.shadowBlur = isWin ? height * 0.25 : 0;
    writeOnFelt(ctx, text, width / 2, height * 0.53, height * 0.6, color, width - height);
    ctx.shadowBlur = 0;
}
