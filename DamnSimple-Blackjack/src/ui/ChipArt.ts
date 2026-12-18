import { ChipDenomination, chipText } from "./BetChips";
import { paintStarburst } from "./Motifs";
import { Theme } from "./Theme";

const EDGE_INSERTS = 6;

/**
 * Paints a chip's face, seen from above, into a circle on a 2D canvas. The betting panel's
 * chips and the stakes on the table share it, so a chip looks the same in both places.
 */
export function paintChipFace(
    ctx: CanvasRenderingContext2D,
    center: number,
    radius: number,
    denomination: ChipDenomination,
): void {
    const circle = (r: number, fill: string): void => {
        ctx.beginPath();
        ctx.arc(center, center, r, 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.fill();
    };

    // Body, with a dark rim so a chip reads against a chip of the same color.
    circle(radius, "rgba(0, 0, 0, 0.45)");
    circle(radius - 3, denomination.face);

    // Edge inserts: evenly spaced blocks of trim around the rim.
    const insertRadius = radius * 0.86;
    const insertSpan = Math.PI / (EDGE_INSERTS * 1.6);
    ctx.strokeStyle = denomination.trim;
    ctx.lineWidth = radius * 0.2;
    for (let i = 0; i < EDGE_INSERTS; i++) {
        const middle = (i / EDGE_INSERTS) * Math.PI * 2 - Math.PI / 2;
        ctx.beginPath();
        ctx.arc(center, center, insertRadius, middle - insertSpan, middle + insertSpan);
        ctx.stroke();
    }

    // Inlay: a trimmed ring around a slightly lighter center that holds the value.
    circle(radius * 0.66, denomination.trim);
    circle(radius * 0.6, denomination.face);
    circle(radius * 0.6, "rgba(255, 255, 255, 0.1)");

    // Brass inlay ring and Googie sparkles frame the value.
    ctx.strokeStyle = Theme.color.brass;
    ctx.lineWidth = radius * 0.03;
    ctx.beginPath();
    ctx.arc(center, center, radius * 0.63, 0, Math.PI * 2);
    ctx.stroke();
    const starRadius = radius * 0.09;
    const starOffset = radius * 0.46;
    paintStarburst(ctx, center, center - starOffset, starRadius, starRadius * 0.4, 4, Theme.color.brass);
    paintStarburst(ctx, center, center + starOffset, starRadius, starRadius * 0.4, 4, Theme.color.brass);

    const text = chipText(denomination);
    ctx.fillStyle = denomination.label;
    ctx.font = `700 ${Math.round(radius * (text.length > 2 ? 0.46 : 0.58))}px ${Theme.fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, center, center + radius * 0.03);
}
