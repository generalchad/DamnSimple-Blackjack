import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Scene } from "@babylonjs/core/scene";
import { Constants } from "../../Constants";
import { Theme } from "../../ui/Theme";
import { paintStarburst } from "../../ui/Motifs";

const TEXTURE_WIDTH = 512;
const TEXTURE_HEIGHT = Math.round(TEXTURE_WIDTH * Constants.CARD_ASPECT_RATIO);
const CORNER_RADIUS = (Constants.CARD_CORNER_RADIUS / Constants.CARD_WIDTH) * TEXTURE_WIDTH;
const PANEL_INSET = TEXTURE_WIDTH * 0.07;
const FRAME_INSET = PANEL_INSET + TEXTURE_WIDTH * 0.035;
const LATTICE_SPACING = 26;

/**
 * - "card": transparent outside the rounded corners, for a flat rectangle that must look like a card.
 * - "sheet": paper to every edge, for geometry that already has the card's outline. An opaque
 *   material would otherwise sample the transparent corners as black.
 */
export type CardBackOutline = "card" | "sheet";

/**
 * Paints the back shared by every card, after a 1960s house deck: a cream border round a
 * casino-red panel with a fine diamond lattice and a central brass starburst medallion.
 * The design reads the same upside down, so it does not matter which way a card is turned.
 */
export function createCardBackTexture(scene: Scene, name: string, outline: CardBackOutline): DynamicTexture {
    const texture = new DynamicTexture(name, { width: TEXTURE_WIDTH, height: TEXTURE_HEIGHT }, scene, true);
    texture.hasAlpha = outline === "card";
    // Babylon types its own narrow canvas interface; the browser hands back the full 2D context.
    const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;

    ctx.clearRect(0, 0, TEXTURE_WIDTH, TEXTURE_HEIGHT);
    if (outline === "sheet") {
        ctx.fillStyle = Theme.color.text;
        ctx.fillRect(0, 0, TEXTURE_WIDTH, TEXTURE_HEIGHT);
    }
    paintPaper(ctx);
    paintPanel(ctx);
    paintMedallion(ctx);

    texture.update(false);
    return texture;
}

function paintPaper(ctx: CanvasRenderingContext2D): void {
    traceRoundedRect(ctx, 0, CORNER_RADIUS);
    ctx.fillStyle = Theme.color.text;
    ctx.fill();
    // A hairline keeps one cream-bordered card distinct from the one beneath it.
    ctx.save();
    traceRoundedRect(ctx, 1.5, CORNER_RADIUS - 1.5);
    ctx.globalAlpha = 0.45;
    ctx.strokeStyle = Theme.color.shadow;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
}

function paintPanel(ctx: CanvasRenderingContext2D): void {
    const gradient = ctx.createRadialGradient(
        TEXTURE_WIDTH / 2,
        TEXTURE_HEIGHT / 2,
        0,
        TEXTURE_WIDTH / 2,
        TEXTURE_HEIGHT / 2,
        TEXTURE_HEIGHT * 0.6,
    );
    gradient.addColorStop(0, Theme.color.cardBack);
    gradient.addColorStop(1, Theme.color.cardBackDeep);

    traceRoundedRect(ctx, PANEL_INSET, CORNER_RADIUS * 0.5);
    ctx.fillStyle = gradient;
    ctx.fill();

    ctx.save();
    traceRoundedRect(ctx, PANEL_INSET, CORNER_RADIUS * 0.5);
    ctx.clip();
    paintLattice(ctx);
    ctx.restore();

    traceRoundedRect(ctx, FRAME_INSET, CORNER_RADIUS * 0.25);
    ctx.strokeStyle = Theme.color.text;
    ctx.lineWidth = 3;
    ctx.stroke();
}

/** A fine diamond lattice centred on the card, so it reads the same either way up. */
function paintLattice(ctx: CanvasRenderingContext2D): void {
    const cx = TEXTURE_WIDTH / 2;
    const cy = TEXTURE_HEIGHT / 2;
    const reach = TEXTURE_HEIGHT;
    const lines = Math.ceil(reach / LATTICE_SPACING);

    ctx.save();
    ctx.globalAlpha = 0.32;
    ctx.strokeStyle = Theme.color.text;
    ctx.lineWidth = 1.5;
    for (let i = -lines; i <= lines; i++) {
        const offset = i * LATTICE_SPACING;
        ctx.beginPath();
        ctx.moveTo(cx + offset - reach, cy - reach);
        ctx.lineTo(cx + offset + reach, cy + reach);
        ctx.moveTo(cx + offset + reach, cy - reach);
        ctx.lineTo(cx + offset - reach, cy + reach);
        ctx.stroke();
    }

    ctx.globalAlpha = 0.5;
    ctx.fillStyle = Theme.color.text;
    for (let row = -lines; row <= lines; row++) {
        for (let column = -lines; column <= lines; column++) {
            ctx.beginPath();
            ctx.arc(cx + column * LATTICE_SPACING, cy + row * LATTICE_SPACING, 1.8, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    ctx.restore();
}

function paintMedallion(ctx: CanvasRenderingContext2D): void {
    const centreX = TEXTURE_WIDTH / 2;
    const centreY = TEXTURE_HEIGHT / 2;
    const outerRadius = TEXTURE_WIDTH * 0.17;

    ctx.save();
    ctx.beginPath();
    ctx.arc(centreX, centreY, outerRadius, 0, Math.PI * 2);
    ctx.fillStyle = Theme.color.cardBackDeep;
    ctx.fill();
    ctx.strokeStyle = Theme.color.brass;
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(centreX, centreY, outerRadius * 0.8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    paintStarburst(ctx, centreX, centreY, outerRadius * 0.78, outerRadius * 0.25, 8, Theme.color.brass);
    paintStarburst(ctx, centreX, centreY, outerRadius * 0.4, outerRadius * 0.13, 8, Theme.color.text);
    ctx.restore();
}

/** Traces the card's outline, pulled in by `inset` on every side. */
function traceRoundedRect(ctx: CanvasRenderingContext2D, inset: number, radius: number): void {
    const left = inset;
    const top = inset;
    const right = TEXTURE_WIDTH - inset;
    const bottom = TEXTURE_HEIGHT - inset;
    ctx.beginPath();
    ctx.moveTo(left + radius, top);
    ctx.arcTo(right, top, right, bottom, radius);
    ctx.arcTo(right, bottom, left, bottom, radius);
    ctx.arcTo(left, bottom, left, top, radius);
    ctx.arcTo(left, top, right, top, radius);
    ctx.closePath();
}
