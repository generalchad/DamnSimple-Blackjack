import type { PictureArea } from "./ModelMesh";

export type Context = CanvasRenderingContext2D;

/** Numbers from 0 to 1 that are the same each time a picture is painted. */
export function seeded(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
        mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
        return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
    };
}

/** Paints only inside an area. */
export function within(ctx: Context, { x, y, width, height }: PictureArea, paint: () => void): void {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, width, height);
    ctx.clip();
    paint();
    ctx.restore();
}

export function fill(ctx: Context, { x, y, width, height }: PictureArea, color: string): void {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width, height);
}

const GRAIN_PIXELS = 2;

/**
 * The grain of a photograph that was shrunk to a few pixels. Its thousands of dots are laid on as one small picture,
 * because painting them one by one holds up the game when somebody new comes into view.
 */
export function grain(ctx: Context, { x, y, width, height }: PictureArea, strength: number, seed: number): void {
    const random = seeded(seed);
    const dots = document.createElement("canvas");
    dots.width = Math.ceil(width / GRAIN_PIXELS);
    dots.height = Math.ceil(height / GRAIN_PIXELS);
    const dotsContext = dots.getContext("2d")!;
    const image = dotsContext.createImageData(dots.width, dots.height);
    for (let dot = 0; dot < image.data.length; dot += 4) {
        const value = random() - 0.5;
        image.data.fill(value > 0 ? 255 : 0, dot, dot + 3);
        image.data[dot + 3] = Math.round(Math.abs(value) * strength * 255);
    }
    dotsContext.putImageData(image, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(dots, x, y, dots.width * GRAIN_PIXELS, dots.height * GRAIN_PIXELS);
    ctx.restore();
}

/** A soft spot of light or shade. */
export function blob(
    ctx: Context,
    x: number,
    y: number,
    wide: number,
    tall: number,
    color: string,
    alpha: number,
): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(wide, tall);
    const soft = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    const at = (share: number): string =>
        `${color}${Math.round(share * alpha * 255)
            .toString(16)
            .padStart(2, "0")}`;
    soft.addColorStop(0, at(1));
    soft.addColorStop(0.45, at(0.62));
    soft.addColorStop(1, at(0));
    ctx.fillStyle = soft;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
}

/** Folds that run down a sleeve or a leg, lighter on one side and darker on the other. */
export function folds(ctx: Context, area: PictureArea, count: number, strength: number, seed: number): void {
    const random = seeded(seed);
    for (let fold = 0; fold < count; fold++) {
        const x = area.x + random() * area.width;
        const y = area.y + random() * area.height;
        const [wide, tall] = [4 + random() * 7, 12 + random() * 34];
        blob(ctx, x, y, wide, tall, "#000000", strength);
        blob(ctx, x + wide, y - 3, wide * 0.7, tall * 0.9, "#ffffff", strength * 0.35);
    }
}
