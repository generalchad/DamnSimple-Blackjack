import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Scene } from "@babylonjs/core/scene";
import { Theme } from "../../ui/Theme";
import { paintBoomerang, paintStarburst } from "../../ui/Motifs";
import { createSeededRandom } from "./SeededRandom";
import { CARPET_MOTIF_SIZE, CarpetMotifPlacement, layoutCarpetMotifs } from "./CarpetLayout";

const TILE_SIZE = 512;
const MOTIF_SEED = 1964;
const SPECKS = 2600;
const { orbitRadius, orbitMinorRadius, orbitLineWidth, boomerangLength, boomerangThickness, starburstRadius } =
    CARPET_MOTIF_SIZE;

/**
 * Paints one repeating tile of casino carpet: a dark oxblood ground scattered with starbursts,
 * boomerangs and atomic orbits. `layoutCarpetMotifs` keeps every motif inside its own cell, so
 * none overlap and the tile repeats without a seam.
 */
export function createCarpetTexture(scene: Scene, name: string, tilesU: number, tilesV: number): DynamicTexture {
    const texture = new DynamicTexture(name, { width: TILE_SIZE, height: TILE_SIZE }, scene, true);
    // Babylon types its own narrow canvas interface; the browser hands back the full 2D context.
    const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;
    const random = createSeededRandom(MOTIF_SEED);

    ctx.fillStyle = Theme.color.carpet;
    ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
    paintSpecks(ctx, random);
    for (const motif of layoutCarpetMotifs(TILE_SIZE, random)) {
        paintMotif(ctx, motif);
    }

    texture.update(false);
    texture.wrapU = Texture.WRAP_ADDRESSMODE;
    texture.wrapV = Texture.WRAP_ADDRESSMODE;
    texture.uScale = tilesU;
    texture.vScale = tilesV;
    return texture;
}

function paintMotif(ctx: CanvasRenderingContext2D, { kind, x, y, rotation }: CarpetMotifPlacement): void {
    switch (kind) {
        case "atom":
            paintOrbit(ctx, x, y, rotation);
            return;
        case "tealBoomerang":
            paintBoomerang(ctx, x, y, boomerangLength, boomerangThickness, rotation, Theme.color.carpetTeal);
            return;
        case "goldBoomerang":
            paintBoomerang(ctx, x, y, boomerangLength, boomerangThickness, rotation, Theme.color.carpetGold);
            return;
        case "starburst":
            paintStarburst(ctx, x, y, starburstRadius, starburstRadius * 0.3, 8, Theme.color.carpetGold);
            return;
    }
}

function paintSpecks(ctx: CanvasRenderingContext2D, random: () => number): void {
    ctx.save();
    for (let i = 0; i < SPECKS; i++) {
        ctx.globalAlpha = 0.08 + random() * 0.12;
        ctx.fillStyle = i % 3 === 0 ? Theme.color.carpetGold : Theme.color.walnutDark;
        ctx.fillRect(random() * TILE_SIZE, random() * TILE_SIZE, 2, 2);
    }
    ctx.restore();
}

function paintOrbit(ctx: CanvasRenderingContext2D, cx: number, cy: number, tilt: number): void {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = Theme.color.carpetTeal;
    ctx.lineWidth = orbitLineWidth;
    for (let ring = 0; ring < 3; ring++) {
        ctx.beginPath();
        ctx.ellipse(0, 0, orbitRadius, orbitMinorRadius, tilt + (ring * Math.PI) / 3, 0, Math.PI * 2);
        ctx.stroke();
    }
    ctx.fillStyle = Theme.color.carpetGold;
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}
