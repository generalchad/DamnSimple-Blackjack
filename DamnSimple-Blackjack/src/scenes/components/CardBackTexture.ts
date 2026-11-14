import { DynamicTexture, Scene } from "@babylonjs/core";
import { Constants } from "../../Constants";

const TEXTURE_WIDTH = 512;
const TEXTURE_HEIGHT = Math.round(TEXTURE_WIDTH * Constants.CARD_ASPECT_RATIO);
const CORNER_RADIUS = (Constants.CARD_CORNER_RADIUS / Constants.CARD_WIDTH) * TEXTURE_WIDTH;

const PAPER_COLOR = "#FBFAF6";
const PAPER_EDGE_COLOR = "rgba(0, 0, 0, 0.22)";
const PANEL_TOP_COLOR = "#B8232D";
const PANEL_BOTTOM_COLOR = "#8F1721";
const PATTERN_COLOR = "rgba(255, 255, 255, 0.2)";
const FRAME_COLOR = "rgba(255, 255, 255, 0.7)";

/**
 * - "card": transparent outside the rounded corners, for a flat rectangle that must look like a card.
 * - "sheet": paper to every edge, for geometry that already has the card's outline. An opaque
 *   material would otherwise sample the transparent corners as black.
 */
export type CardBackOutline = "card" | "sheet";

/**
 * Paints the back shared by every card: a white border around a red, latticed panel.
 * The design reads the same upside down, so it does not matter which way a card is turned.
 */
export function createCardBackTexture(scene: Scene, name: string, outline: CardBackOutline): DynamicTexture {
    const texture = new DynamicTexture(name, { width: TEXTURE_WIDTH, height: TEXTURE_HEIGHT }, scene, true);
    texture.hasAlpha = outline === "card";
    // Babylon types its own narrow canvas interface; the browser hands back the full 2D context.
    const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;

    ctx.clearRect(0, 0, TEXTURE_WIDTH, TEXTURE_HEIGHT);
    if (outline === "sheet") {
        ctx.fillStyle = PAPER_COLOR;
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
    ctx.fillStyle = PAPER_COLOR;
    ctx.fill();
    // A hairline keeps one white-bordered card distinct from the one beneath it.
    traceRoundedRect(ctx, 1.5, CORNER_RADIUS - 1.5);
    ctx.strokeStyle = PAPER_EDGE_COLOR;
    ctx.lineWidth = 3;
    ctx.stroke();
}

function paintPanel(ctx: CanvasRenderingContext2D): void {
    const inset = TEXTURE_WIDTH * 0.07;
    const gradient = ctx.createLinearGradient(0, inset, 0, TEXTURE_HEIGHT - inset);
    gradient.addColorStop(0, PANEL_TOP_COLOR);
    gradient.addColorStop(0.5, PANEL_BOTTOM_COLOR);
    gradient.addColorStop(1, PANEL_TOP_COLOR);

    traceRoundedRect(ctx, inset, CORNER_RADIUS * 0.5);
    ctx.fillStyle = gradient;
    ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.strokeStyle = PATTERN_COLOR;
    ctx.lineWidth = 2;
    const spacing = TEXTURE_WIDTH / 18;
    for (let offset = -TEXTURE_HEIGHT; offset < TEXTURE_WIDTH + TEXTURE_HEIGHT; offset += spacing) {
        ctx.beginPath();
        ctx.moveTo(offset, 0);
        ctx.lineTo(offset + TEXTURE_HEIGHT, TEXTURE_HEIGHT);
        ctx.moveTo(offset, 0);
        ctx.lineTo(offset - TEXTURE_HEIGHT, TEXTURE_HEIGHT);
        ctx.stroke();
    }
    ctx.restore();

    traceRoundedRect(ctx, inset + TEXTURE_WIDTH * 0.035, CORNER_RADIUS * 0.25);
    ctx.strokeStyle = FRAME_COLOR;
    ctx.lineWidth = 3;
    ctx.stroke();
}

function paintMedallion(ctx: CanvasRenderingContext2D): void {
    const centreX = TEXTURE_WIDTH / 2;
    const centreY = TEXTURE_HEIGHT / 2;
    const traceDiamond = (halfWidth: number): void => {
        const halfHeight = halfWidth * Constants.CARD_ASPECT_RATIO;
        ctx.beginPath();
        ctx.moveTo(centreX, centreY - halfHeight);
        ctx.lineTo(centreX + halfWidth, centreY);
        ctx.lineTo(centreX, centreY + halfHeight);
        ctx.lineTo(centreX - halfWidth, centreY);
        ctx.closePath();
    };

    traceDiamond(TEXTURE_WIDTH * 0.15);
    ctx.fillStyle = PANEL_BOTTOM_COLOR;
    ctx.fill();
    ctx.strokeStyle = FRAME_COLOR;
    ctx.lineWidth = 4;
    ctx.stroke();

    traceDiamond(TEXTURE_WIDTH * 0.07);
    ctx.fillStyle = FRAME_COLOR;
    ctx.fill();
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
