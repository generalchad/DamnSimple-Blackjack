import type { FaceLook } from "./Face";
import type { Ring } from "./Lofts";
import type { PictureArea } from "./ModelMesh";
import { blob, Context, fill, folds, grain, seeded, within } from "./Painting";
import { BodyShape, jacketRings, SuitAreas } from "./SuitModel";
import { JacketFront, paintJacketFront } from "./SuitPainting";

const area = (x: number, y: number, width: number, height: number): PictureArea => ({ x, y, width, height });
export const FACE = area(0, 0, 180, 268);
export const SKIN = area(180, 0, 76, 128);
export const HAIR = area(0, 512, 300, 128);
const SWATCH = { first: area(256, 216, 16, 16), count: 8 };
/** One of a few small patches of plain colour, for what is too small for a picture. */
export const swatch = (index: number): PictureArea => ({ ...SWATCH.first, x: SWATCH.first.x + index * 16 });
export const SUIT: SuitAreas = {
    jacket: area(0, 272, 512, 240),
    sleeve: area(256, 0, 128, 136),
    trousers: area(384, 0, 128, 268),
    shoes: area(256, 136, 64, 72),
    collar: area(320, 136, 64, 24),
    cuff: area(320, 168, 32, 32),
    skin: SKIN,
};

export function paintSkin(ctx: Context, { skin, shade }: FaceLook, stubble: number): void {
    within(ctx, SKIN, () => {
        fill(ctx, SKIN, skin);
        blob(ctx, SKIN.x + 40, SKIN.y + 128, 70, 40, shade, 0.8);
        // As dark as the face is at its edge.
        blob(ctx, SKIN.x + 80, SKIN.y + 64, 22, 90, shade, 0.4);
        blob(ctx, SKIN.x + 74, SKIN.y + 90, 16, 30, "#3a2c26", stubble * 0.6);
        // The hollow of the ear.
        blob(ctx, SKIN.x + 71, SKIN.y + 112, 6, 11, shade, 0.9);
        grain(ctx, SKIN, 0.09, 3);
    });
}

export function paintHair(ctx: Context, colors: readonly string[], base: string, isCurly: boolean): void {
    within(ctx, HAIR, () => {
        fill(ctx, HAIR, base);
        const random = seeded(23);
        for (let lock = 0; lock < (isCurly ? 1500 : 620); lock++) {
            const x = HAIR.x + random() * HAIR.width;
            const y = HAIR.y + random() * HAIR.height;
            ctx.strokeStyle = colors[Math.floor(random() * colors.length)];
            ctx.globalAlpha = 0.35 + random() * 0.45;
            ctx.lineWidth = 1 + random();
            ctx.beginPath();
            if (isCurly) {
                ctx.arc(x, y, 1.5 + random() * 2.5, random() * 7, random() * 7 + 3);
            } else {
                ctx.moveTo(x, y);
                ctx.quadraticCurveTo(
                    x + (random() - 0.5) * 9,
                    y + 14,
                    x + (random() - 0.5) * 14,
                    y + 20 + random() * 26,
                );
            }
            ctx.stroke();
        }
        ctx.globalAlpha = 1;
        blob(ctx, HAIR.x + HAIR.width / 2, HAIR.y + HAIR.height, HAIR.width * 0.7, 30, "#000000", 0.45);
        // A gloss where the light meets the top of the head.
        blob(ctx, HAIR.x + HAIR.width / 2, HAIR.y + 44, HAIR.width * 0.3, 20, "#ffffff", 0.13);
    });
}

type PaintCloth = (ctx: Context, area: PictureArea, seed: number) => void;

/** Paints the lower end of a sleeve or a leg in another colour, such as skin below short sleeves. */
export function paintBelow(ctx: Context, area: PictureArea, share: number, color: string): void {
    const top = area.y + area.height * share;
    ctx.fillStyle = color;
    ctx.fillRect(area.x, top, area.width, area.height * (1 - share));
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.fillRect(area.x, top, area.width, 3);
}

export interface SuitLook {
    readonly paintCloth: PaintCloth;
    /** Paint these in another way than the jacket. */
    readonly paintSleeves?: PaintCloth;
    readonly paintTrousers?: PaintCloth;
    /** A jacket that is open at the neck, or anything else that is painted on the cloth. */
    readonly front: JacketFront | ((ctx: Context, area: PictureArea, rings: readonly Ring[]) => void);
    readonly collar: string;
    readonly cuff: string;
    readonly shoes: string;
    readonly swatches: readonly string[];
}

/** Paints everything that somebody wears. */
export function paintSuit(ctx: Context, body: BodyShape, look: SuitLook): void {
    const { jacket, sleeve, trousers, shoes, collar, cuff } = SUIT;
    look.paintCloth(ctx, jacket, 1);
    if (typeof look.front === "function") {
        look.front(ctx, jacket, jacketRings(body));
    } else {
        paintJacketFront(ctx, jacket, jacketRings(body), look.front);
    }
    (look.paintSleeves ?? look.paintCloth)(ctx, sleeve, 2);
    (look.paintTrousers ?? look.paintCloth)(ctx, trousers, 3);
    for (const [part, count] of [
        [sleeve, 9],
        [trousers, 12],
    ] as const) {
        within(ctx, part, () => folds(ctx, part, count, 0.3, count));
        // Darker where a limb turns away and where its two sides meet.
        for (const edge of [part.x, part.x + part.width]) {
            within(ctx, part, () => blob(ctx, edge, part.y + part.height / 2, 22, part.height * 0.7, "#000000", 0.45));
        }
    }
    within(ctx, shoes, () => {
        fill(ctx, shoes, look.shoes);
        blob(ctx, shoes.x + 32, shoes.y + 12, 16, 12, "#ffffff", 0.4);
        blob(ctx, shoes.x + 32, shoes.y + 40, 9, 20, "#ffffff", 0.16);
        ctx.fillStyle = "rgba(0,0,0,0.6)";
        ctx.fillRect(shoes.x, shoes.y, 5, shoes.height);
        ctx.fillRect(shoes.x + shoes.width - 5, shoes.y, 5, shoes.height);
    });
    fill(ctx, collar, look.collar);
    grain(ctx, collar, 0.1, 4);
    fill(ctx, cuff, look.cuff);
    look.swatches.forEach((color, index) => fill(ctx, swatch(index), color));
}
