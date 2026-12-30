import { FACE_VIEW } from "./HeadModel";
import type { PictureArea } from "./ModelMesh";
import { blob, Context, fill, grain, seeded, within } from "./Painting";

export interface FaceLook {
    readonly skin: string;
    readonly shade: string;
    readonly light: string;
    readonly blush: string;
    readonly lips: string;
    readonly iris: string;
    readonly brows: string;
    /** How thick the brows are, and how much higher their outer ends lie, in millimetres. */
    readonly brow: { readonly thick: number; readonly rise: number };
    /** How dark an unshaven chin looks, from 0 to 1. */
    readonly stubble: number;
    /** How dark a moustache looks. */
    readonly moustache: number;
    /** How deep the lines of age are, from 0 to 1. */
    readonly lines: number;
    /** Colour on the eyelids and dark lashes, from 0 to 1. */
    readonly makeup: number;
    readonly eyeshadow: string;
    /** How far the eyes are open, from 0 to 1. */
    readonly open: number;
    /** How much one corner of the mouth is raised, in millimetres. */
    readonly smirk: number;
    /** How broadly the mouth grins with its teeth showing, from 0 to 1. */
    readonly grin?: number;
}

const DARK = "#1c0f0a";

/** Paints a face from the front, as if a photograph of it had been shrunk and touched up by hand. */
export function paintFace(ctx: Context, area: PictureArea, look: FaceLook): void {
    const { halfWidth, top, bottom } = FACE_VIEW;
    const scale = area.width / (2 * halfWidth * 1000);
    const rise = area.height / ((top - bottom) * 1000);
    /** Millimetres to the viewer's right of the middle of the face, and up from the middle of the head. */
    const X = (x: number): number => area.x + (x + halfWidth * 1000) * scale;
    const Y = (y: number): number => area.y + (top * 1000 - y) * rise;
    const spot = (x: number, y: number, wide: number, tall: number, color: string, alpha: number): void =>
        blob(ctx, X(x), Y(y), wide * scale, tall * rise, color, alpha);
    const both = (paint: (side: 1 | -1) => void): void => {
        paint(1);
        paint(-1);
    };
    within(ctx, area, () => {
        fill(ctx, area, look.skin);
        // Light from above: a bright forehead, and shade under everything that stands out.
        spot(0, 92, 52, 34, look.light, 0.55);
        both((side) => {
            spot(side * 82, 10, 26, 130, look.shade, 0.45);
            spot(side * 42, 2, 20, 13, look.light, 0.5);
            spot(side * 46, 2, 17, 14, look.blush, 0.32);
            spot(side * 50, -34, 20, 34, look.shade, 0.5);
            spot(side * 33, 37, 24, 15, look.shade, 0.62);
            spot(side * 17, 34, 9, 15, look.shade, 0.6);
            spot(side * 14, 8, 6, 24, look.shade, 0.42);
        });
        spot(0, 14, 6, 34, look.light, 0.75);
        spot(0, -6, 9, 8, look.light, 0.75);
        spot(0, -7, 14, 10, look.blush, 0.3);
        spot(0, -26, 17, 7, look.shade, 0.8);
        spot(0, -66, 24, 7, look.shade, 0.6);
        spot(0, -84, 19, 12, look.light, 0.5);
        spot(0, -110, 62, 16, look.shade, 0.95);
        paintBeard(ctx, look, X, Y, scale);
        paintAge(ctx, look, X, Y, scale, both);
        both((side) => paintEye(ctx, look, side, X, Y, scale, rise));
        paintNose(ctx, look, X, Y, scale, both);
        paintMouth(ctx, look, X, Y, scale, rise);
        grain(ctx, area, 0.1, 7);
    });
}

type Place = (at: number) => number;
type Both = (paint: (side: 1 | -1) => void) => void;

function paintBeard(ctx: Context, { stubble, moustache }: FaceLook, X: Place, Y: Place, scale: number): void {
    const random = seeded(91);
    if (stubble > 0) {
        for (const side of [1, -1]) {
            blob(ctx, X(side * 44), Y(-62), 26 * scale, 36 * scale, "#3a2c26", stubble * 0.55);
        }
        blob(ctx, X(0), Y(-84), 44 * scale, 26 * scale, "#3a2c26", stubble * 0.6);
    }
    if (moustache > 0) {
        for (const side of [1, -1]) {
            blob(ctx, X(side * 12), Y(-33), 15 * scale, 7 * scale, "#3a2a22", moustache * 0.75);
            blob(ctx, X(side * 25), Y(-41), 6 * scale, 10 * scale, "#3a2a22", moustache * 0.55);
        }
    }
    for (let hair = 0; hair < 1500 * stubble; hair++) {
        const x = (random() - 0.5) * 140;
        const y = -112 + random() * 90;
        const isLip = Math.abs(x) < 27 && y > -60 && y < -39;
        const cheek = -30 - (1 - Math.abs(x) / 70) * 26;
        const isMoustache = Math.abs(x) < 26 && y > -40 && y < -28;
        if (isLip || (y > cheek && !isMoustache)) {
            continue;
        }
        ctx.fillStyle = random() < 0.75 ? `rgba(38,26,20,${0.2 + random() * 0.3})` : "rgba(150,125,105,0.28)";
        ctx.fillRect(X(x), Y(y), 1.2, 1.2);
    }
}

function paintAge(ctx: Context, { lines, shade }: FaceLook, X: Place, Y: Place, scale: number, both: Both): void {
    if (lines === 0) {
        return;
    }
    ctx.save();
    ctx.globalAlpha = lines;
    ctx.strokeStyle = shade;
    ctx.lineWidth = 1.6 * scale;
    ctx.lineCap = "round";
    const curve = (...at: number[]): void => {
        ctx.beginPath();
        ctx.moveTo(X(at[0]), Y(at[1]));
        ctx.quadraticCurveTo(X(at[2]), Y(at[3]), X(at[4]), Y(at[5]));
        ctx.stroke();
    };
    both((side) => {
        curve(side * 18, -12, side * 30, -24, side * 33, -46);
        curve(side * 20, 20, side * 34, 13, side * 48, 22);
        curve(side * 57, 34, side * 64, 36, side * 68, 41);
        curve(side * 57, 29, side * 63, 27, side * 68, 26);
    });
    curve(-34, 80, 0, 85, 34, 80);
    curve(-28, 92, 0, 96, 28, 92);
    curve(-5, 58, -4, 64, -6, 70);
    curve(5, 58, 4, 64, 6, 70);
    ctx.restore();
}

function paintEye(ctx: Context, look: FaceLook, side: 1 | -1, X: Place, Y: Place, scale: number, rise: number): void {
    const { open, iris, makeup, eyeshadow, brows, brow, shade } = look;
    const [middle, height] = [32.5, 31];
    const upper = 4.2 + 3.4 * open;
    const at = (x: number, y: number): [number, number] => [X(side * (middle + x)), Y(height + y)];
    if (makeup > 0) {
        blob(ctx, ...at(1, 9), 18 * scale, 9 * rise, eyeshadow, makeup * 0.75);
    }
    const trace = (): void => {
        ctx.beginPath();
        ctx.moveTo(...at(-14.5, -2.4));
        ctx.bezierCurveTo(...at(-7, upper), ...at(6, upper + 0.8), ...at(15, 1.2));
        ctx.bezierCurveTo(...at(8, -5.6), ...at(-6, -6), ...at(-14.5, -2.4));
        ctx.closePath();
    };
    ctx.save();
    trace();
    ctx.clip();
    ctx.fillStyle = "#cfc4b6";
    ctx.fillRect(...at(side === 1 ? -20 : 20, 12), 40 * scale, 24 * rise);
    const [irisX, irisY] = at(0.5, 0.2);
    ctx.fillStyle = "#17222a";
    ctx.beginPath();
    ctx.ellipse(irisX, irisY, 6.6 * scale, 6.6 * rise, 0, 0, 7);
    ctx.fill();
    ctx.fillStyle = iris;
    ctx.beginPath();
    ctx.ellipse(irisX, irisY, 5.4 * scale, 5.4 * rise, 0, 0, 7);
    ctx.fill();
    ctx.fillStyle = "#07090b";
    ctx.beginPath();
    ctx.ellipse(irisX, irisY, 2.6 * scale, 2.6 * rise, 0, 0, 7);
    ctx.fill();
    ctx.fillStyle = "#f7f4ea";
    ctx.fillRect(irisX - 2.6 * scale, irisY - 3.4 * rise, 2.2 * scale, 2.2 * rise);
    // The lid throws a shadow on the eye.
    blob(ctx, ...at(0, upper + 1), 17 * scale, 5 * rise, "#120a08", 0.75);
    ctx.restore();
    ctx.lineCap = "round";
    ctx.strokeStyle = DARK;
    ctx.lineWidth = (1.9 + makeup * 1.6) * scale;
    ctx.beginPath();
    ctx.moveTo(...at(-14, -2));
    ctx.bezierCurveTo(...at(-7, upper), ...at(6, upper + 0.8), ...at(15 + makeup * 3, 1.4 + makeup * 2));
    ctx.stroke();
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1.3 * scale;
    ctx.strokeStyle = shade;
    ctx.beginPath();
    ctx.moveTo(...at(-12, 5.5));
    ctx.quadraticCurveTo(...at(1, upper + 5.5), ...at(15, 6));
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(...at(-13, -4));
    ctx.quadraticCurveTo(...at(1, -8.5), ...at(13, -2.5));
    ctx.stroke();
    ctx.globalAlpha = 1;
    paintBrow(ctx, brows, brow, side, X, Y, scale);
}

function paintBrow(
    ctx: Context,
    color: string,
    { thick, rise }: FaceLook["brow"],
    side: 1 | -1,
    X: Place,
    Y: Place,
    scale: number,
): void {
    const random = seeded(side === 1 ? 5 : 17);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5 * scale;
    for (let hair = 0; hair < 46; hair++) {
        const along = hair / 45;
        const x = 13 + along * 39;
        const arch = Math.sin(along * Math.PI * 0.8) * 5.5 + rise * along;
        const size = thick * (1 - along * 0.55) * (0.7 + random() * 0.5);
        ctx.globalAlpha = 0.6 + random() * 0.4;
        ctx.beginPath();
        ctx.moveTo(X(side * x), Y(50 + arch - size / 2));
        ctx.lineTo(X(side * (x + 3.4)), Y(50 + arch + size / 2 - along * 3));
        ctx.stroke();
    }
    ctx.globalAlpha = 1;
}

function paintNose(ctx: Context, { shade }: FaceLook, X: Place, Y: Place, scale: number, both: Both): void {
    both((side) => {
        blob(ctx, X(side * 14.5), Y(-10), 4.5 * scale, 9 * scale, shade, 0.7);
        ctx.fillStyle = "rgba(24,10,8,0.85)";
        ctx.beginPath();
        ctx.ellipse(X(side * 7.5), Y(-19.5), 4 * scale, 2.2 * scale, side * -0.3, 0, 7);
        ctx.fill();
    });
}

/** A row of teeth between thin lips, pushed up at both corners, with the cheeks over it. */
function paintGrin(
    ctx: Context,
    { lips, shade, blush, light }: FaceLook,
    grin: number,
    X: Place,
    Y: Place,
    scale: number,
    rise: number,
): void {
    const wide = 27 + 11 * grin;
    const corner = -45 + 8 * grin;
    const at = (x: number, y: number): [number, number] => [X(x), Y(y)];
    const trace = (above: number, below: number): void => {
        ctx.beginPath();
        ctx.moveTo(...at(-wide, corner));
        ctx.quadraticCurveTo(...at(0, above), ...at(wide, corner));
        ctx.quadraticCurveTo(...at(0, below), ...at(-wide, corner));
        ctx.closePath();
    };
    for (const side of [1, -1]) {
        blob(ctx, ...at(side * 45, -8), 17 * scale, 13 * rise, light, 0.55);
        blob(ctx, ...at(side * 45, -10), 15 * scale, 12 * rise, blush, 0.42);
        ctx.strokeStyle = shade;
        ctx.lineCap = "round";
        ctx.lineWidth = 2.4 * scale;
        ctx.globalAlpha = 0.75;
        ctx.beginPath();
        ctx.moveTo(...at(side * 19, -13));
        ctx.quadraticCurveTo(...at(side * 47, -19), ...at(side * 45, -52));
        ctx.stroke();
        ctx.globalAlpha = 1;
    }
    trace(-42, -78);
    ctx.fillStyle = lips;
    ctx.fill();
    trace(-46, -69);
    ctx.fillStyle = "#3a1210";
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = "#efe7d6";
    ctx.beginPath();
    ctx.moveTo(...at(-wide, corner + 2));
    ctx.lineTo(...at(wide, corner + 2));
    ctx.quadraticCurveTo(...at(0, -66), ...at(-wide, corner + 2));
    ctx.fill();
    ctx.strokeStyle = "rgba(90,60,45,0.4)";
    ctx.lineWidth = 0.8 * scale;
    for (const x of [-28, -22, -15.5, -8.5, 0, 8.5, 15.5, 22, 28]) {
        ctx.beginPath();
        ctx.moveTo(...at(x, -34));
        ctx.lineTo(...at(x, -60));
        ctx.stroke();
    }
    ctx.restore();
    blob(ctx, X(0), Y(-68), 20 * scale, 4 * rise, shade, 0.6);
}

function paintMouth(ctx: Context, look: FaceLook, X: Place, Y: Place, scale: number, rise: number): void {
    const { lips, smirk, shade, grin = 0 } = look;
    if (grin > 0) {
        paintGrin(ctx, look, grin, X, Y, scale, rise);
        return;
    }
    // Only the corner on the viewer's right goes up.
    const lift = (x: number): number => (x > 0 ? (smirk * x) / 26 : 0);
    const at = (x: number, y: number): [number, number] => [X(x), Y(y + lift(x))];
    ctx.fillStyle = lips;
    ctx.beginPath();
    ctx.moveTo(...at(-26, -44.5));
    ctx.quadraticCurveTo(...at(-13, -37), ...at(-5, -35.5));
    ctx.quadraticCurveTo(...at(0, -38), ...at(5, -35.5));
    ctx.quadraticCurveTo(...at(13, -37), ...at(26, -44.5));
    ctx.quadraticCurveTo(...at(13, -60), ...at(0, -60));
    ctx.quadraticCurveTo(...at(-13, -60), ...at(-26, -44.5));
    ctx.fill();
    blob(ctx, X(0), Y(-40), 22 * scale, 4 * rise, "#200a08", 0.35);
    blob(ctx, X(-2), Y(-53), 13 * scale, 3.6 * rise, "#ffffff", 0.28);
    ctx.strokeStyle = "rgba(30,8,8,0.9)";
    ctx.lineWidth = 1.8 * scale;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(...at(-27, -45));
    ctx.quadraticCurveTo(...at(-10, -44), ...at(0, -46));
    ctx.quadraticCurveTo(...at(10, -44), ...at(27, -44.5));
    ctx.stroke();
    blob(ctx, ...at(29, -45), 4 * scale, 5 * rise, shade, 0.7);
    blob(ctx, ...at(-29, -46), 4 * scale, 5 * rise, shade, 0.7);
}
