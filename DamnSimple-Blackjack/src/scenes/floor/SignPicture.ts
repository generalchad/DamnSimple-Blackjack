import type { SignEmblem } from "../../casino/floor/CasinoMap";
import { SIGN_SHAPES, SignOutline } from "../../casino/floor/SignShapes";
import { createSeededRandom } from "../components/SeededRandom";
import { DIAL_BOARD, SIGN_DESIGNS } from "./SignDesigns";
import { paintEmblem } from "./SignEmblems";
import { WordPlace, layOutWords, paintWord } from "./SignLettering";
import { signWords } from "../../casino/floor/SignWords";

type Context = CanvasRenderingContext2D;

/** What a sign says, and in whose colours. Without words it is the board behind the elevator's dial. */
export interface SignText {
    readonly name: string;
    readonly emblem: SignEmblem;
    readonly neon: string;
}

/** A part of a sign's picture, in pixels from its top left. */
export interface Cell {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

/** A word on its board, and where its lit letters are in the picture. */
export interface PlacedWord extends WordPlace {
    readonly cell: Cell;
    /** How much of the sign the cell covers, in metres. */
    readonly covers: { readonly width: number; readonly height: number };
}

/** Where everything is in a sign's picture, and how large that is. */
export interface PicturePlan {
    readonly width: number;
    readonly height: number;
    readonly outline: SignOutline;
    readonly face: Cell;
    readonly words: readonly PlacedWord[];
    readonly emblems: readonly [Cell, Cell] | null;
    /** For each colour, a bulb that is off and one that is lit. */
    readonly bulbs: readonly (readonly [off: Cell, lit: Cell])[];
}

const PICTURE_WIDTH = 1024;
/** Left empty between two parts, so that from far away neither shows the other. */
const SPACE = 8;
const EMBLEM_PIXELS = 440;
const BULB_PIXELS = 64;
/** How far a bulb's light reaches, against the bulb itself. */
export const BULB_HALO = 2.3;
/** Round a lit word, as a share of the size of its letters. */
const GLOW_ROOM = 0.34;
/** The band under the bulbs is this much wider than they are. */
const RIM = 2.9;

export function planPicture(ctx: Pick<Context, "font" | "measureText">, text: SignText | null): PicturePlan {
    const design = text === null ? DIAL_BOARD : SIGN_DESIGNS[text.emblem];
    const { shape, width, height, bulbs } = design;
    const pixels = PICTURE_WIDTH / width;
    const face: Cell = { x: 0, y: 0, width: PICTURE_WIDTH, height: Math.ceil(height * pixels) };
    const words = text === null ? [] : packWords(layOutText(ctx, text), { top: face.height + SPACE, pixels });
    const emblemTop = Math.ceil(Math.max(face.height, ...words.map(({ cell }) => cell.y + cell.height))) + SPACE;
    const emblem = (x: number): Cell => ({ x, y: emblemTop, width: EMBLEM_PIXELS, height: EMBLEM_PIXELS });
    const bulbLeft = 2 * (EMBLEM_PIXELS + SPACE);
    const bulbCell = (state: number, index: number): Cell => ({
        x: bulbLeft + state * BULB_PIXELS,
        y: emblemTop + index * (BULB_PIXELS + SPACE),
        width: BULB_PIXELS,
        height: BULB_PIXELS,
    });
    return {
        width: PICTURE_WIDTH,
        height: emblemTop + EMBLEM_PIXELS + SPACE,
        outline: SIGN_SHAPES[shape](width, height),
        face,
        words,
        emblems: text === null ? null : [emblem(0), emblem(EMBLEM_PIXELS + SPACE)],
        bulbs: bulbs.colors.map((_, index) => [bulbCell(0, index), bulbCell(1, index)] as const),
    };
}

function layOutText(ctx: Pick<Context, "font" | "measureText">, { name, emblem, neon }: SignText): WordPlace[] {
    const { letters, words } = SIGN_DESIGNS[emblem];
    return layOutWords(ctx, signWords(name), letters(neon), words);
}

/** Finds room for every lit word with its light, in rows. */
function packWords(words: readonly WordPlace[], { top, pixels }: { top: number; pixels: number }): PlacedWord[] {
    let [x, y, rowHeight] = [0, top, 0];
    return words.map((word) => {
        const covers = { width: word.width + 2 * GLOW_ROOM * word.size, height: word.size * (1.1 + 2 * GLOW_ROOM) };
        // One long word can need more than the whole width with its light.
        const scale = Math.min(pixels, PICTURE_WIDTH / covers.width);
        const [width, height] = [covers.width * scale, covers.height * scale];
        if (x > 0 && x + width > PICTURE_WIDTH) {
            [x, y, rowHeight] = [0, y + rowHeight + SPACE, 0];
        }
        const cell = { x, y, width, height };
        x += width + SPACE;
        rowHeight = Math.max(rowHeight, height);
        return { ...word, covers, cell };
    });
}

export function paintPicture(ctx: Context, text: SignText | null, plan: PicturePlan): void {
    const design = text === null ? DIAL_BOARD : SIGN_DESIGNS[text.emblem];
    paintBoard(ctx, design, plan);
    design.bulbs.colors.forEach((color, index) => {
        plan.bulbs[index].forEach(({ x, y }, isLit) => paintBulb(ctx, x, y, color, isLit === 1));
    });
    if (text === null) {
        return;
    }
    const letters = SIGN_DESIGNS[text.emblem].letters(text.neon);
    const { face } = plan;
    const pixels = face.width / design.width;
    for (const word of plan.words) {
        const at = { x: face.width / 2 + word.x * pixels, y: face.height / 2 - word.y * pixels };
        paintWord(ctx, word.text, letters, { ...at, size: word.size * pixels, isLit: false });
        const { cell, covers } = word;
        paintWord(ctx, word.text, letters, {
            x: cell.x + cell.width / 2,
            y: cell.y + cell.height / 2,
            size: (word.size * cell.width) / covers.width,
            isLit: true,
        });
    }
    plan.emblems?.forEach(({ x, y, width }, side) => {
        ctx.save();
        ctx.translate(x, y);
        paintEmblem(ctx, text.emblem, side === 0 ? 0 : 1, text.neon, width);
        ctx.restore();
    });
}

/** Paints a board in the shape of its outline, with the band for its bulbs round the edge. */
function paintBoard(
    ctx: Context,
    design: Pick<(typeof SIGN_DESIGNS)[SignEmblem], "width" | "height" | "fill" | "rim" | "trim" | "bulbs" | "pattern">,
    { outline, face }: PicturePlan,
): void {
    const { width, height, fill, rim, trim, bulbs, pattern } = design;
    ctx.save();
    ctx.translate(face.width / 2, face.height / 2);
    ctx.scale(face.width / width, face.width / width);
    const trace = (): void => {
        ctx.beginPath();
        outline.forEach(([x, y]) => ctx.lineTo(x, -y));
        ctx.closePath();
    };
    trace();
    ctx.clip();
    const shade = ctx.createLinearGradient(0, -height / 2, 0, height / 2);
    shade.addColorStop(0, fill[0]);
    shade.addColorStop(1, fill[1]);
    ctx.fillStyle = shade;
    ctx.fillRect(-width / 2, -height / 2, width, height);
    if (pattern !== undefined) {
        ctx.save();
        pattern(ctx, width, height);
        ctx.restore();
    }
    // Half of each line falls outside the outline, where nothing shows.
    const band = bulbs.radius * RIM;
    for (const [line, color] of [
        [band + 0.022, trim],
        [band, rim],
        [0.016, trim],
    ] as const) {
        trace();
        ctx.lineWidth = line * 2;
        ctx.strokeStyle = color;
        ctx.stroke();
    }
    ctx.restore();
}

function paintBulb(ctx: Context, left: number, top: number, color: string, isLit: boolean): void {
    const middle = BULB_PIXELS / 2;
    const [x, y, radius] = [left + middle, top + middle, middle / BULB_HALO];
    const disc = (reach: number, fill: string | CanvasGradient): void => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(x, y, reach, 0, 2 * Math.PI);
        ctx.fill();
    };
    if (isLit) {
        const halo = ctx.createRadialGradient(x, y, radius * 0.7, x, y, middle - 1);
        halo.addColorStop(0, `${color}B0`);
        halo.addColorStop(1, `${color}00`);
        disc(middle - 1, halo);
    } else {
        disc(radius * 1.18, "rgba(0, 0, 0, 0.45)");
    }
    const glass = ctx.createRadialGradient(x - radius * 0.3, y - radius * 0.35, 0, x, y, radius);
    glass.addColorStop(0, isLit ? "#FFFFFF" : `${color}`);
    glass.addColorStop(isLit ? 0.5 : 0.25, color);
    glass.addColorStop(1, color);
    disc(radius, glass);
    if (!isLit) {
        disc(radius, "rgba(20, 8, 4, 0.52)");
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = "#FFFFFF";
        ctx.beginPath();
        ctx.arc(x - radius * 0.35, y - radius * 0.38, radius * 0.18, 0, 2 * Math.PI);
        ctx.fill();
        ctx.globalAlpha = 1;
    }
}

/** Which third of the bulbs each one belongs to. One third is lit at a time. */
export function bulbTurns(count: number, way: "forward" | "back" | "twinkle"): number[] {
    const random = createSeededRandom(count);
    return Array.from({ length: count }, (_, bulb) =>
        way === "twinkle" ? Math.floor(random() * 3) : way === "back" ? 2 - (bulb % 3) : bulb % 3,
    );
}
