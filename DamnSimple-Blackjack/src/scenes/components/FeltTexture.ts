import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Scene } from "@babylonjs/core/scene";
import {
    DEALER_RULE_ARC_RADIUS,
    FELT_DEPTH,
    FELT_WIDTH,
    INSURANCE_BAND_INNER_RADIUS,
    INSURANCE_BAND_OUTER_RADIUS,
    INSURANCE_TEXT_RADIUS,
    LEGEND_ARC_MIN_Z,
    PAYOUT_ARC_RADIUS,
    RAIL_INNER_RADIUS,
    SPOT_ARC_RADIUS,
    SPOT_COUNT,
    SPOT_RADIUS,
    TABLE_ARC_CENTRE_Z,
} from "../../Constants";
import { Theme } from "../../ui/Theme";
import { paintStarburst } from "../../ui/Motifs";
import { FeltLegend } from "./FeltLegend";
import { CENTRE_SEAT_SLOT, seatSlotAngleRadians } from "./SeatArcLayout";
import { createSeededRandom } from "./SeededRandom";

export const FELT_TEXTURE_WIDTH = 2048;
export const FELT_TEXTURE_HEIGHT = Math.round(FELT_TEXTURE_WIDTH * (FELT_DEPTH / FELT_WIDTH));
const PIXELS_PER_UNIT = FELT_TEXTURE_WIDTH / FELT_WIDTH;

const SERIF_FONT = 'Georgia, "Times New Roman", serif';
const PAYOUT_FONT_SIZE = 32;
const DEALER_RULE_FONT_SIZE = 16;
const INSURANCE_FONT_SIZE = 17;
const PAYOUT_LETTER_SPACING = 3;
const DEALER_RULE_LETTER_SPACING = 0.5;
const INSURANCE_LETTER_SPACING = 1.5;
const LEGEND_TEXT_CLEARANCE = 0.12;
const CREST_TEXT = "Damn Simple";
const CREST_FONT_SIZE = 44;
const CREST_LETTER_SPACING = 1;
/** Just clear of the bottom of the dealer's cards. */
const CREST_Z = -1.3;
const INSURANCE_ARC_HALF_ANGLE = (52 * Math.PI) / 180;
const NOISE_DOT_COUNT = 9000;
/** How far onto the felt the armrest's shadow reaches. */
const RAIL_SHADOW_REACH = 0.45;

/** Paints the felt and returns its texture. The legend is supplied so the painter stays rule-agnostic. */
export function createFeltTexture(
    scene: Scene,
    name: string,
    legend: FeltLegend,
    spotCount: number = SPOT_COUNT,
): DynamicTexture {
    const texture = new DynamicTexture(name, { width: FELT_TEXTURE_WIDTH, height: FELT_TEXTURE_HEIGHT }, scene, true);
    // Babylon types its own narrow canvas interface; the browser hands back the full 2D context.
    const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;

    paintFelt(ctx);
    paintNoise(ctx);
    paintSpots(ctx, spotCount);
    paintInsuranceBand(ctx, legend.insurance);
    paintLegendArcs(ctx, legend);
    paintCrest(ctx);
    paintRailShadow(ctx);

    texture.update(false);
    return texture;
}

/**
 * Texture coordinates for a table position, for the mesh that carries the felt.
 * The top-down camera maps +X to screen-left, so U runs from +X to -X to keep the lettering readable.
 */
export function feltUvAt(x: number, z: number): [number, number] {
    return [1 - (x + FELT_WIDTH / 2) / FELT_WIDTH, (z + FELT_DEPTH / 2) / FELT_DEPTH];
}

export interface FeltSpotCentre {
    /** Canvas pixels from the left edge. */
    x: number;
    /** Canvas pixels from the top edge. */
    y: number;
}

/** Where each player spot is painted, by visual slot. World +X is canvas-left because `feltUvAt` mirrors U. */
export function feltSpotCentres(spotCount: number = SPOT_COUNT): FeltSpotCentre[] {
    const centres: FeltSpotCentre[] = [];
    for (let slot = 0; slot < spotCount; slot++) {
        const angle = seatSlotAngleRadians(slot);
        const worldX = SPOT_ARC_RADIUS * Math.sin(angle);
        const worldZ = TABLE_ARC_CENTRE_Z + SPOT_ARC_RADIUS * Math.cos(angle);
        const [u, v] = feltUvAt(worldX, worldZ);
        centres.push({ x: u * FELT_TEXTURE_WIDTH, y: v * FELT_TEXTURE_HEIGHT });
    }
    return centres;
}

function arcCentreY(): number {
    return worldToCanvasY(TABLE_ARC_CENTRE_Z);
}

function worldToCanvasX(x: number): number {
    return ((x + FELT_WIDTH / 2) / FELT_WIDTH) * FELT_TEXTURE_WIDTH;
}

function worldToCanvasY(z: number): number {
    return ((z + FELT_DEPTH / 2) / FELT_DEPTH) * FELT_TEXTURE_HEIGHT;
}

function paintFelt(ctx: CanvasRenderingContext2D): void {
    const cx = FELT_TEXTURE_WIDTH / 2;
    const cy = FELT_TEXTURE_HEIGHT / 2;
    const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, FELT_TEXTURE_WIDTH * 0.62);
    gradient.addColorStop(0, Theme.color.feltLight);
    gradient.addColorStop(0.58, Theme.color.felt);
    gradient.addColorStop(1, Theme.color.felt);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, FELT_TEXTURE_WIDTH, FELT_TEXTURE_HEIGHT);
}

function paintNoise(ctx: CanvasRenderingContext2D): void {
    const random = createSeededRandom(1955);
    ctx.save();
    for (let i = 0; i < NOISE_DOT_COUNT; i++) {
        ctx.globalAlpha = 0.025 + random() * 0.045;
        ctx.fillStyle = i % 2 === 0 ? Theme.color.feltLight : Theme.color.rail;
        const x = random() * FELT_TEXTURE_WIDTH;
        const y = random() * FELT_TEXTURE_HEIGHT;
        const size = random() < 0.85 ? 1 : 2;
        ctx.fillRect(x, y, size, size);
    }
    ctx.restore();
}

function paintSpots(ctx: CanvasRenderingContext2D, spotCount: number = SPOT_COUNT): void {
    const spotRadius = SPOT_RADIUS * PIXELS_PER_UNIT;
    const centres = feltSpotCentres(spotCount);

    ctx.save();
    ctx.strokeStyle = Theme.color.feltPrint;
    for (let i = 0; i < centres.length; i++) {
        const centre = centres[i];
        const isCentre = i === CENTRE_SEAT_SLOT;
        ctx.globalAlpha = isCentre ? 1 : 0.88;
        ctx.lineWidth = isCentre ? 5 : 4;
        ctx.beginPath();
        ctx.arc(centre.x, centre.y, spotRadius, 0, Math.PI * 2);
        ctx.stroke();
    }
    ctx.restore();
}

function paintInsuranceBand(ctx: CanvasRenderingContext2D, text: string): void {
    const cx = worldToCanvasX(0);
    const cy = arcCentreY();
    const innerRadius = INSURANCE_BAND_INNER_RADIUS * PIXELS_PER_UNIT;
    const outerRadius = INSURANCE_BAND_OUTER_RADIUS * PIXELS_PER_UNIT;

    ctx.save();
    ctx.strokeStyle = Theme.color.feltPrint;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, outerRadius, Math.PI / 2 - INSURANCE_ARC_HALF_ANGLE, Math.PI / 2 + INSURANCE_ARC_HALF_ANGLE);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, innerRadius, Math.PI / 2 - INSURANCE_ARC_HALF_ANGLE, Math.PI / 2 + INSURANCE_ARC_HALF_ANGLE);
    ctx.stroke();
    ctx.restore();

    drawTextAlongArc(
        ctx,
        text,
        INSURANCE_TEXT_RADIUS * PIXELS_PER_UNIT,
        INSURANCE_FONT_SIZE,
        INSURANCE_LETTER_SPACING,
        INSURANCE_ARC_HALF_ANGLE * 0.92,
        Theme.color.feltPrint,
    );
}

function paintLegendArcs(ctx: CanvasRenderingContext2D, legend: FeltLegend): void {
    const payoutRadius = PAYOUT_ARC_RADIUS * PIXELS_PER_UNIT;
    const dealerRuleRadius = DEALER_RULE_ARC_RADIUS * PIXELS_PER_UNIT;
    const payoutHalfAngle = legendHalfAngle(PAYOUT_ARC_RADIUS) * 0.94;
    const dealerRuleHalfAngle = legendHalfAngle(DEALER_RULE_ARC_RADIUS) * 0.94;

    drawTextAlongArc(
        ctx,
        legend.payout,
        payoutRadius,
        PAYOUT_FONT_SIZE,
        PAYOUT_LETTER_SPACING,
        payoutHalfAngle,
        Theme.color.feltPrint,
    );
    drawTextAlongArc(
        ctx,
        legend.dealerRule,
        dealerRuleRadius,
        DEALER_RULE_FONT_SIZE,
        DEALER_RULE_LETTER_SPACING,
        dealerRuleHalfAngle,
        Theme.color.feltPrint,
    );

    const cx = worldToCanvasX(0);
    const cy = arcCentreY();
    const starburstAngle = legendHalfAngle(PAYOUT_ARC_RADIUS) * 0.9;
    const starburstX = cx + payoutRadius * Math.sin(starburstAngle);
    const starburstY = cy + payoutRadius * Math.cos(starburstAngle);
    const starburstOuter = 0.16 * PIXELS_PER_UNIT;
    const starburstInner = 0.05 * PIXELS_PER_UNIT;
    paintStarburst(ctx, cx - (starburstX - cx), starburstY, starburstOuter, starburstInner, 8, Theme.color.feltPrint);
    paintStarburst(ctx, starburstX, starburstY, starburstOuter, starburstInner, 8, Theme.color.feltPrint);
}

function legendHalfAngle(radius: number): number {
    const cos = (LEGEND_ARC_MIN_Z + LEGEND_TEXT_CLEARANCE - TABLE_ARC_CENTRE_Z) / radius;
    return Math.acos(Math.min(1, Math.max(-1, cos)));
}

function drawTextAlongArc(
    ctx: CanvasRenderingContext2D,
    text: string,
    radius: number,
    fontSize: number,
    letterSpacing: number,
    maxHalfAngle: number,
    color: string,
): void {
    const cx = worldToCanvasX(0);
    const cy = arcCentreY();
    const glyphs = Array.from(text);
    const maxWidth = 2 * maxHalfAngle * radius;

    ctx.save();
    ctx.font = `bold ${fontSize}px ${SERIF_FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const initialWidths = glyphs.map((glyph) => ctx.measureText(glyph).width);
    const initialTotal =
        initialWidths.reduce((sum, width) => sum + width, 0) + letterSpacing * Math.max(0, glyphs.length - 1);
    const scale = initialTotal > maxWidth ? maxWidth / initialTotal : 1;

    if (scale < 1) {
        ctx.font = `bold ${fontSize * scale}px ${SERIF_FONT}`;
    }
    const widths = scale < 1 ? glyphs.map((glyph) => ctx.measureText(glyph).width) : initialWidths;
    const spacing = letterSpacing * scale;
    const total = widths.reduce((sum, width) => sum + width, 0) + spacing * Math.max(0, glyphs.length - 1);

    let cursor = -total / 2;
    glyphs.forEach((glyph, index) => {
        const width = widths[index];
        const angle = (cursor + width / 2) / radius;
        cursor += width + spacing;
        ctx.save();
        ctx.translate(cx + radius * Math.sin(angle), cy + radius * Math.cos(angle));
        ctx.rotate(-angle);
        ctx.fillText(glyph, 0, 0);
        ctx.restore();
    });
    ctx.restore();
}

/** The house's name, printed between the dealer's cards and the legend the way a casino signs its felt. */
function paintCrest(ctx: CanvasRenderingContext2D): void {
    const cx = FELT_TEXTURE_WIDTH / 2;
    const cy = worldToCanvasY(CREST_Z);
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = Theme.color.feltPrint;
    ctx.font = `${CREST_FONT_SIZE}px ${Theme.signFontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.letterSpacing = `${CREST_LETTER_SPACING}px`;
    ctx.fillText(CREST_TEXT, cx, cy);
    const halfWidth = ctx.measureText(CREST_TEXT).width / 2;

    const starOffset = halfWidth + 0.2 * PIXELS_PER_UNIT;
    const starOuter = 0.1 * PIXELS_PER_UNIT;
    const starInner = 0.03 * PIXELS_PER_UNIT;
    paintStarburst(ctx, cx - starOffset, cy, starOuter, starInner, 8, Theme.color.feltPrint);
    paintStarburst(ctx, cx + starOffset, cy, starOuter, starInner, 8, Theme.color.feltPrint);

    ctx.restore();
}

function paintRailShadow(ctx: CanvasRenderingContext2D): void {
    const cx = worldToCanvasX(0);
    const cy = arcCentreY();
    const outer = RAIL_INNER_RADIUS * PIXELS_PER_UNIT;
    const inner = (RAIL_INNER_RADIUS - RAIL_SHADOW_REACH) * PIXELS_PER_UNIT;
    const gradient = ctx.createRadialGradient(cx, cy, inner, cx, cy, outer);
    gradient.addColorStop(0, "transparent");
    gradient.addColorStop(1, Theme.color.shadow);
    ctx.save();
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, FELT_TEXTURE_WIDTH, FELT_TEXTURE_HEIGHT);
    ctx.restore();
}
