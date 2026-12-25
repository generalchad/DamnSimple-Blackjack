import type { SlotMachine, SlotSymbol } from "../../games/slots/rules/SlotMachines";
import type { SpinResult } from "../../games/slots/rules/SlotSpin";
import { paintBoomerang, paintStarburst } from "../../ui/Motifs";
import { Theme } from "../../ui/Theme";
import { paintNeon } from "../floor/NeonLights";
import {
    BELLY,
    BULB_ROWS,
    CABINET,
    FrontPanel,
    MARQUEE,
    MESSAGE_STRIP,
    REEL_WINDOW,
    reelOffset,
    rowHeight,
    SIDE_PANELS,
} from "./CabinetLayout";
import { paintSymbol } from "./SymbolArt";

/** What sets one machine's frame apart from another's. */
interface FrameLook {
    readonly tube: string;
    readonly pattern: readonly [string, string];
    readonly emblem: SlotSymbol;
}

const FRAME_LOOKS: Readonly<Record<SlotMachine["id"], FrameLook>> = {
    "slots-classic": { tube: Theme.color.neon, pattern: [Theme.color.mustard, Theme.color.accent], emblem: "atom" },
    "slots-video": { tube: Theme.color.accent, pattern: [Theme.color.neon, Theme.color.mustard], emblem: "starburst" },
};

type PaintPanel = (ctx: CanvasRenderingContext2D, width: number, height: number, machine: SlotMachine) => void;

/** The machine's name in neon, between two emblems. */
export const paintMarquee: PaintPanel = (ctx, width, height, { id, name }) => {
    const { tube, pattern, emblem } = FRAME_LOOKS[id];
    ctx.fillStyle = Theme.color.page;
    ctx.fillRect(0, 0, width, height);
    for (const [x, y, size, color] of [
        [0.27, 0.16, 0.09, pattern[0]],
        [0.75, 0.86, 0.1, pattern[1]],
        [0.5, 0.88, 0.06, pattern[0]],
        [0.6, 0.12, 0.06, pattern[1]],
    ] as const) {
        paintStarburst(ctx, width * x, height * y, height * size, height * size * 0.2, 4, color);
    }
    for (const x of [0.115, 0.885]) {
        ctx.fillStyle = Theme.color.signFace;
        ctx.beginPath();
        ctx.arc(width * x, height / 2, height * 0.31, 0, Math.PI * 2);
        ctx.fill();
        paintSymbol(ctx, emblem, width * x, height / 2, height * 0.54);
    }
    paintNeon(ctx, name, tube, { x: width / 2, y: height * 0.51, maxWidth: width * 0.48, size: height * 0.5 });
};

/** A column of boomerangs and stars beside the reels. */
export const paintSidePanel: PaintPanel = (ctx, width, height, { id }) => {
    const { pattern } = FRAME_LOOKS[id];
    ctx.fillStyle = Theme.color.page;
    ctx.fillRect(0, 0, width, height);
    const steps = 6;
    for (let step = 0; step < steps; step++) {
        const y = ((step + 0.5) * height) / steps;
        if (step % 2 === 0) {
            const tilt = step % 4 === 0 ? 0.6 : -0.6;
            paintBoomerang(ctx, width / 2, y, width * 0.78, width * 0.2, tilt, pattern[(step / 2) % 2]);
        } else {
            paintStarburst(ctx, width / 2, y, width * 0.32, width * 0.06, 4, Theme.color.signFace);
        }
    }
};

/** The large picture below the deck. */
export const paintBelly: PaintPanel = (ctx, width, height, { id }) => {
    const { pattern, emblem } = FRAME_LOOKS[id];
    ctx.fillStyle = Theme.color.page;
    ctx.fillRect(0, 0, width, height);
    const reach = Math.min(width, height);
    paintStarburst(ctx, width / 2, height / 2, reach * 0.49, reach * 0.12, 12, pattern[0]);
    ctx.fillStyle = Theme.color.signFace;
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, reach * 0.24, 0, Math.PI * 2);
    ctx.fill();
    paintSymbol(ctx, emblem, width / 2, height / 2, reach * 0.4);
};

/** One symbol on the reel's cream paper. */
export function paintReelCell(ctx: CanvasRenderingContext2D, symbol: SlotSymbol, width: number, height: number): void {
    ctx.fillStyle = Theme.color.signFace;
    ctx.fillRect(0, 0, width, height);
    paintSymbol(ctx, symbol, width / 2, height / 2, Math.min(width, height) * 0.92);
}

/** Darkens the top and bottom of the reels, where the drum turns away. */
export function paintReelShade(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    const shade = ctx.createLinearGradient(0, 0, 0, height);
    shade.addColorStop(0, "rgba(6, 18, 23, 0.72)");
    shade.addColorStop(0.24, "rgba(6, 18, 23, 0)");
    shade.addColorStop(0.76, "rgba(6, 18, 23, 0)");
    shade.addColorStop(1, "rgba(6, 18, 23, 0.72)");
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, width, height);
}

const LINE_COLORS = [
    Theme.color.signRed,
    Theme.color.signBlue,
    Theme.color.signOrange,
    Theme.color.neon,
    Theme.color.walnutLight,
    Theme.color.felt,
];

/** Draws each winning line through the reels, and a box round every symbol that paid. */
export function paintWins(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    machine: SlotMachine,
    result: SpinResult | null,
): void {
    ctx.clearRect(0, 0, width, height);
    if (result === null) {
        return;
    }
    const reelCount = machine.reels.length;
    const scale = width / REEL_WINDOW.width;
    const across = (reel: number): number => width / 2 + reelOffset(reel, reelCount) * scale;
    const down = (row: number): number => height / 2 - rowHeight(row, machine.rows) * scale;
    const boxWidth = (width / reelCount) * 0.92;
    const boxHeight = (height / machine.rows) * 0.9;
    const box = (reel: number, row: number, color: string): void => {
        ctx.strokeStyle = color;
        ctx.beginPath();
        ctx.roundRect(across(reel) - boxWidth / 2, down(row) - boxHeight / 2, boxWidth, boxHeight, boxHeight * 0.14);
        ctx.stroke();
    };
    ctx.lineJoin = "round";
    result.lineWins.forEach(({ line, count }, index) => {
        const rows = machine.lines[line];
        const color = LINE_COLORS[index % LINE_COLORS.length];
        ctx.strokeStyle = color;
        ctx.lineWidth = width * 0.007;
        ctx.beginPath();
        ctx.moveTo(0, down(rows[0]));
        rows.forEach((row, reel) => ctx.lineTo(across(reel), down(row)));
        ctx.lineTo(width, down(rows[rows.length - 1]));
        ctx.stroke();
        ctx.lineWidth = width * 0.011;
        rows.slice(0, count).forEach((row, reel) => box(reel, row, color));
    });
    if (result.scatterPayoutCents > 0) {
        result.window.forEach((symbols, reel) =>
            symbols.forEach((symbol, row) => {
                if (symbol === machine.scatter?.symbol) {
                    box(reel, row, Theme.color.neon);
                }
            }),
        );
    }
}

/** Lights up what the machine has to say. */
export function paintMessage(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    text: string,
    isWin: boolean,
): void {
    ctx.fillStyle = Theme.color.page;
    ctx.fillRect(0, 0, width, height);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = isWin ? Theme.color.bulbLit : Theme.color.mustard;
    ctx.shadowColor = Theme.color.bulbGlow;
    ctx.shadowBlur = isWin ? height * 0.3 : 0;
    const size = height * 0.68;
    ctx.font = `${size}px ${Theme.displayFontFamily}`;
    const fit = Math.min(1, (width * 0.94) / ctx.measureText(text).width);
    ctx.font = `${size * fit}px ${Theme.displayFontFamily}`;
    ctx.fillText(text, width / 2, height * 0.53);
    ctx.shadowBlur = 0;
}

/** The reels' resting place before anyone has played: the best symbols a player could hope for. */
export function openingStops({ reels }: SlotMachine): number[] {
    // The strips start with their best symbol, so this puts it on the middle row.
    return reels.map((strip) => strip.length - 1);
}

/**
 * Paints the whole front in one picture, for a machine that nobody sits at. It puts everything where the real
 * cabinet has it, so that one can take the other's place unnoticed.
 */
export function paintCabinetFront(
    ctx: CanvasRenderingContext2D,
    pixelsPerMetre: number,
    machine: SlotMachine,
    color: string,
): void {
    const inside = (panel: FrontPanel, paint: (width: number, height: number) => void): void => {
        const [width, height] = [panel.width * pixelsPerMetre, panel.height * pixelsPerMetre];
        ctx.save();
        ctx.translate(
            (CABINET.width / 2 + panel.x) * pixelsPerMetre - width / 2,
            (CABINET.top - panel.y) * pixelsPerMetre - height / 2,
        );
        ctx.beginPath();
        ctx.rect(0, 0, width, height);
        ctx.clip();
        paint(width, height);
        ctx.restore();
    };
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, CABINET.width * pixelsPerMetre, (CABINET.top - CABINET.bottom) * pixelsPerMetre);
    inside(MARQUEE, (width, height) => paintMarquee(ctx, width, height, machine));
    SIDE_PANELS.forEach((panel) => inside(panel, (width, height) => paintSidePanel(ctx, width, height, machine)));
    inside(BELLY, (width, height) => paintBelly(ctx, width, height, machine));
    inside(MESSAGE_STRIP, (width, height) => paintMessage(ctx, width, height, "", false));
    BULB_ROWS.forEach((row) =>
        inside({ ...row, x: 0 }, (width, height) => {
            ctx.fillStyle = Theme.color.walnutDark;
            ctx.fillRect(0, 0, width, height);
            ctx.fillStyle = Theme.color.bulbLit;
            for (let x = height; x < width; x += height * 1.6) {
                ctx.beginPath();
                ctx.arc(x, height / 2, height * 0.3, 0, Math.PI * 2);
                ctx.fill();
            }
        }),
    );

    const { reels, rows } = machine;
    const trim = 0.02;
    inside({ ...REEL_WINDOW, width: REEL_WINDOW.width + trim, height: REEL_WINDOW.height + trim }, (width, height) => {
        ctx.fillStyle = Theme.color.brass;
        ctx.fillRect(0, 0, width, height);
    });
    const stops = openingStops(machine);
    const cell = { width: (REEL_WINDOW.width / reels.length) * 0.96, height: REEL_WINDOW.height / rows };
    reels.forEach((strip, reel) => {
        for (let row = 0; row < rows; row++) {
            const x = reelOffset(reel, reels.length);
            const y = REEL_WINDOW.y + ((rows - 1) / 2 - row) * cell.height;
            inside({ x, y, ...cell }, (width, height) =>
                paintReelCell(ctx, strip[(stops[reel] + row) % strip.length], width, height),
            );
        }
    });
}
