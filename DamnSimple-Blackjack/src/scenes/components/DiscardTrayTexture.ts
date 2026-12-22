import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Scene } from "@babylonjs/core/scene";
import { DISCARD_TRAY_DEPTH, DISCARD_TRAY_WIDTH } from "../../Constants";
import { Theme } from "../../ui/Theme";
import { paintStarburst } from "../../ui/Motifs";

const TEXTURE_WIDTH = 256;
const TEXTURE_HEIGHT = Math.round(TEXTURE_WIDTH * (DISCARD_TRAY_DEPTH / DISCARD_TRAY_WIDTH));
const FRAME = 22;

/** Paints the discard holder from above: a walnut frame with a brass edge round a smoked acrylic well. */
export function createDiscardTrayTexture(scene: Scene, name: string): DynamicTexture {
    const texture = new DynamicTexture(name, { width: TEXTURE_WIDTH, height: TEXTURE_HEIGHT }, scene, true);
    // Babylon types its own narrow canvas interface; the browser hands back the full 2D context.
    const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;

    ctx.fillStyle = Theme.color.walnut;
    ctx.fillRect(0, 0, TEXTURE_WIDTH, TEXTURE_HEIGHT);
    ctx.strokeStyle = Theme.color.brass;
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, TEXTURE_WIDTH - 6, TEXTURE_HEIGHT - 6);

    const wellWidth = TEXTURE_WIDTH - FRAME * 2;
    const wellHeight = TEXTURE_HEIGHT - FRAME * 2;
    const well = ctx.createLinearGradient(FRAME, FRAME, FRAME + wellWidth, FRAME + wellHeight);
    well.addColorStop(0, "#2A2420");
    well.addColorStop(1, "#0E0B0A");
    ctx.fillStyle = well;
    ctx.fillRect(FRAME, FRAME, wellWidth, wellHeight);

    // A diagonal sheen sells the acrylic as glossy.
    ctx.save();
    ctx.beginPath();
    ctx.rect(FRAME, FRAME, wellWidth, wellHeight);
    ctx.clip();
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = Theme.color.text;
    ctx.beginPath();
    ctx.moveTo(FRAME, FRAME + wellHeight * 0.55);
    ctx.lineTo(FRAME + wellWidth * 0.55, FRAME);
    ctx.lineTo(FRAME + wellWidth * 0.8, FRAME);
    ctx.lineTo(FRAME, FRAME + wellHeight * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.globalAlpha = 0.5;
    paintStarburst(ctx, TEXTURE_WIDTH / 2, TEXTURE_HEIGHT / 2, 30, 9, 8, Theme.color.brass);
    ctx.globalAlpha = 1;

    texture.update(false);
    return texture;
}
