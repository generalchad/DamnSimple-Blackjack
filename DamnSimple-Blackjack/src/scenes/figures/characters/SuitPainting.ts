import { REST } from "./CharacterBones";
import { Ring, ringAt, shareAt } from "./Lofts";
import type { PictureArea } from "./ModelMesh";
import { blob, Context, within } from "./Painting";

/** Finds pixels on the front of a jacket: metres to the character's left of its buttons, and above the hips. */
export type FrontPlace = (left: number, up: number) => [number, number];

/** The same reckoning that `addRings` wraps a picture with. */
export function frontOf(rings: readonly Ring[], area: PictureArea): FrontPlace {
    return (left, up) => {
        const height = REST.pelvis.y + up;
        const { wide, square = 2 } = ringAt(rings, height);
        const angle = Math.asin(Math.min(1, (Math.abs(left) / wide) ** (square / 2))) * Math.sign(left);
        return [
            area.x + (0.5 + angle / (2 * Math.PI)) * area.width,
            area.y + (1 - shareAt(rings, height)) * area.height,
        ];
    };
}

export interface JacketFront {
    /** What shows between the lapels. */
    readonly shirt: string;
    readonly lapel: string;
    readonly lapelLight: string;
    readonly seam: string;
    readonly buttons: string;
    /** How far up the jacket's button is, from the hips. */
    readonly closes: number;
    readonly square: string | null;
    /** Buttons and pleats, or a plain knitted front. */
    readonly hasPlacket: boolean;
    /** How dark the waist is. A pattern needs more of it than plain cloth. */
    readonly shade: number;
}

const COLLAR = 0.55;

/** Paints the shirt, the lapels, the pockets and the buttons onto the cloth of a jacket. */
export function paintJacketFront(ctx: Context, area: PictureArea, rings: readonly Ring[], look: JacketFront): void {
    const at = frontOf(rings, area);
    const { closes } = look;
    const trace = (...points: readonly (readonly [number, number])[]): void => {
        ctx.beginPath();
        points.forEach(([left, up], index) => {
            const [x, y] = at(left, up);
            if (index === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        });
    };
    within(ctx, area, () => {
        // The shape of the body under the cloth.
        for (const side of [1, -1]) {
            const [x, y] = at(side * 0.09, 0.3);
            blob(ctx, x, y, 34, 40, "#ffffff", 0.09);
            const [waistX, waistY] = at(side * 0.13, 0.12);
            blob(ctx, waistX, waistY, 26, 46, "#000000", look.shade);
        }
        blob(ctx, area.x + area.width / 2, area.y + area.height, area.width / 2, 26, "#000000", 0.4);
        for (const edge of [area.x, area.x + area.width]) {
            blob(ctx, edge, area.y + area.height * 0.45, 7, area.height * 0.7, "#000000", 0.28);
        }
        trace([-0.044, COLLAR + 0.03], [-0.05, 0.5], [0, closes], [0.05, 0.5], [0.044, COLLAR + 0.03]);
        ctx.fillStyle = look.shirt;
        ctx.fill();
        if (look.hasPlacket) {
            paintShirtFront(ctx, at, closes);
        }
        for (const side of [1, -1]) {
            trace(
                [side * 0.036, COLLAR + 0.03],
                [side * 0.058, COLLAR + 0.03],
                [side * 0.09, 0.5],
                [side * 0.108, 0.452],
                [side * 0.09, 0.444],
                [side * 0.12, 0.42],
                [side * 0.07, 0.24],
                [side * 0.004, closes - 0.01],
                [0, closes + 0.012],
                [side * 0.024, 0.32],
                [side * 0.042, 0.5],
            );
            ctx.fillStyle = look.lapel;
            ctx.fill();
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = look.lapelLight;
            ctx.stroke();
            const [x, y] = at(side * 0.078, 0.36);
            blob(ctx, x, y, 7, 34, look.lapelLight, 0.55);
            trace([side * 0.066, 0.47], [side * 0.09, 0.444]);
            ctx.strokeStyle = look.seam;
            ctx.stroke();
        }
        trace([0.002, closes], [0.004, 0.02], [0.03, -0.2]);
        ctx.strokeStyle = look.seam;
        ctx.lineWidth = 2;
        ctx.stroke();
        for (const side of [1, -1]) {
            trace([side * 0.075, 0.02], [side * 0.15, 0.03], [side * 0.15, 0.008], [side * 0.075, -0.004]);
            ctx.closePath();
            ctx.fillStyle = look.lapel;
            ctx.fill();
        }
        if (look.square !== null) {
            trace([0.082, 0.345], [0.128, 0.352], [0.128, 0.342], [0.082, 0.334]);
            ctx.fillStyle = look.lapel;
            ctx.fill();
            trace([0.086, 0.346], [0.096, 0.372], [0.104, 0.356], [0.114, 0.376], [0.124, 0.351]);
            ctx.fillStyle = look.square;
            ctx.fill();
        }
        const [buttonX, buttonY] = at(0.008, closes - 0.022);
        ctx.fillStyle = look.buttons;
        ctx.beginPath();
        ctx.arc(buttonX, buttonY, 3.4, 0, 7);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.45)";
        ctx.fillRect(buttonX - 2, buttonY - 2, 1.5, 1.5);
    });
}

function paintShirtFront(ctx: Context, at: FrontPlace, closes: number): void {
    ctx.save();
    ctx.lineWidth = 1;
    for (const pleat of [-0.034, -0.026, -0.018, 0.018, 0.026, 0.034]) {
        ctx.strokeStyle = pleat % 0.004 === 0 ? "rgba(255,255,255,0.1)" : "rgba(255,255,255,0.14)";
        ctx.beginPath();
        ctx.moveTo(...at(pleat, COLLAR - 0.03));
        ctx.lineTo(...at(pleat, closes + 0.05 + Math.abs(pleat) * 5));
        ctx.stroke();
    }
    for (let up = COLLAR - 0.075; up > closes + 0.04; up -= 0.062) {
        const [x, y] = at(0, up);
        ctx.fillStyle = "#050506";
        ctx.beginPath();
        ctx.arc(x, y, 2.4, 0, 7);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.65)";
        ctx.fillRect(x - 1.4, y - 1.4, 1.4, 1.4);
    }
    ctx.restore();
}
