import type { SlotSymbol } from "../../games/slots/rules/SlotMachines";
import { paintBoomerang, paintStarburst } from "../../ui/Motifs";
import { Theme } from "../../ui/Theme";

const { signRed, signBlue, signOrange, signFace, signChrome, signChromeRim, mustard, accent, neon, page } = Theme.color;
const LEAF = Theme.color.feltLight;
const PLUM = "#7B3FA0";
const PLUM_SHINE = "#A873C9";
const CHERRY_STEM = "#4E6B2A";
const BLANK_MARK = "#C9B48F";

type Paint = (ctx: CanvasRenderingContext2D) => void;

function fill(ctx: CanvasRenderingContext2D, color: string, trace: () => void): void {
    ctx.beginPath();
    trace();
    ctx.fillStyle = color;
    ctx.fill();
}

function stroke(ctx: CanvasRenderingContext2D, color: string, width: number, trace: () => void): void {
    ctx.beginPath();
    trace();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
}

function disc(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, radius: number): void {
    fill(ctx, color, () => ctx.arc(x, y, radius, 0, Math.PI * 2));
}

function oval(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, rx: number, ry: number): void {
    fill(ctx, color, () => ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2));
}

function shape(ctx: CanvasRenderingContext2D, color: string, points: readonly (readonly [number, number])[]): void {
    fill(ctx, color, () => {
        points.forEach(([x, y]) => ctx.lineTo(x, y));
        ctx.closePath();
    });
}

function leaf(ctx: CanvasRenderingContext2D, x: number, y: number, length: number): void {
    fill(ctx, LEAF, () => {
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + length * 0.3, y - length * 0.5, x + length, y - length * 0.2);
        ctx.quadraticCurveTo(x + length * 0.6, y + length * 0.35, x, y);
    });
}

function paintAtom(ctx: CanvasRenderingContext2D): void {
    for (const turn of [0, 1, 2]) {
        const angle = (turn * Math.PI) / 3 + Math.PI / 6;
        stroke(ctx, signBlue, 4.5, () => ctx.ellipse(0, 0, 44, 16, angle, 0, Math.PI * 2));
        const along = [40, -34, 42][turn];
        disc(ctx, signOrange, Math.cos(angle) * along, Math.sin(angle) * along, 6);
    }
    disc(ctx, signRed, 0, 0, 12);
    disc(ctx, signFace, -4, -4, 3.5);
}

function paintBars(count: number): Paint {
    return (ctx) => {
        const [height, gap] = count === 1 ? [30, 0] : [26 - (count - 2) * 2, 4];
        const top = -(count * height + (count - 1) * gap) / 2;
        for (let bar = 0; bar < count; bar++) {
            const y = top + bar * (height + gap);
            fill(ctx, mustard, () => ctx.roundRect(-44, y, 88, height, 7));
            fill(ctx, count === 1 ? signBlue : page, () => ctx.roundRect(-41, y + 3, 82, height - 6, 5));
            ctx.fillStyle = signFace;
            ctx.font = `${height * 0.76}px ${Theme.displayFontFamily}`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText("BAR", 0, y + height / 2 + 1);
        }
    };
}

function paintBell(ctx: CanvasRenderingContext2D): void {
    disc(ctx, signOrange, 0, 32, 9);
    disc(ctx, mustard, 0, -36, 6);
    fill(ctx, mustard, () => {
        ctx.moveTo(-38, 28);
        ctx.quadraticCurveTo(-24, 18, -24, -8);
        ctx.quadraticCurveTo(-22, -34, 0, -34);
        ctx.quadraticCurveTo(22, -34, 24, -8);
        ctx.quadraticCurveTo(24, 18, 38, 28);
        ctx.closePath();
    });
    stroke(ctx, signOrange, 4, () => {
        ctx.moveTo(-28, 17);
        ctx.lineTo(28, 17);
    });
    fill(ctx, signFace, () => ctx.ellipse(-12, -12, 4, 13, 0.2, 0, Math.PI * 2));
}

function paintBoomerangs(ctx: CanvasRenderingContext2D): void {
    paintBoomerang(ctx, -4, 10, 84, 22, -0.5, signOrange);
    paintBoomerang(ctx, 4, -12, 84, 22, -0.5, accent);
    paintStarburst(ctx, 28, 28, 13, 3, 4, signRed);
}

function paintCherry(ctx: CanvasRenderingContext2D): void {
    stroke(ctx, CHERRY_STEM, 5, () => {
        ctx.moveTo(-20, 16);
        ctx.quadraticCurveTo(-12, -20, 10, -38);
        ctx.quadraticCurveTo(22, -14, 22, 10);
    });
    leaf(ctx, 8, -36, 34);
    for (const [x, y] of [
        [-20, 22],
        [21, 18],
    ]) {
        disc(ctx, signRed, x, y, 19);
        disc(ctx, signFace, x - 6, y - 7, 4.5);
    }
}

function paintJukebox(ctx: CanvasRenderingContext2D): void {
    const arch = (inset: number) => () => {
        const half = 34 - inset;
        ctx.moveTo(-half, 42 - inset);
        ctx.lineTo(-half, -8);
        ctx.arc(0, -8, half, Math.PI, 0);
        ctx.lineTo(half, 42 - inset);
        ctx.closePath();
    };
    [signRed, mustard, accent, Theme.color.walnut].forEach((color, ring) => fill(ctx, color, arch(ring * 6)));
    disc(ctx, page, 0, -10, 12);
    disc(ctx, neon, 0, -10, 4);
    for (const y of [12, 20, 28]) {
        stroke(ctx, mustard, 3, () => {
            ctx.moveTo(-11, y - 2);
            ctx.lineTo(11, y - 2);
        });
    }
}

function paintMartini(ctx: CanvasRenderingContext2D): void {
    shape(ctx, signChromeRim, [
        [-36, -30],
        [36, -30],
        [3, 8],
        [3, 34],
        [20, 41],
        [-20, 41],
        [-3, 34],
        [-3, 8],
    ]);
    shape(ctx, accent, [
        [-25, -23],
        [25, -23],
        [0, 4],
    ]);
    stroke(ctx, CHERRY_STEM, 3.5, () => {
        ctx.moveTo(-8, -4);
        ctx.lineTo(28, -42);
    });
    disc(ctx, LEAF, 5, -17, 8.5);
    disc(ctx, signRed, 8, -20, 3);
}

function paintPlum(ctx: CanvasRenderingContext2D): void {
    stroke(ctx, CHERRY_STEM, 5, () => {
        ctx.moveTo(0, -24);
        ctx.quadraticCurveTo(1, -36, 7, -42);
    });
    leaf(ctx, 3, -30, 32);
    oval(ctx, PLUM, 0, 7, 32, 34);
    stroke(ctx, PLUM_SHINE, 3, () => ctx.arc(-22, 7, 34, -0.75, 0.75));
    oval(ctx, PLUM_SHINE, 15, -6, 5, 9);
}

function paintRocket(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.rotate(0.55);
    shape(ctx, signOrange, [
        [-9, 28],
        [0, 48],
        [9, 28],
    ]);
    for (const side of [-1, 1]) {
        shape(ctx, signBlue, [
            [side * 12, 4],
            [side * 29, 34],
            [side * 9, 26],
        ]);
    }
    fill(ctx, signRed, () => {
        ctx.moveTo(0, -46);
        ctx.quadraticCurveTo(26, -10, 12, 30);
        ctx.lineTo(-12, 30);
        ctx.quadraticCurveTo(-26, -10, 0, -46);
    });
    disc(ctx, mustard, 0, -8, 10);
    disc(ctx, accent, 0, -8, 6.5);
    ctx.restore();
}

function paintSaucer(ctx: CanvasRenderingContext2D): void {
    shape(ctx, "rgba(233, 180, 60, 0.45)", [
        [-10, 10],
        [10, 10],
        [28, 42],
        [-28, 42],
    ]);
    fill(ctx, accent, () => ctx.arc(0, -6, 21, Math.PI, 0));
    disc(ctx, signFace, -8, -16, 4);
    oval(ctx, signChromeRim, 0, 3, 45, 14);
    oval(ctx, signChrome, 0, -1, 43, 10);
    for (const x of [-28, -10, 10, 28]) {
        disc(ctx, signRed, x, 5 - Math.abs(x) * 0.08, 4);
    }
}

function paintBurst(ctx: CanvasRenderingContext2D): void {
    paintStarburst(ctx, 0, 0, 46, 14, 8, neon);
    paintStarburst(ctx, 0, 0, 33, 12, 8, mustard);
    disc(ctx, signFace, 0, 0, 8);
}

function paintComet(ctx: CanvasRenderingContext2D): void {
    for (const [spread, color] of [
        [19, signOrange],
        [12, mustard],
        [5, signFace],
    ] as const) {
        fill(ctx, color, () => {
            ctx.moveTo(-44, 40);
            ctx.quadraticCurveTo(-4 - spread, 6 - spread, 18, -20 - spread * 0.9);
            ctx.lineTo(18 + spread * 0.9, -16);
            ctx.quadraticCurveTo(spread, 10 + spread * 0.6, -44, 40);
        });
    }
    disc(ctx, signRed, 20, -20, 19);
    disc(ctx, signOrange, 18, -22, 13);
    disc(ctx, signFace, 14, -27, 4.5);
}

function paintPlanet(ctx: CanvasRenderingContext2D): void {
    const ring = (from: number, to: number): void => {
        for (const [width, color] of [
            [11, signOrange],
            [4, mustard],
        ] as const) {
            stroke(ctx, color, width, () => ctx.ellipse(0, 0, 44, 13, -0.4, from, to));
        }
    };
    ring(Math.PI, Math.PI * 2);
    disc(ctx, PLUM, 0, 0, 26);
    fill(ctx, PLUM_SHINE, () => ctx.ellipse(-7, -10, 11, 6, -0.4, 0, Math.PI * 2));
    ring(0, Math.PI);
}

/** The scatter: a smiling crescent over a small star. */
function paintMoon(ctx: CanvasRenderingContext2D): void {
    disc(ctx, "#1B2C55", 0, 0, 45);
    stroke(ctx, neon, 4, () => ctx.arc(0, 0, 44, 0, Math.PI * 2));
    fill(ctx, mustard, () => {
        ctx.arc(-3, 0, 32, 0.75, Math.PI * 2 - 0.75);
        ctx.quadraticCurveTo(-16, 0, -3 + 32 * Math.cos(0.75), 32 * Math.sin(0.75));
    });
    paintStarburst(ctx, 22, -2, 12, 4, 5, signFace);
    paintStarburst(ctx, 14, -26, 6, 2, 4, accent);
}

function paintWild(ctx: CanvasRenderingContext2D): void {
    paintStarburst(ctx, 0, 0, 48, 27, 12, neon);
    fill(ctx, page, () => ctx.roundRect(-45, -17, 90, 34, 9));
    stroke(ctx, mustard, 3.5, () => ctx.roundRect(-45, -17, 90, 34, 9));
    ctx.fillStyle = mustard;
    ctx.font = `27px ${Theme.displayFontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("WILD", 0, 1.5);
}

/** A stop that never wins. The mark is faint, but without one it looks as if a picture were missing. */
function paintNothing(ctx: CanvasRenderingContext2D): void {
    for (const side of [-1, 1]) {
        fill(ctx, BLANK_MARK, () => ctx.roundRect(side * 27 - 13, -2.5, 26, 5, 2.5));
    }
    paintStarburst(ctx, 0, 0, 12, 4, 4, BLANK_MARK);
}

/** Each symbol, painted round the middle of a square 100 across. */
const SYMBOLS: Readonly<Record<SlotSymbol, Paint>> = {
    atom: paintAtom,
    bar1: paintBars(1),
    bar2: paintBars(2),
    bar3: paintBars(3),
    bell: paintBell,
    blank: paintNothing,
    boomerang: paintBoomerangs,
    cherry: paintCherry,
    comet: paintComet,
    jukebox: paintJukebox,
    martini: paintMartini,
    moon: paintMoon,
    planet: paintPlanet,
    plum: paintPlum,
    rocket: paintRocket,
    saucer: paintSaucer,
    starburst: paintBurst,
    wild: paintWild,
};

export const SLOT_SYMBOLS = Object.keys(SYMBOLS) as SlotSymbol[];

/** Paints a symbol as large as fits in a square round a point. */
export function paintSymbol(ctx: CanvasRenderingContext2D, symbol: SlotSymbol, x: number, y: number, size: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 100, size / 100);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    SYMBOLS[symbol](ctx);
    ctx.restore();
}
