import type { PictureArea } from "./ModelMesh";
import { Context, fill, grain, seeded, within } from "./Painting";

export interface FoilColors {
    readonly ground: string;
    readonly dark: string;
    readonly middle: string;
    readonly light: string;
}

export const GOLD: FoilColors = { ground: "#0C0A0B", dark: "#7A5518", middle: "#C8973A", light: "#F4DC97" };

/** One drop-shaped paisley figure with a curl at its tip, 1 long. */
function traceDrop(ctx: Context): void {
    ctx.beginPath();
    ctx.moveTo(0, 0.5);
    ctx.bezierCurveTo(-0.46, 0.5, -0.46, -0.02, -0.12, -0.2);
    ctx.bezierCurveTo(0.08, -0.31, 0.14, -0.42, 0.02, -0.55);
    ctx.bezierCurveTo(0.36, -0.48, 0.34, -0.2, 0.3, -0.02);
    ctx.bezierCurveTo(0.42, 0.3, 0.24, 0.5, 0, 0.5);
    ctx.closePath();
}

function paintDrop(
    ctx: Context,
    x: number,
    y: number,
    size: number,
    turn: number,
    flip: number,
    colors: FoilColors,
): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.scale(size * flip, size);
    const sheen = ctx.createLinearGradient(-0.4, -0.5, 0.4, 0.5);
    sheen.addColorStop(0, colors.light);
    sheen.addColorStop(0.45, colors.middle);
    sheen.addColorStop(1, colors.dark);
    ctx.lineJoin = "round";
    traceDrop(ctx);
    ctx.fillStyle = sheen;
    ctx.fill();
    ctx.scale(0.72, 0.72);
    traceDrop(ctx);
    ctx.fillStyle = colors.ground;
    ctx.fill();
    ctx.scale(0.62, 0.62);
    ctx.translate(0, 0.14);
    traceDrop(ctx);
    ctx.fillStyle = sheen;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0.02, 0.18, 0.16, 0, 7);
    ctx.fillStyle = colors.ground;
    ctx.fill();
    ctx.restore();
}

/** A tendril that winds up at its end. */
function paintCurl(ctx: Context, x: number, y: number, size: number, turn: number, flip: number, color: string): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.scale(size * flip, size);
    ctx.lineWidth = 0.085;
    ctx.lineCap = "round";
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(-0.7, 0.5);
    ctx.bezierCurveTo(-0.4, -0.2, 0.2, -0.6, 0.45, -0.15);
    ctx.bezierCurveTo(0.6, 0.2, 0.1, 0.38, 0.06, 0.06);
    ctx.stroke();
    for (const [leafX, leafY, way] of [
        [-0.45, 0.02, -0.6],
        [-0.1, -0.33, 0.1],
        [0.3, -0.42, 0.7],
    ]) {
        ctx.beginPath();
        ctx.ellipse(leafX, leafY, 0.2, 0.075, way, 0, 7);
        ctx.fillStyle = color;
        ctx.fill();
    }
    ctx.restore();
}

/** Black velvet with a pattern of drops and tendrils in gold foil. */
export function paintPaisley(ctx: Context, area: PictureArea, cell: number, seed: number, colors = GOLD): void {
    within(ctx, area, () => {
        const random = seeded(seed);
        fill(ctx, area, colors.ground);
        const [columns, rows] = [Math.ceil(area.width / cell) + 1, Math.ceil(area.height / cell) + 1];
        const pick = (): string => [colors.dark, colors.middle, colors.middle, colors.light][Math.floor(random() * 4)];
        for (let row = -1; row < rows; row++) {
            for (let column = -1; column < columns; column++) {
                const x = area.x + (column + (row % 2 === 0 ? 0.25 : 0.75)) * cell + (random() - 0.5) * cell * 0.3;
                const y = area.y + (row + 0.5) * cell + (random() - 0.5) * cell * 0.3;
                for (let curl = 0; curl < 3; curl++) {
                    const way = random() * 7;
                    paintCurl(
                        ctx,
                        x + Math.cos(way) * cell * 0.5,
                        y + Math.sin(way) * cell * 0.5,
                        cell * (0.24 + random() * 0.14),
                        random() * 7,
                        random() < 0.5 ? 1 : -1,
                        pick(),
                    );
                }
                if ((row + column) % 3 !== 0) {
                    const size = cell * (0.62 + random() * 0.3);
                    paintDrop(ctx, x, y, size, random() * 7, random() < 0.5 ? 1 : -1, colors);
                }
            }
        }
        for (let speck = 0; speck < (area.width * area.height) / 160; speck++) {
            ctx.fillStyle = pick();
            ctx.fillRect(area.x + random() * area.width, area.y + random() * area.height, 1.4, 1.4);
        }
        grain(ctx, area, 0.16, seed);
    });
}

/** Plain wool, with a hint of its weave. */
export function paintWool(ctx: Context, area: PictureArea, color: string, seed: number): void {
    within(ctx, area, () => {
        fill(ctx, area, color);
        ctx.fillStyle = "rgba(0,0,0,0.07)";
        for (let y = area.y; y < area.y + area.height; y += 3) {
            ctx.fillRect(area.x, y, area.width, 1);
        }
        grain(ctx, area, 0.13, seed);
    });
}
