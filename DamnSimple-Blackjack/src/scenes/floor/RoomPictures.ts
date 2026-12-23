import { RoomLook, Wallpaper } from "../../casino/floor/CasinoMap";
import { paintBoomerang, paintStarburst } from "../../ui/Motifs";
import { Theme } from "../../ui/Theme";

/** The size of one repeat of each picture, in pixels. A design must meet itself at the edges. */
export const WALLPAPER_SIZE = 512;
export const CEILING_SIZE = 512;

type Paint = (ctx: CanvasRenderingContext2D, color: string) => void;

const WALLPAPER_DESIGNS: Readonly<Record<Wallpaper, Paint>> = {
    starbursts: paintStarbursts,
    diamonds: paintDiamonds,
    stripes: paintStripes,
    plain: () => undefined,
};

export function paintWallpaper(ctx: CanvasRenderingContext2D, { wallpaper, wall, motif }: RoomLook): void {
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, WALLPAPER_SIZE, WALLPAPER_SIZE);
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

export function paintCeiling(ctx: CanvasRenderingContext2D, { ceiling, ceilingMotif }: RoomLook): void {
    const size = CEILING_SIZE;
    ctx.fillStyle = ceiling;
    ctx.fillRect(0, 0, size, size);
    paintStarburst(ctx, size / 2, size / 2, size * 0.2, size * 0.035, 8, ceilingMotif);
    ctx.fillStyle = Theme.color.bulbLit;
    for (const [x, y] of [
        [0.25, 0.25],
        [0.75, 0.25],
        [0.25, 0.75],
        [0.75, 0.75],
    ]) {
        ctx.beginPath();
        ctx.arc(x * size, y * size, size * 0.012, 0, Math.PI * 2);
        ctx.fill();
    }
}
