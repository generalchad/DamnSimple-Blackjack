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

/** The grain of a photograph that was shrunk to a few pixels. */
export function grain(ctx: Context, area: PictureArea, strength: number, seed: number): void {
    const random = seeded(seed);
    const step = 2;
    for (let y = area.y; y < area.y + area.height; y += step) {
        for (let x = area.x; x < area.x + area.width; x += step) {
            const value = random() - 0.5;
            ctx.fillStyle = value > 0 ? `rgba(255,255,255,${value * strength})` : `rgba(0,0,0,${-value * strength})`;
            ctx.fillRect(x, y, step, step);
        }
    }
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
