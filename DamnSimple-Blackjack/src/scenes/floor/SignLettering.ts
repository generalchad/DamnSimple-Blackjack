type Context = CanvasRenderingContext2D;

/** How a sign writes the name of its room. */
export interface SignLetters {
    readonly font: (size: number) => string;
    readonly isCapitals?: boolean;
    /** Lit letters. */
    readonly lit: string;
    /** The same letters when their light is off. They must still be readable. */
    readonly unlit: string;
    /** The light round lit letters. */
    readonly glow: string;
    /** Whether a tube of the glow's colour runs round each letter. */
    readonly isTube?: boolean;
    /** Thick letters that stand out from the board show their sides in this colour. */
    readonly sides?: string;
}

/** Where the words go, in metres from the middle of the sign. */
export interface WordRoom {
    readonly width: number;
    /** How high the letters may be. */
    readonly size: number;
    /** How far above the middle they are. */
    readonly up: number;
    /** Whether the last word has a line of its own. */
    readonly isStacked?: boolean;
}

/** One word, by its middle, in metres. */
export interface WordPlace {
    readonly text: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly size: number;
}

/** Between words, and from one line to the next, as shares of the size of the letters. */
const GAP = 0.36;
const LINE = 0.98;
const MEASURED_PIXELS = 100;

/** Sets the words in the middle of their room, on one line or two, as large as fits. */
export function layOutWords(
    ctx: Pick<Context, "font" | "measureText">,
    words: readonly string[],
    letters: SignLetters,
    room: WordRoom,
): WordPlace[] {
    ctx.font = letters.font(MEASURED_PIXELS);
    const texts = letters.isCapitals ? words.map((word) => word.toUpperCase()) : words;
    const isStacked = room.isStacked === true && texts.length > 1;
    const lines = (isStacked ? [texts.slice(0, -1), texts.slice(-1)] : [texts]).map((line) =>
        line.map((text) => ({ text, share: ctx.measureText(text).width / MEASURED_PIXELS })),
    );
    const widths = lines.map((line) => line.reduce((sum, { share }) => sum + share, GAP * (line.length - 1)));
    const size = Math.min(room.size, ...widths.map((width) => room.width / width));
    return lines.flatMap((line, row) => {
        let left = (-widths[row] * size) / 2;
        return line.map(({ text, share }) => {
            const place = {
                text,
                x: left + (share * size) / 2,
                y: room.up + ((lines.length - 1) / 2 - row) * LINE * size,
                width: share * size,
                size,
            };
            left += (share + GAP) * size;
            return place;
        });
    });
}

/** Paints one word round a point. Sizes are in pixels. */
export function paintWord(
    ctx: Context,
    text: string,
    letters: SignLetters,
    { x, y, size, isLit }: { x: number; y: number; size: number; isLit: boolean },
): void {
    ctx.save();
    ctx.font = letters.font(size);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    if (letters.sides !== undefined) {
        ctx.fillStyle = letters.sides;
        for (let depth = Math.round(size * 0.07); depth > 0; depth--) {
            ctx.fillText(text, x + depth, y + depth);
        }
    }
    if (isLit) {
        ctx.shadowColor = letters.glow;
        ctx.strokeStyle = letters.glow;
        ctx.fillStyle = letters.lit;
        ctx.lineWidth = size * 0.07;
        for (const blur of [0.26, 0.12]) {
            ctx.shadowBlur = size * blur;
            if (letters.isTube) {
                ctx.strokeText(text, x, y);
            } else {
                ctx.fillText(text, x, y);
            }
        }
        ctx.shadowBlur = 0;
    }
    ctx.fillStyle = isLit ? letters.lit : letters.unlit;
    ctx.fillText(text, x, y);
    ctx.restore();
}
