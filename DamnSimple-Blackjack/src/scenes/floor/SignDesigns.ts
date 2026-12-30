import type { SignEmblem } from "../../casino/floor/CasinoMap";
import type { SignShapeName } from "../../casino/floor/SignShapes";
import { paintStarburst } from "../../ui/Motifs";
import { Theme } from "../../ui/Theme";
import type { SignLetters, WordRoom } from "./SignLettering";

type Context = CanvasRenderingContext2D;
/** Paints a board's face in metres from its middle, with +y down. What is outside its outline does not show. */
type Pattern = (ctx: Context, width: number, height: number) => void;

/** The light bulbs round a sign. Sizes are in metres. */
export interface SignBulbs {
    readonly radius: number;
    readonly gap: number;
    /** They take turns along the row. */
    readonly colors: readonly string[];
    /** Whether the light runs round the sign, runs the other way, or jumps about. */
    readonly way: "forward" | "back" | "twinkle";
}

export interface SignDesign {
    readonly shape: SignShapeName;
    readonly width: number;
    readonly height: number;
    /** The board from its top to its bottom. */
    readonly fill: readonly [top: string, bottom: string];
    readonly pattern?: Pattern;
    /** The band that the bulbs sit on, and the lines along it. */
    readonly rim: string;
    readonly trim: string;
    /** Its colours come from the room's neon where it is left out. */
    readonly letters: (neon: string) => SignLetters;
    readonly words: WordRoom;
    readonly bulbs: SignBulbs;
    /** The cut-outs: how large, how far past the sign's ends their middles are, and how far up. */
    readonly emblems: { readonly size: number; readonly past: number; readonly up: number };
}

const SERIF = 'Georgia, "Times New Roman", serif';
const WARM = "#FFD27A";
const WHITE = "#FFF6DC";

/** Glass tubes in the shape of letters. */
const neon =
    (family: string, scale = 1, isCapitals = false): SignDesign["letters"] =>
    (color) => ({
        font: (size) => `${size * scale}px ${family}`,
        isCapitals,
        lit: Theme.color.signFace,
        unlit: `${color}80`,
        glow: color,
        isTube: true,
    });

/** Letters cut from metal or wood, with lamps behind them. */
const solid =
    (font: SignLetters["font"], colors: Pick<SignLetters, "lit" | "unlit" | "sides">): SignDesign["letters"] =>
    (glow) => ({ font, glow, ...colors });

const stars =
    (color: string, points = 8): Pattern =>
    (ctx, width, height) => {
        ctx.globalAlpha = 0.45;
        for (const [x, y, radius] of [
            [-0.3, -0.22, 0.13],
            [-0.12, 0.3, 0.09],
            [0.1, -0.3, 0.1],
            [0.3, 0.2, 0.14],
        ]) {
            paintStarburst(ctx, x * width, y * height, radius, radius * 0.22, points, color);
        }
    };

/** Thin rays from below the middle, as behind a rising sun. */
const rays =
    (color: string): Pattern =>
    (ctx, width, height) => {
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = color;
        for (let ray = 0; ray < 24; ray += 2) {
            const [from, to] = [ray, ray + 1].map((step) => Math.PI + (step / 23) * Math.PI);
            ctx.beginPath();
            ctx.moveTo(0, height / 2);
            ctx.lineTo(Math.cos(from) * width, height / 2 + Math.sin(from) * width);
            ctx.lineTo(Math.cos(to) * width, height / 2 + Math.sin(to) * width);
            ctx.fill();
        }
    };

const diamonds =
    (color: string): Pattern =>
    (ctx, width, height) => {
        ctx.globalAlpha = 0.55;
        ctx.strokeStyle = color;
        ctx.lineWidth = 0.012;
        const step = 0.24;
        for (let x = -width; x < width; x += step) {
            for (const lean of [1, -1]) {
                ctx.beginPath();
                ctx.moveTo(x, -height / 2);
                ctx.lineTo(x + lean * height * 0.6, height / 2);
                ctx.stroke();
            }
        }
    };

const planks: Pattern = (ctx, width, height) => {
    ctx.strokeStyle = "#5E3718";
    for (let y = -height / 2; y < height / 2; y += 0.17) {
        ctx.globalAlpha = 0.9;
        ctx.lineWidth = 0.016;
        ctx.beginPath();
        ctx.moveTo(-width / 2, y);
        ctx.lineTo(width / 2, y);
        ctx.stroke();
        ctx.globalAlpha = 0.25;
        ctx.lineWidth = 0.007;
        for (const [grain, bend] of [
            [0.05, 0.02],
            [0.1, -0.015],
        ]) {
            ctx.beginPath();
            ctx.moveTo(-width / 2, y + grain);
            ctx.bezierCurveTo(-width / 5, y + grain + bend, width / 5, y + grain - bend, width / 2, y + grain);
            ctx.stroke();
        }
    }
};

/** Waves of half circles, as on a dyed cloth. */
const waves =
    (color: string): Pattern =>
    (ctx, width, height) => {
        ctx.globalAlpha = 0.4;
        ctx.strokeStyle = color;
        ctx.lineWidth = 0.011;
        const step = 0.26;
        for (let row = 0; row * step * 0.5 < height + step; row++) {
            for (let x = -width / 2 + (row % 2) * (step / 2); x < width / 2 + step; x += step) {
                for (const radius of [0.13, 0.085, 0.04]) {
                    ctx.beginPath();
                    ctx.arc(x, -height / 2 + row * step * 0.5, radius, Math.PI, 2 * Math.PI);
                    ctx.stroke();
                }
            }
        }
    };

/** A band of small flowers above and below the words. */
const flowers =
    (petals: string, middle: string): Pattern =>
    (ctx, width, height) => {
        for (const y of [height * 0.31]) {
            for (let x = -width / 2 + 0.2; x < width / 2; x += 0.16) {
                paintStarburst(ctx, x, y, 0.055, 0.03, 8, petals);
                paintStarburst(ctx, x, y, 0.02, 0.014, 8, middle);
            }
        }
    };

/**
 * The sign over the door to a room, by what its cut-outs show. No two look alike, so that a player knows a room from
 * across the hall.
 */
export const SIGN_DESIGNS: Readonly<Record<SignEmblem, SignDesign>> = {
    stars: {
        shape: "slant",
        width: 2.8,
        height: 0.98,
        fill: ["#E8562F", "#A72A1C"],
        pattern: stars("#FFC24A"),
        rim: "#0F4C52",
        trim: "#FFE3B0",
        letters: solid((size) => `${size}px ${Theme.signFontFamily}`, {
            lit: "#FFFBEA",
            unlit: "#FFD9A0",
            sides: "#4A120C",
        }),
        words: { width: 1.75, size: 0.46, up: 0 },
        bulbs: { radius: 0.045, gap: 0.17, colors: ["#FFD27A", "#7FF2E4"], way: "forward" },
        emblems: { size: 1.2, past: -0.02, up: 0.06 },
    },
    elevator: {
        shape: "stepped",
        width: 2.7,
        height: 1.02,
        fill: ["#3A2A14", "#1C130A"],
        pattern: rays("#6B4C1E"),
        rim: "#B98A3E",
        trim: "#FFE7AE",
        letters: neon(Theme.decoFontFamily, 0.95),
        words: { width: 1.55, size: 0.42, up: -0.03 },
        bulbs: { radius: 0.03, gap: 0.105, colors: [WARM], way: "forward" },
        emblems: { size: 0.95, past: -0.02, up: 0 },
    },
    cards: {
        shape: "ticket",
        width: 2.66,
        height: 1,
        fill: ["#1B6A3E", "#0B3520"],
        pattern: diamonds("#2F8A55"),
        rim: "#7A1420",
        trim: "#F2C75A",
        letters: neon(Theme.signFontFamily, 1.1),
        words: { width: 1.5, size: 0.52, up: 0 },
        bulbs: { radius: 0.042, gap: 0.145, colors: [WARM], way: "forward" },
        emblems: { size: 1.42, past: 0.1, up: 0.02 },
    },
    reels: {
        shape: "dome",
        width: 2.55,
        height: 1.36,
        fill: ["#D21E74", "#4B0F52"],
        pattern: rays("#F0529A"),
        rim: "#2A0A34",
        trim: "#FFD1EA",
        letters: solid((size) => `${size}px ${Theme.fatFontFamily}`, {
            lit: "#FFF27A",
            unlit: "#D98A2C",
            sides: "#3B0730",
        }),
        words: { width: 1.45, size: 0.4, up: -0.03, isStacked: true },
        bulbs: { radius: 0.056, gap: 0.19, colors: ["#FFF6DC", "#FF8CC8", "#FFE066"], way: "twinkle" },
        emblems: { size: 1.3, past: 0.14, up: -0.02 },
    },
    poker: {
        shape: "lozenge",
        width: 2.8,
        height: 1.2,
        fill: ["#2B0F0A", "#120504"],
        pattern: diamonds("#5A1D12"),
        rim: "#8E1F14",
        trim: "#F0A050",
        letters: solid((size) => `${size}px ${Theme.westernFontFamily}`, {
            lit: "#FFC46B",
            unlit: "#A85A26",
            sides: "#5A1208",
        }),
        words: { width: 1.4, size: 0.42, up: 0, isStacked: true },
        bulbs: { radius: 0.028, gap: 0.094, colors: ["#FF6B4A", WHITE], way: "back" },
        emblems: { size: 1.3, past: 0.04, up: 0.12 },
    },
    dice: {
        shape: "bow",
        width: 2.76,
        height: 1.16,
        fill: ["#1E4FA8", "#0A1D4A"],
        pattern: stars("#4F8BE8", 4),
        rim: "#0A1230",
        trim: "#7FE8FF",
        letters: neon(Theme.tubeFontFamily, 0.86, true),
        words: { width: 1.7, size: 0.4, up: 0, isStacked: true },
        bulbs: { radius: 0.036, gap: 0.13, colors: ["#8FF3FF", "#5FA8FF", WHITE], way: "forward" },
        emblems: { size: 1.26, past: 0.06, up: 0.02 },
    },
    concierge: {
        shape: "oval",
        width: 2.72,
        height: 1.2,
        fill: ["#F6EBCF", "#D9C28E"],
        rim: "#0E4A4E",
        trim: "#D9A441",
        letters: solid((size) => `${size}px ${Theme.decoFontFamily}`, {
            lit: "#0E6E72",
            unlit: "#7FA39A",
        }),
        words: { width: 1.45, size: 0.33, up: 0, isStacked: true },
        bulbs: { radius: 0.026, gap: 0.088, colors: [WHITE], way: "back" },
        emblems: { size: 1.12, past: 0.02, up: 0 },
    },
    darts: {
        shape: "tavern",
        width: 2.5,
        height: 1.32,
        fill: ["#1C4A36", "#0E281D"],
        rim: "#3B1E10",
        trim: "#D9AE55",
        letters: solid((size) => `bold small-caps ${size}px ${SERIF}`, {
            lit: "#FFE9B0",
            unlit: "#A5854A",
            sides: "#07140E",
        }),
        words: { width: 1.4, size: 0.42, up: -0.08, isStacked: true },
        bulbs: { radius: 0.05, gap: 0.21, colors: ["#FFB347"], way: "twinkle" },
        emblems: { size: 1.2, past: 0.08, up: -0.03 },
    },
    pool: {
        shape: "pill",
        width: 2.8,
        height: 0.92,
        fill: ["#14834F", "#075231"],
        rim: "#5A2B12",
        trim: "#E5B878",
        letters: neon(Theme.displayFontFamily, 0.82, true),
        words: { width: 1.5, size: 0.42, up: 0 },
        bulbs: {
            radius: 0.046,
            gap: 0.16,
            colors: ["#FFD23F", "#5C9BFF", "#FF5A4A", "#C58BFF"],
            way: "forward",
        },
        emblems: { size: 1.24, past: 0.04, up: 0.03 },
    },
    tea: {
        shape: "pagoda",
        width: 2.8,
        height: 1.34,
        fill: ["#1F2E58", "#2A3D73"],
        pattern: waves("#7F93C8"),
        rim: "#7A1D18",
        trim: "#F0C060",
        letters: solid((size) => `bold ${size}px ${SERIF}`, { lit: "#FFF8E6", unlit: "#A9B4D0" }),
        words: { width: 1.55, size: 0.42, up: -0.18 },
        bulbs: { radius: 0.05, gap: 0.2, colors: ["#FF6A4A", "#FFE0A0"], way: "back" },
        emblems: { size: 1.12, past: 0, up: -0.14 },
    },
    carrom: {
        shape: "cusped",
        width: 2.7,
        height: 1.3,
        fill: ["#22336B", "#8C2F4B"],
        pattern: flowers("#F0A024", "#FFF3D0"),
        rim: "#B5532F",
        trim: "#FFE0A0",
        letters: solid((size) => `italic bold ${size}px ${SERIF}`, {
            lit: "#FFE6B8",
            unlit: "#B79AAE",
            sides: "#2A0D2C",
        }),
        words: { width: 1.45, size: 0.34, up: -0.02, isStacked: true },
        bulbs: { radius: 0.034, gap: 0.12, colors: ["#FFB347", "#FF7FA8"], way: "forward" },
        emblems: { size: 1.18, past: 0.02, up: -0.06 },
    },
    crokinole: {
        shape: "gable",
        width: 2.8,
        height: 1.3,
        fill: ["#B9793F", "#9A5E2B"],
        pattern: planks,
        rim: "#4A2912",
        trim: "#E9BD7C",
        letters: solid((size) => `${size}px ${Theme.westernFontFamily}`, {
            lit: "#FFF3D6",
            unlit: "#3A1F0C",
        }),
        words: { width: 1.45, size: 0.36, up: -0.12, isStacked: true },
        // Fairy lights along the eaves.
        bulbs: { radius: 0.04, gap: 0.18, colors: ["#FF5A4A", "#5FE07A", "#FFD23F", "#6FB4FF"], way: "twinkle" },
        emblems: { size: 1.2, past: 0.02, up: -0.05 },
    },
    garden: {
        shape: "cloud",
        width: 2.78,
        height: 1.12,
        fill: ["#FFFDF2", "#DDF0C4"],
        rim: "#3E8A46",
        trim: "#FFF8D0",
        letters: solid((size) => `italic bold ${size}px ${SERIF}`, { lit: "#1F7A38", unlit: "#9CBF98" }),
        words: { width: 1.4, size: 0.44, up: 0 },
        bulbs: { radius: 0.036, gap: 0.15, colors: ["#FFF1A8", "#FFC0D8"], way: "twinkle" },
        emblems: { size: 1.2, past: 0, up: 0 },
    },
};

/** The board behind the dial over the elevator's own doors. The dial covers its face. */
export const DIAL_BOARD: Pick<SignDesign, "shape" | "width" | "height" | "fill" | "rim" | "trim" | "bulbs"> = {
    shape: "plain",
    width: 2.76,
    height: 0.92,
    fill: ["#061217", "#061217"],
    rim: "#3A2A14",
    trim: "#D9AE55",
    bulbs: { radius: 0.038, gap: 0.13, colors: [WARM], way: "forward" },
};
