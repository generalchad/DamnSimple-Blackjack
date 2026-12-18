import { paintStarburst } from "./Motifs";
import { Theme } from "./Theme";
import { Outline, Point, WELCOME_SIGN, bulbCenters, discCenters, faceOutline, signOutline } from "./WelcomeSignLayout";

const STAR_POINTS = 8;

/**
 * Paints the welcome sign without its lettering, in the sign's own pixels: the starburst on its
 * post, the bulb border with every bulb unlit, the cream face, the chrome WELCOME discs and the
 * small star under the button. The lettering is Babylon GUI text, so it stays sharp at any scale.
 */
export function paintWelcomeSign(ctx: CanvasRenderingContext2D): void {
    paintStarPost(ctx);

    const { body } = WELCOME_SIGN;
    ctx.save();
    ctx.shadowColor = Theme.color.shadow;
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 12;
    traceOutline(ctx, signOutline());
    ctx.fillStyle = Theme.color.mustard;
    ctx.fill();
    ctx.restore();

    // A darker lip on the outer edge, lit from above, so the border reads as a raised rim.
    const rim = ctx.createLinearGradient(0, body.y, 0, body.y + body.height);
    rim.addColorStop(0, Theme.color.brass);
    rim.addColorStop(1, Theme.color.walnut);
    traceOutline(ctx, signOutline());
    ctx.strokeStyle = rim;
    ctx.lineWidth = 4;
    ctx.stroke();

    traceOutline(ctx, faceOutline());
    ctx.fillStyle = Theme.color.signFace;
    ctx.fill();
    ctx.strokeStyle = Theme.color.signRed;
    ctx.lineWidth = 2;
    ctx.stroke();

    for (const bulb of bulbCenters()) {
        paintUnlitBulb(ctx, bulb);
    }
    for (const disc of discCenters()) {
        paintDisc(ctx, disc);
    }

    const { emblem } = WELCOME_SIGN.slots;
    const emblemRadius = emblem.width / 2;
    paintStarburst(
        ctx,
        emblem.center.x,
        emblem.center.y,
        emblemRadius,
        emblemRadius * 0.4,
        STAR_POINTS,
        Theme.color.signRed,
    );
}

/** Paints one set of lit bulbs: the marquee shows one set at a time and steps to the next. */
export function paintLitBulbs(ctx: CanvasRenderingContext2D, phase: number): void {
    const { radius } = WELCOME_SIGN.bulb;
    bulbCenters().forEach((bulb, i) => {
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

function paintStarPost(ctx: CanvasRenderingContext2D): void {
    const { star, body } = WELCOME_SIGN;
    const { x, y } = star.center;

    ctx.fillStyle = Theme.color.signBlue;
    ctx.fillRect(x - star.postWidth / 2, y, star.postWidth, body.y + body.height / 3 - y);

    const half = star.frameSize / 2;
    ctx.fillRect(x - half, y - half, star.frameSize, star.frameSize);
    ctx.strokeStyle = Theme.color.accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(x - half + 5, y - half + 5, star.frameSize - 10, star.frameSize - 10);

    ctx.save();
    ctx.shadowColor = Theme.color.glowNeon;
    ctx.shadowBlur = 16;
    paintStarburst(ctx, x, y, star.outerRadius, star.outerRadius * 0.42, STAR_POINTS, Theme.color.signOrange);
    ctx.restore();

    // A smaller star turned half a point, so the two read as one many-pointed burst.
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / STAR_POINTS);
    paintStarburst(ctx, 0, 0, star.outerRadius * 0.55, star.outerRadius * 0.24, STAR_POINTS, Theme.color.mustard);
    ctx.restore();
}

function paintUnlitBulb(ctx: CanvasRenderingContext2D, bulb: Point): void {
    const { radius } = WELCOME_SIGN.bulb;
    ctx.fillStyle = Theme.color.walnutDark;
    fillCircle(ctx, bulb, radius + 1.5);
    const glass = ctx.createRadialGradient(bulb.x - radius / 3, bulb.y - radius / 3, 0, bulb.x, bulb.y, radius);
    glass.addColorStop(0, Theme.color.lamp);
    glass.addColorStop(1, Theme.color.bulbDim);
    ctx.fillStyle = glass;
    fillCircle(ctx, bulb, radius);
}

function paintDisc(ctx: CanvasRenderingContext2D, center: Point): void {
    const radius = WELCOME_SIGN.welcome.diameter / 2;
    ctx.save();
    ctx.shadowColor = Theme.color.shadow;
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = Theme.color.signChromeRim;
    fillCircle(ctx, center, radius);
    ctx.restore();

    const chrome = ctx.createRadialGradient(
        center.x - radius / 3,
        center.y - radius / 3,
        radius / 8,
        center.x,
        center.y,
        radius,
    );
    chrome.addColorStop(0, "#FFFFFF");
    chrome.addColorStop(1, Theme.color.signChrome);
    ctx.fillStyle = chrome;
    fillCircle(ctx, center, radius - 4);
}

function traceOutline(ctx: CanvasRenderingContext2D, outline: Outline): void {
    ctx.beginPath();
    ctx.moveTo(outline.start.x, outline.start.y);
    for (const edge of outline.edges) {
        ctx.quadraticCurveTo(edge.control.x, edge.control.y, edge.end.x, edge.end.y);
    }
    ctx.closePath();
}

function fillCircle(ctx: CanvasRenderingContext2D, center: Point, radius: number): void {
    ctx.beginPath();
    ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
    ctx.fill();
}
