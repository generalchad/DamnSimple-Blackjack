import { RoomLook, Wallpaper } from "../../casino/floor/CasinoMap";
import { paintBoomerang, paintStarburst } from "../../ui/Motifs";
import { paintLogs } from "./RoomStyles";

/** The size of one repeat of each picture, in pixels. A design must meet itself at the edges. */
export const WALLPAPER_SIZE = 512;

type Paint = (ctx: CanvasRenderingContext2D, color: string) => void;

const WALLPAPER_DESIGNS: Readonly<Record<Wallpaper, Paint>> = {
    starbursts: paintStarbursts,
    diamonds: paintDiamonds,
    stripes: paintStripes,
    plain: () => undefined,
    damask: paintDamask,
    "block-print": paintBlockPrint,
    logs: () => undefined,
    "paper-screens": paintPaperScreens,
};

export function paintWallpaper(ctx: CanvasRenderingContext2D, { wallpaper, wall, motif }: RoomLook): void {
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, WALLPAPER_SIZE, WALLPAPER_SIZE);
    if (wallpaper === "logs") {
        // As thick as the logs of the panelling below.
        paintLogs(ctx, 4, wall, motif);
    }
    WALLPAPER_DESIGNS[wallpaper](ctx, motif);
}

function paintStarbursts(ctx: CanvasRenderingContext2D, color: string): void {
    const cell = WALLPAPER_SIZE / 2;
    for (const [column, row] of [
        [0, 0],
        [1, 1],
    ]) {
        paintStarburst(ctx, (column + 0.5) * cell, (row + 0.5) * cell, 62, 12, 8, color);
        paintBoomerang(ctx, (1.5 - column) * cell, (row + 0.5) * cell, 120, 26, column ? 0.5 : -0.5, color);
    }
}

/** A lattice of tall diamonds, each with a small one in the middle. */
function paintDiamonds(ctx: CanvasRenderingContext2D, color: string): void {
    const [width, height] = [WALLPAPER_SIZE / 4, WALLPAPER_SIZE / 2];
    const diamond = (x: number, y: number, size: number): void => {
        ctx.beginPath();
        ctx.moveTo(x, y - (height / 2) * size);
        ctx.lineTo(x + (width / 2) * size, y);
        ctx.lineTo(x, y + (height / 2) * size);
        ctx.lineTo(x - (width / 2) * size, y);
        ctx.closePath();
    };
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 5;
    // Half a diamond more on every side, so that the lines carry on over the edges.
    for (let column = 0; column <= 8; column++) {
        for (let row = column % 2; row <= 4; row += 2) {
            const [x, y] = [(column * width) / 2, (row * height) / 2];
            diamond(x, y, 1);
            ctx.stroke();
            diamond(x, y, 0.3);
            ctx.fill();
        }
    }
}

/** Broad stripes, with a thin one on each side. */
function paintStripes(ctx: CanvasRenderingContext2D, color: string): void {
    const gap = WALLPAPER_SIZE / 4;
    ctx.fillStyle = color;
    for (let left = 0; left < WALLPAPER_SIZE; left += gap) {
        for (const [start, width] of [
            [24, 6],
            [44, 40],
            [98, 6],
        ]) {
            ctx.fillRect(left + start, 0, width, WALLPAPER_SIZE);
        }
    }
}

/** Tall leaves in an ogee lattice, one light and one dark row, as on old flock paper. */
function paintDamask(ctx: CanvasRenderingContext2D, color: string): void {
    const [width, height] = [WALLPAPER_SIZE / 4, WALLPAPER_SIZE / 2];
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    for (let column = 0; column <= 8; column++) {
        for (let row = column % 2; row <= 4; row += 2) {
            const [x, y] = [(column * width) / 2, (row * height) / 2];
            for (const [size, isFilled] of [
                [0.92, false],
                [0.55, true],
            ] as const) {
                const [reach, half] = [(height / 2) * size, (width / 2) * size];
                ctx.beginPath();
                ctx.moveTo(x, y - reach);
                ctx.bezierCurveTo(x + half * 0.2, y - reach * 0.4, x + half * 1.3, y - reach * 0.3, x, y + reach);
                ctx.bezierCurveTo(x - half * 1.3, y - reach * 0.3, x - half * 0.2, y - reach * 0.4, x, y - reach);
                if (isFilled) {
                    ctx.fill();
                } else {
                    ctx.stroke();
                }
            }
        }
    }
}

/** Rows of small flowers on stems, each pressed from the same block, between dotted lines. */
function paintBlockPrint(ctx: CanvasRenderingContext2D, color: string): void {
    const cell = WALLPAPER_SIZE / 4;
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    for (let column = 0; column <= 4; column++) {
        for (let row = 0; row < 4; row++) {
            const [x, y] = [(column + (row % 2) / 2) * cell, (row + 0.5) * cell];
            ctx.beginPath();
            ctx.moveTo(x, y - 8);
            ctx.quadraticCurveTo(x + 10, y + 18, x, y + 40);
            ctx.stroke();
            for (const side of [-1, 1]) {
                ctx.beginPath();
                ctx.ellipse(x + side * 14, y + 22, 13, 6, side * -0.7, 0, Math.PI * 2);
                ctx.fill();
            }
            paintStarburst(ctx, x, y - 18, 25, 15, 7, color);
        }
    }
    for (let y = 0; y < WALLPAPER_SIZE; y += cell) {
        for (let x = 8; x < WALLPAPER_SIZE; x += 16) {
            ctx.fillRect(x - 2, y, 4, 4);
        }
    }
}

/** Paper panes in a wooden lattice. */
function paintPaperScreens(ctx: CanvasRenderingContext2D, color: string): void {
    const pane = WALLPAPER_SIZE / 4;
    ctx.fillStyle = color;
    for (let line = 0; line < WALLPAPER_SIZE; line += pane) {
        ctx.fillRect(line, 0, 7, WALLPAPER_SIZE);
        ctx.fillRect(0, line, WALLPAPER_SIZE, 7);
    }
    // Each screen has a heavier frame.
    ctx.fillRect(0, 0, 22, WALLPAPER_SIZE);
}
