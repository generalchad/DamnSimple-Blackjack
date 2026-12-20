import { MARQUEE_FRAME, frameBulbCenters } from "./MarqueeFrameLayout";
import { Theme } from "./Theme";
import { Point, WELCOME_SIGN } from "./WelcomeSignLayout";

/** Paints a bulb that is off, in its socket. */
export function paintUnlitBulb(ctx: CanvasRenderingContext2D, bulb: Point, radius: number): void {
    ctx.fillStyle = Theme.color.walnutDark;
    fillCircle(ctx, bulb, radius + 1.5);
    const glass = ctx.createRadialGradient(bulb.x - radius / 3, bulb.y - radius / 3, 0, bulb.x, bulb.y, radius);
    glass.addColorStop(0, Theme.color.lamp);
    glass.addColorStop(1, Theme.color.bulbDim);
    ctx.fillStyle = glass;
    fillCircle(ctx, bulb, radius);
}

/** Paints one set of lit bulbs: the marquee shows one set at a time and steps to the next. */
export function paintLitBulbs(
    ctx: CanvasRenderingContext2D,
    bulbs: readonly Point[],
    radius: number,
    phase: number,
): void {
    bulbs.forEach((bulb, i) => {
        if (i % WELCOME_SIGN.marquee.phases !== phase) {
            return;
        }
        const glow = ctx.createRadialGradient(bulb.x, bulb.y, 0, bulb.x, bulb.y, radius * 3);
        glow.addColorStop(0, Theme.color.bulbGlow);
        glow.addColorStop(1, "rgba(255, 206, 110, 0)");
        ctx.fillStyle = glow;
        fillCircle(ctx, bulb, radius * 3);
        ctx.fillStyle = Theme.color.bulbLit;
        fillCircle(ctx, bulb, radius);
    });
}

/** Paints a dialog's bulb border with every bulb off, and leaves the middle untouched. */
export function paintMarqueeBand(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    const { bandWidth, cornerRadius, bulb } = MARQUEE_FRAME;
    const faceRadius = cornerRadius - bandWidth;

    ctx.beginPath();
    traceRoundedRect(ctx, 0, width, height, cornerRadius);
    traceRoundedRect(ctx, bandWidth, width, height, faceRadius);
    ctx.fillStyle = Theme.color.mustard;
    ctx.fill("evenodd");

    // Lit from above, like the welcome sign's rim, so the border reads as raised.
    const rim = ctx.createLinearGradient(0, 0, 0, height);
    rim.addColorStop(0, Theme.color.brass);
    rim.addColorStop(1, Theme.color.walnut);
    ctx.beginPath();
    traceRoundedRect(ctx, 1.5, width, height, cornerRadius - 1.5);
    ctx.strokeStyle = rim;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.beginPath();
    traceRoundedRect(ctx, bandWidth, width, height, faceRadius);
    ctx.strokeStyle = Theme.color.signRed;
    ctx.lineWidth = 2;
    ctx.stroke();

    for (const center of frameBulbCenters(width, height)) {
        paintUnlitBulb(ctx, center, bulb.radius);
    }
}

export function fillCircle(ctx: CanvasRenderingContext2D, center: Point, radius: number): void {
    ctx.beginPath();
    ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
    ctx.fill();
}

/** Adds a `width` by `height` rounded rectangle, shrunk by `inset` on every side, to the current path. */
function traceRoundedRect(
    ctx: CanvasRenderingContext2D,
    inset: number,
    width: number,
    height: number,
    radius: number,
): void {
    const right = width - inset;
    const bottom = height - inset;
    ctx.moveTo(inset + radius, inset);
    ctx.arcTo(right, inset, right, bottom, radius);
    ctx.arcTo(right, bottom, inset, bottom, radius);
    ctx.arcTo(inset, bottom, inset, inset, radius);
    ctx.arcTo(inset, inset, right, inset, radius);
    ctx.closePath();
}
