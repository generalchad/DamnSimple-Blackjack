import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Scene } from "@babylonjs/core/scene";
import { Theme } from "../../ui/Theme";
import { createSeededRandom } from "./SeededRandom";

const TILE_WIDTH = 512;
const TILE_HEIGHT = 128;
const GRAIN_LINES = 46;
const PORES = 1400;

/**
 * Paints a repeating strip of oiled walnut with the grain running along U, for the dealer's edge,
 * the armrest lip, the chip rack and the discard holder.
 */
export function createWalnutTexture(scene: Scene, name: string): DynamicTexture {
    const texture = new DynamicTexture(name, { width: TILE_WIDTH, height: TILE_HEIGHT }, scene, true);
    // Babylon types its own narrow canvas interface; the browser hands back the full 2D context.
    const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;
    const random = createSeededRandom(1959);

    ctx.fillStyle = Theme.color.walnut;
    ctx.fillRect(0, 0, TILE_WIDTH, TILE_HEIGHT);

    ctx.save();
    for (let i = 0; i < GRAIN_LINES; i++) {
        const y = random() * TILE_HEIGHT;
        const amplitude = 1 + random() * 4;
        // Whole periods across the tile, so the grain meets itself at the seam.
        const periods = 1 + Math.floor(random() * 3);
        const phase = random() * Math.PI * 2;
        ctx.globalAlpha = 0.18 + random() * 0.3;
        ctx.strokeStyle = random() < 0.75 ? Theme.color.walnutDark : Theme.color.walnutLight;
        ctx.lineWidth = 0.6 + random() * 2.2;
        ctx.beginPath();
        for (let x = 0; x <= TILE_WIDTH; x += 8) {
            const offset = Math.sin((x / TILE_WIDTH) * Math.PI * 2 * periods + phase) * amplitude;
            if (x === 0) {
                ctx.moveTo(x, y + offset);
            } else {
                ctx.lineTo(x, y + offset);
            }
        }
        ctx.stroke();
    }
    ctx.fillStyle = Theme.color.walnutDark;
    for (let i = 0; i < PORES; i++) {
        ctx.globalAlpha = 0.25 + random() * 0.3;
        ctx.fillRect(random() * TILE_WIDTH, random() * TILE_HEIGHT, 2 + random() * 4, 1);
    }
    ctx.restore();

    texture.update(false);
    texture.wrapU = Texture.WRAP_ADDRESSMODE;
    texture.wrapV = Texture.WRAP_ADDRESSMODE;
    return texture;
}
