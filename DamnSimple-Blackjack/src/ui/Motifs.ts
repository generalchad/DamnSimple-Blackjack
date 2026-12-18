/**
 * Canvas-only Googie ornaments shared by textures and GUI images.
 */

/** Paints a filled star with alternating outer and inner radii. */
export function paintStarburst(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    outerRadius: number,
    innerRadius: number,
    points: number,
    color: string,
): void {
    const vertices = Math.max(3, Math.round(points)) * 2;
    ctx.beginPath();
    for (let i = 0; i < vertices; i++) {
        const radius = i % 2 === 0 ? outerRadius : innerRadius;
        const angle = -Math.PI / 2 + (i * Math.PI) / Math.max(3, Math.round(points));
        const x = cx + Math.cos(angle) * radius;
        const y = cy + Math.sin(angle) * radius;
        if (i === 0) {
            ctx.moveTo(x, y);
        } else {
            ctx.lineTo(x, y);
        }
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
}

/** Paints a curved boomerang centred on `cx`, `cy`, opening downward at rotation zero. */
export function paintBoomerang(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    length: number,
    thickness: number,
    rotation: number,
    color: string,
): void {
    const half = length / 2;
    const dip = length * 0.28;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotation);
    ctx.beginPath();
    ctx.moveTo(-half, -dip / 2);
    ctx.quadraticCurveTo(0, dip / 2 + dip, half, -dip / 2);
    ctx.quadraticCurveTo(0, dip / 2 + dip - thickness, -half, -dip / 2);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
}
