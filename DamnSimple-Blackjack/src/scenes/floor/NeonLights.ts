import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Theme } from "../../ui/Theme";
import { WELCOME_SIGN } from "../../ui/WelcomeSignLayout";
import { prefersReducedMotion } from "../../utils/ReducedMotion";
import type { FloorKit } from "./FloorKit";

const BULB_SPACING = 0.11;
const BULB_PIXELS = 32;
const { phases, stepMs } = WELCOME_SIGN.marquee;

/** Paints words as a lit glass tube: a wide glow, the colour, then a pale core. */
export function paintNeon(
    ctx: CanvasRenderingContext2D,
    text: string,
    color: string,
    { x, y, maxWidth, size }: { x: number; y: number; maxWidth: number; size: number },
): void {
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.font = `${size}px ${Theme.signFontFamily}`;
    const scale = Math.min(1, maxWidth / ctx.measureText(text).width);
    ctx.font = `${size * scale}px ${Theme.signFontFamily}`;
    ctx.shadowColor = color;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    for (const blur of [48, 24]) {
        ctx.shadowBlur = blur;
        ctx.lineWidth = 5;
        ctx.strokeText(text, x, y);
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = Theme.color.signFace;
    ctx.fillText(text, x, y);
    ctx.restore();
}

function paintBulbs(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = Theme.color.walnutDark;
    ctx.fillRect(0, 0, BULB_PIXELS * phases, BULB_PIXELS);
    for (let bulb = 0; bulb < phases; bulb++) {
        const isLit = bulb === 0;
        ctx.save();
        ctx.fillStyle = isLit ? Theme.color.bulbLit : Theme.color.bulbDim;
        ctx.shadowColor = Theme.color.bulbGlow;
        ctx.shadowBlur = isLit ? 10 : 0;
        ctx.beginPath();
        ctx.arc((bulb + 0.5) * BULB_PIXELS, BULB_PIXELS / 2, BULB_PIXELS * 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}

/** A row of marquee bulbs that chases along any surface it is painted on. */
export function createChasingBulbs(kit: FloorKit): DynamicTexture {
    const bulbs = kit.texture("marqueeBulbs", BULB_PIXELS * phases, BULB_PIXELS, paintBulbs);
    if (!prefersReducedMotion()) {
        const observer = kit.scene.onBeforeRenderObservable.add(() => {
            bulbs.uOffset = -Math.floor(performance.now() / stepMs) / phases;
        });
        kit.own({ dispose: () => kit.scene.onBeforeRenderObservable.remove(observer) });
    }
    return bulbs;
}

/** How many bulbs one repeat of the row has. */
export const BULBS_PER_REPEAT = phases;

/** The length in metres that one repeat of the bulb row covers. */
export const BULB_ROW_LENGTH = BULB_SPACING * phases;
