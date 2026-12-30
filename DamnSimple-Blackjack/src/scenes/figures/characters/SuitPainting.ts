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
    readonly tie?: { readonly color: string; readonly stripe: string };
    /** Skin above a neckline, which is so far up from the hips. */
    readonly bare?: { readonly color: string; readonly above: number };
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
        if (look.tie) {
            paintTie(ctx, at, closes, look.tie);
        }
        if (look.bare) {
            const { above } = look.bare;
            trace([-0.044, COLLAR + 0.03], [-0.05, 0.5], [-0.05, above], [0, above - 0.02], [0.05, above], [0.05, 0.5]);
            ctx.lineTo(...at(0.044, COLLAR + 0.03));
            ctx.fillStyle = look.bare.color;
            ctx.fill();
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
        ctx.strokeStyle = "rgba(140,140,150,0.3)";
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

/** A wide tie, as far as the jacket shows it. */
function paintTie(ctx: Context, at: FrontPlace, closes: number, tie: NonNullable<JacketFront["tie"]>): void {
    ctx.save();
    ctx.beginPath();
    for (const [left, up] of [
        [-0.013, 0.53],
        [-0.034, 0.34],
        [0, closes],
        [0.034, 0.34],
        [0.013, 0.53],
    ]) {
        ctx.lineTo(...at(left, up));
    }
    ctx.closePath();
    ctx.fillStyle = tie.color;
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.35)";
    ctx.stroke();
    ctx.clip();
    // Zigzags of small dots.
    ctx.fillStyle = tie.stripe;
    for (let dot = 0; dot < 150; dot++) {
        const up = closes + dot * 0.0028;
        const turn = Math.abs(((dot / 9) % 2) - 1);
        for (const from of [-0.03, 0.006]) {
            const [x, y] = at(from + turn * 0.024, up);
            ctx.fillRect(x - 0.8, y - 0.8, 1.7, 1.7);
        }
    }
    ctx.restore();
}

export interface ShirtFront {
    /** What shows at the open neck, and how far down it goes, from the hips. */
    readonly opening: { readonly color: string; readonly down: number };
    readonly collar: string;
    readonly seam: string;
    readonly buttons: string;
    /** The colour of two pockets on the chest, or null for none. */
    readonly pockets: string | null;
    /** For a shirt that is tucked in. */
    readonly belt: { readonly cloth: string; readonly buckle: string } | null;
}

/** Paints the buttons, the collar, the pockets and the belt onto the cloth of a shirt. */
export function paintShirt(ctx: Context, area: PictureArea, rings: readonly Ring[], look: ShirtFront): void {
    const at = frontOf(rings, area);
    const shape = (color: string, ...points: readonly (readonly [number, number])[]): void => {
        ctx.beginPath();
        points.forEach(([left, up]) => ctx.lineTo(...at(left, up)));
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = look.seam;
        ctx.lineWidth = 1.2;
        ctx.stroke();
    };
    const { opening, belt, pockets } = look;
    const [left, bottom] = [area.x, area.y + area.height];
    within(ctx, area, () => {
        for (const side of [1, -1]) {
            blob(ctx, ...at(side * 0.09, 0.32), 34, 36, "#ffffff", 0.09);
            blob(ctx, ...at(side * 0.13, 0.12), 24, 44, "#000000", 0.2);
        }
        for (const edge of [left, left + area.width]) {
            blob(ctx, edge, area.y + area.height / 2, 7, area.height * 0.7, "#000000", 0.25);
        }
        shape(opening.color, [-0.045, COLLAR + 0.02], [0, opening.down], [0.045, COLLAR + 0.02]);
        ctx.strokeStyle = look.seam;
        ctx.lineWidth = 1.4;
        for (const side of [0.013, -0.013]) {
            ctx.beginPath();
            ctx.moveTo(...at(side, opening.down));
            ctx.lineTo(...at(side, -0.2));
            ctx.stroke();
        }
        for (let up = opening.down - 0.03; up > 0.03; up -= 0.075) {
            const [x, y] = at(0, up);
            ctx.fillStyle = look.buttons;
            ctx.beginPath();
            ctx.arc(x, y, 2.3, 0, 7);
            ctx.fill();
        }
        for (const side of [1, -1]) {
            shape(
                look.collar,
                [side * 0.036, COLLAR + 0.03],
                [side * 0.075, COLLAR],
                [side * 0.07, COLLAR - 0.075],
                [side * 0.002, opening.down + 0.004],
            );
            if (pockets !== null) {
                const pocket = [
                    [0.05, 0.36],
                    [0.125, 0.36],
                    [0.125, 0.27],
                    [0.0875, 0.25],
                    [0.05, 0.27],
                ] as const;
                shape(pockets, ...pocket.map(([x, y]) => [side * x, y] as const));
                shape(pockets, [side * 0.048, 0.365], [side * 0.127, 0.365], [side * 0.0875, 0.325]);
            }
        }
        if (belt !== null) {
            const [, top] = at(0, 0.02);
            ctx.fillStyle = belt.cloth;
            ctx.fillRect(left, top, area.width, bottom - top);
            ctx.fillStyle = belt.buckle;
            const [x, y] = at(0, -0.012);
            ctx.fillRect(x - 9, y - 7, 18, 14);
            ctx.fillStyle = "rgba(0,0,0,0.35)";
            ctx.fillRect(x - 5, y - 4, 10, 8);
        }
    });
}
