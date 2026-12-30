type Context = CanvasRenderingContext2D;

/** How a room writes its name over its door. */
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
}

export interface WordPlace {
    readonly text: string;
    /** The middle of the word. */
    readonly x: number;
    /** Where the sign is cut between this word and its neighbours, or the sign's ends. */
    readonly from: number;
    readonly to: number;
}

export interface WordLayout {
    readonly size: number;
    readonly places: readonly WordPlace[];
}

/** The most that letters may take of the sign's height. */
const LARGEST = 0.62;
/** Between words, as a share of the size of the letters. Wide, so that a word's light stays off its neighbour. */
const GAP = 0.42;

/** Sets the words side by side in the middle of a sign, as large as fits between its cut-outs. */
export function layOutWords(
    ctx: Pick<Context, "font" | "measureText">,
    words: readonly string[],
    letters: SignLetters,
    { width, height, room }: { width: number; height: number; room: number },
): WordLayout {
    const texts = letters.isCapitals ? words.map((word) => word.toUpperCase()) : words;
    const largest = height * LARGEST;
    ctx.font = letters.font(largest);
    const widths = texts.map((text) => ctx.measureText(text).width);
    const total = widths.reduce((sum, each) => sum + each, 0) + GAP * largest * (texts.length - 1);
    const scale = Math.min(1, room / total);
    let left = (width - total * scale) / 2;
    const places = texts.map((text, index) => {
        const right = left + widths[index] * scale;
        const halfGap = (GAP * largest * scale) / 2;
        const place = {
            text,
            x: (left + right) / 2,
            from: index === 0 ? 0 : left - halfGap,
            to: index === texts.length - 1 ? width : right + halfGap,
        };
        left = right + halfGap * 2;
        return place;
    });
    return { size: largest * scale, places };
}

export function paintWords(
    ctx: Context,
    { size, places }: WordLayout,
    letters: SignLetters,
    { y, isLit }: { y: number; isLit: boolean },
): void {
    ctx.save();
    ctx.font = letters.font(size);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    for (const { text, x } of places) {
        if (!isLit) {
            ctx.fillStyle = letters.unlit;
            ctx.fillText(text, x, y);
            continue;
        }
        ctx.shadowColor = letters.glow;
        ctx.strokeStyle = letters.glow;
        ctx.fillStyle = letters.isTube ? letters.glow : letters.lit;
        ctx.lineWidth = 9;
        for (const blur of [40, 18]) {
            ctx.shadowBlur = blur;
            if (letters.isTube) {
                ctx.strokeText(text, x, y);
            } else {
                ctx.fillText(text, x, y);
            }
        }
        ctx.shadowBlur = 0;
        ctx.fillStyle = letters.lit;
        ctx.fillText(text, x, y);
    }
    ctx.restore();
}
