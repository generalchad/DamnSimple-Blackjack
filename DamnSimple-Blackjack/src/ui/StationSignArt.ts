import { paintBoomerang, paintStarburst } from "./Motifs";
import { STATION_SIGN } from "./StationSignLayout";
import { Theme } from "./Theme";

const CREST_POINTS = 8;
const STRIPE_WIDTH = 26;
const LAMP_RADIUS = 6;

/** Paints the plaque and its posts, without any words, in the sign's own pixels. */
export function paintStationSign(ctx: CanvasRenderingContext2D): void {
    const { plaque, post, height, borderInset, crest, name, description } = STATION_SIGN;
    const bottom = plaque.y + plaque.height;

    for (const x of [plaque.x + post.inset, plaque.x + plaque.width - post.inset - post.width]) {
        const steel = ctx.createLinearGradient(x, 0, x + post.width, 0);
        steel.addColorStop(0, Theme.color.walnutDark);
        steel.addColorStop(0.4, Theme.color.brass);
        steel.addColorStop(1, Theme.color.walnutDark);
        ctx.fillStyle = steel;
        ctx.fillRect(x, bottom - 6, post.width, height - bottom + 6);
    }

    ctx.save();
    ctx.shadowColor = Theme.color.shadow;
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 5;
    tracePlaque(ctx, 0);
    ctx.fillStyle = Theme.color.brass;
    ctx.fill();
    ctx.restore();

    // The cast face, lit from above like the rim round it.
    const face = ctx.createLinearGradient(0, plaque.y, 0, bottom);
    face.addColorStop(0, Theme.color.markerFaceLight);
    face.addColorStop(1, Theme.color.markerFace);
    tracePlaque(ctx, 5);
    ctx.fillStyle = face;
    ctx.fill();
    tracePlaque(ctx, borderInset);
    ctx.strokeStyle = Theme.color.brass;
    ctx.lineWidth = 2;
    ctx.stroke();

    paintStarburst(ctx, crest.x, crest.y, crest.radius, crest.radius * 0.36, CREST_POINTS, Theme.color.mustard);
    for (const side of [-1, 1]) {
        paintBoomerang(ctx, crest.x + side * 58, crest.y + 7, 46, 9, side * 0.22, Theme.color.accent);
    }

    const rule = (name.y + name.height + description.y) / 2;
    ctx.fillStyle = Theme.color.brass;
    for (const side of [-1, 1]) {
        ctx.fillRect(side < 0 ? crest.x - 190 : crest.x + 16, rule - 1, 174, 2);
    }
    paintStarburst(ctx, crest.x, rule, 8, 3, 4, Theme.color.brass);
}

/** Paints a construction barrier, with a plain board across its middle for the words. */
export function paintBarrier(ctx: CanvasRenderingContext2D): void {
    const { width, height } = STATION_SIGN.barrier;
    const top = LAMP_RADIUS * 2;
    const board = { x: 2, y: top, width: width - 4, height: height - top - 2 };

    for (const x of [28, width - 28]) {
        ctx.beginPath();
        ctx.arc(x, LAMP_RADIUS + 1, LAMP_RADIUS, 0, 2 * Math.PI);
        ctx.fillStyle = Theme.color.mustard;
        ctx.fill();
        ctx.fillStyle = Theme.color.walnutDark;
        ctx.fillRect(x - 5, top - 2, 10, 3);
    }

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(board.x, board.y, board.width, board.height, 6);
    ctx.clip();
    ctx.fillStyle = Theme.color.signFace;
    ctx.fillRect(board.x, board.y, board.width, board.height);
    ctx.fillStyle = Theme.color.signOrange;
    for (let x = -board.height; x < width; x += STRIPE_WIDTH * 2) {
        ctx.beginPath();
        ctx.moveTo(x, board.y + board.height);
        ctx.lineTo(x + board.height, board.y);
        ctx.lineTo(x + board.height + STRIPE_WIDTH, board.y);
        ctx.lineTo(x + STRIPE_WIDTH, board.y + board.height);
        ctx.closePath();
        ctx.fill();
    }
    ctx.restore();

    ctx.beginPath();
    ctx.roundRect(width * 0.17, board.y + 6, width * 0.66, board.height - 12, 5);
    ctx.fillStyle = Theme.color.walnutDark;
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(board.x, board.y, board.width, board.height, 6);
    ctx.strokeStyle = Theme.color.walnutDark;
    ctx.lineWidth = 2;
    ctx.stroke();
}

/** A plaque with square feet, sloping shoulders and a raised crest, drawn some pixels inside its edge. */
function tracePlaque(ctx: CanvasRenderingContext2D, inset: number): void {
    const { plaque, shoulderDrop } = STATION_SIGN;
    const left = plaque.x + inset;
    const right = plaque.x + plaque.width - inset;
    const top = plaque.y + inset;
    const bottom = plaque.y + plaque.height - inset;
    const shoulder = plaque.y + shoulderDrop + inset * 0.7;
    const middle = plaque.x + plaque.width / 2;
    const crestHalf = 118 - inset * 0.6;
    const corner = Math.max(4, 16 - inset);
    ctx.beginPath();
    ctx.moveTo(left, shoulder + corner);
    ctx.quadraticCurveTo(left, shoulder, left + corner, shoulder);
    ctx.quadraticCurveTo(middle - crestHalf - 30, shoulder, middle - crestHalf, shoulder - 14);
    ctx.quadraticCurveTo(middle - crestHalf * 0.62, top, middle, top);
    ctx.quadraticCurveTo(middle + crestHalf * 0.62, top, middle + crestHalf, shoulder - 14);
    ctx.quadraticCurveTo(middle + crestHalf + 30, shoulder, right - corner, shoulder);
    ctx.quadraticCurveTo(right, shoulder, right, shoulder + corner);
    ctx.lineTo(right, bottom - corner);
    ctx.quadraticCurveTo(right, bottom, right - corner, bottom);
    ctx.lineTo(left + corner, bottom);
    ctx.quadraticCurveTo(left, bottom, left, bottom - corner);
    ctx.closePath();
}
