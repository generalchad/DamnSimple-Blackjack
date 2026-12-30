import type { MechanicalSlot, SlotSymbol } from "../../games/slots/rules/SlotMachines";
import type { SpinResult } from "../../games/slots/rules/SlotSpin";
import { paintStarburst } from "../../ui/Motifs";
import { chipText, SLOT_CHIPS } from "../../ui/BetChips";
import { Theme } from "../../ui/Theme";
import { paintNeon } from "../floor/NeonLights";
import {
    BELLY,
    BET_METER,
    buttonTop,
    CABINET,
    CONSOLE,
    CONSOLE_LENGTH,
    FrontPanel,
    LAMP_RADIUS,
    LampRow,
    LAMPS,
    LIP,
    MARQUEE,
    MESSAGE_STRIP,
    PAY_GLASS,
    PUSH_BUTTON,
    REEL_WINDOW,
    reelOffset,
    rowHeight,
    SIDE_PANELS,
} from "./CabinetLayout";
import { payEntries, payGlassNote } from "./PayGlass";
import { paintSymbol } from "./SymbolArt";

/** What sets one machine's frame apart from another's. */
interface FrameLook {
    readonly tube: string;
    readonly pattern: readonly [string, string];
    readonly emblem: SlotSymbol;
}

const FRAME_LOOKS: Readonly<Record<MechanicalSlot["id"], FrameLook>> = {
    "slots-classic": { tube: Theme.color.neon, pattern: [Theme.color.mustard, Theme.color.accent], emblem: "atom" },
    "slots-video": { tube: Theme.color.accent, pattern: [Theme.color.neon, Theme.color.mustard], emblem: "starburst" },
};

type PaintPanel = (ctx: CanvasRenderingContext2D, width: number, height: number, machine: MechanicalSlot) => void;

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
    paintSockets(ctx, "marquee", MARQUEE, width / MARQUEE.width);
};

/** The lamps of a row while they are off. The light comes from a layer in front of them. */
function paintSockets(ctx: CanvasRenderingContext2D, row: LampRow, panel: FrontPanel, scale: number): void {
    for (const { x, y } of LAMPS.filter((lamp) => lamp.row === row)) {
        const [atX, atY] = [(x - panel.x + panel.width / 2) * scale, (panel.y + panel.height / 2 - y) * scale];
        const radius = LAMP_RADIUS * scale;
        for (const [share, color] of [
            [1, Theme.color.brass],
            [0.78, "#6E5A33"],
            [0.4, "#8F7A4C"],
        ] as const) {
            ctx.beginPath();
            ctx.arc(atX, atY, radius * share, 0, Math.PI * 2);
            ctx.fillStyle = color;
            ctx.fill();
        }
    }
}

/** What every win pays, in dark print on lit cream glass, as it is behind the glass of a real machine. */
export const paintPayGlass: PaintPanel = (ctx, width, height, machine) => {
    const { pattern } = FRAME_LOOKS[machine.id];
    const c = Theme.color;
    const light = ctx.createRadialGradient(width / 2, height / 2, height * 0.2, width / 2, height / 2, width * 0.6);
    light.addColorStop(0, "#FFFDF2");
    light.addColorStop(1, "#EAD9AF");
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, width, height);
    const edge = height * 0.022;
    ctx.strokeStyle = c.signRed;
    ctx.lineWidth = edge * 1.4;
    ctx.strokeRect(edge, edge, width - 2 * edge, height - 2 * edge);

    const entries = payEntries(machine);
    const columns = 3;
    const rows = Math.ceil(entries.length / columns);
    const inside = { left: edge * 2.4, top: edge * 2.2, width: width - edge * 4.8, height: height * 0.8 };
    const cell = { width: inside.width / columns, height: inside.height / rows };
    ctx.textBaseline = "middle";
    entries.forEach(({ symbols, pays }, index) => {
        const left = inside.left + Math.floor(index / rows) * cell.width;
        const top = inside.top + (index % rows) * cell.height;
        if (index % rows > 0) {
            ctx.fillStyle = "rgba(94, 52, 26, 0.22)";
            ctx.fillRect(left + cell.width * 0.05, top - 1, cell.width * 0.9, 2);
        }
        const isSingle = pays.length === 1;
        const size = Math.min(cell.height * 0.88, (cell.width * 0.56) / Math.max(symbols.length, 1));
        const middle = top + cell.height / 2;
        symbols.forEach((symbol, place) =>
            paintSymbol(ctx, symbol, left + cell.width * 0.04 + (place + 0.5) * size, middle, size * 0.94),
        );
        ctx.fillStyle = c.page;
        if (isSingle) {
            ctx.textAlign = "right";
            ctx.fillStyle = index === 0 ? c.signRed : c.page;
            fitText(
                ctx,
                String(pays[0].multiple),
                left + cell.width * 0.95,
                middle,
                cell.width * 0.34,
                cell.height * 0.68,
            );
            return;
        }
        const line = cell.height / (pays.length + 0.2);
        pays.forEach(({ count, multiple }, place) => {
            const y = top + cell.height * 0.05 + (place + 0.5) * line;
            ctx.textAlign = "left";
            ctx.fillStyle = c.walnut;
            fitText(ctx, `${count} ×`, left + size + cell.width * 0.12, y, cell.width * 0.2, line * 0.82);
            ctx.textAlign = "right";
            ctx.fillStyle = place === 0 ? c.signRed : c.page;
            fitText(ctx, String(multiple), left + cell.width * 0.94, y, cell.width * 0.35, line * 0.9);
        });
    });
    for (let column = 1; column < columns; column++) {
        ctx.fillStyle = pattern[0];
        ctx.fillRect(inside.left + column * cell.width - 1.5, inside.top + cell.height * 0.12, 3, inside.height * 0.93);
    }
    ctx.textAlign = "center";
    ctx.fillStyle = c.walnut;
    fitText(ctx, payGlassNote(machine), width / 2, height * 0.915, width * 0.93, height * 0.085);
};

/** Writes as large as asked, or as large as there is room for. */
export function fitText(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    room: number,
    size: number,
): void {
    ctx.font = `${size}px ${Theme.displayFontFamily}`;
    const share = Math.min(1, room / Math.max(1, ctx.measureText(text).width));
    ctx.font = `${size * share}px ${Theme.displayFontFamily}`;
    ctx.fillText(text, x, y + size * share * 0.04);
}

/** A column of lamps beside the reels, with a star between every two. */
const paintSidePanel = (ctx: CanvasRenderingContext2D, side: number, scale: number, id: MechanicalSlot["id"]): void => {
    const panel = SIDE_PANELS[side];
    const [width, height] = [panel.width * scale, panel.height * scale];
    ctx.fillStyle = Theme.color.page;
    ctx.fillRect(0, 0, width, height);
    const { pattern } = FRAME_LOOKS[id];
    const row: LampRow = side === 0 ? "left" : "right";
    const lamps = LAMPS.filter((lamp) => lamp.row === row);
    lamps.slice(1).forEach(({ y }, index) => {
        const between = (panel.y + panel.height / 2 - (y + lamps[index].y) / 2) * scale;
        for (const [at, color] of [
            [0.2, pattern[0]],
            [0.8, pattern[1]],
        ] as const) {
            paintStarburst(ctx, width * at, between, width * 0.13, width * 0.03, 4, color);
        }
    });
    paintSockets(ctx, row, panel, scale);
};

/** Both columns beside the reels, the left one first. */
export const PAINT_SIDES: readonly PaintPanel[] = SIDE_PANELS.map(
    (panel, side) =>
        (ctx, width, _height, { id }) =>
            paintSidePanel(ctx, side, width / panel.width, id),
);

/** The front edge of the console. */
export const paintLip: PaintPanel = (ctx, width, height) => {
    const metal = ctx.createLinearGradient(0, 0, 0, height);
    metal.addColorStop(0, "#5B4524");
    metal.addColorStop(0.5, "#2B2010");
    metal.addColorStop(1, "#171008");
    ctx.fillStyle = metal;
    ctx.fillRect(0, 0, width, height);
    paintSockets(ctx, "lip", LIP, width / LIP.width);
};

/** The top of the console, with a brass ring round the place of each button. Its lower edge is nearest to the player. */
export const paintConsole: PaintPanel = (ctx, width, height, { id }) => {
    const c = Theme.color;
    const { pattern } = FRAME_LOOKS[id];
    const plate = ctx.createLinearGradient(0, 0, 0, height);
    plate.addColorStop(0, "#1B2A30");
    plate.addColorStop(1, "#2C414A");
    ctx.fillStyle = plate;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = c.brass;
    ctx.lineWidth = height * 0.018;
    ctx.strokeRect(height * 0.05, height * 0.05, width - height * 0.1, height * 0.9);
    const scale = width / CONSOLE.width;
    const { count, radius, pitch } = PUSH_BUTTON;
    for (let button = 0; button < count; button++) {
        const x = width / 2 + buttonTop(button).x * scale;
        ctx.beginPath();
        ctx.arc(x, height / 2, (radius + 0.007) * scale, 0, Math.PI * 2);
        ctx.fillStyle = c.brass;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x, height / 2, (radius + 0.002) * scale, 0, Math.PI * 2);
        ctx.fillStyle = "#0E1518";
        ctx.fill();
        if (button > 0) {
            for (const [y, color] of [
                [0.2, pattern[0]],
                [0.8, pattern[1]],
            ] as const) {
                paintStarburst(ctx, x - (pitch / 2) * scale, height * y, height * 0.07, height * 0.015, 4, color);
            }
        }
    }
};

/** The top of a push button, round the middle of a square: a chip, or the one that takes the bet back. */
export function paintButton(ctx: CanvasRenderingContext2D, button: number, size: number): void {
    const chip = button < SLOT_CHIPS.length ? SLOT_CHIPS[button] : null;
    const { face, trim, label } = chip ?? { face: Theme.color.signFace, trim: Theme.color.signRed, label: "#3A1010" };
    const half = size / 2;
    ctx.fillStyle = face;
    ctx.fillRect(-half, -half, size, size);
    ctx.strokeStyle = trim;
    ctx.lineWidth = size * 0.1;
    ctx.setLineDash(chip === null ? [] : [size * 0.17, size * 0.17 * 1.06]);
    ctx.beginPath();
    ctx.arc(0, 0, half * 0.83, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    const shine = ctx.createRadialGradient(-half * 0.25, -half * 0.35, 0, 0, 0, half);
    shine.addColorStop(0, "rgba(255, 255, 255, 0.45)");
    shine.addColorStop(0.55, "rgba(255, 255, 255, 0.05)");
    shine.addColorStop(1, "rgba(0, 0, 0, 0.25)");
    ctx.fillStyle = shine;
    ctx.fillRect(-half, -half, size, size);
    ctx.fillStyle = label;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    fitText(ctx, chip === null ? "CLEAR" : chipText(chip), 0, 0, size * (chip === null ? 0.7 : 0.62), size * 0.46);
}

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

/** How far a symbol smears on a wheel at speed, as a share of its height, and in how many steps. */
const SMEAR = { reach: 0.34, steps: 7 };

/** The same symbol on a wheel that turns too fast to see it clearly. */
export function paintBlurredCell(
    ctx: CanvasRenderingContext2D,
    symbol: SlotSymbol,
    width: number,
    height: number,
): void {
    ctx.fillStyle = Theme.color.signFace;
    ctx.fillRect(0, 0, width, height);
    for (let step = 0; step < SMEAR.steps; step++) {
        const shift = (step / (SMEAR.steps - 1) - 0.5) * 2 * SMEAR.reach * height;
        ctx.globalAlpha = 1.35 / SMEAR.steps;
        paintSymbol(ctx, symbol, width / 2, height / 2 + shift, Math.min(width, height) * 0.92);
    }
    ctx.globalAlpha = 1;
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
    machine: MechanicalSlot,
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

/** The counter that shows the bet, in red light. */
export function paintMeter(ctx: CanvasRenderingContext2D, width: number, height: number, amount: string): void {
    ctx.fillStyle = "#170405";
    ctx.fillRect(0, 0, width, height);
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillStyle = Theme.color.mustard;
    fitText(ctx, "BET", width * 0.05, height / 2, width * 0.27, height * 0.42);
    ctx.textAlign = "right";
    ctx.fillStyle = "#FF5A45";
    ctx.shadowColor = "#FF2A1A";
    ctx.shadowBlur = height * 0.22;
    fitText(ctx, amount, width * 0.94, height / 2, width * 0.56, height * 0.78);
    ctx.shadowBlur = 0;
}

/** The reels' resting place before anyone has played: the best symbols a player could hope for. */
export function openingStops({ reels }: MechanicalSlot): number[] {
    // The strips start with their best symbol, so this puts it on the middle row.
    return reels.map((strip) => strip.length - 1);
}

/** The still front in one picture: the upright front, with the top and the lip of the console below it. In metres. */
export const STILL_FRONT = {
    width: CABINET.width,
    height: CABINET.top - CABINET.bottom,
    console: CONSOLE_LENGTH,
    lip: CONSOLE.front - CONSOLE.lip,
};

/**
 * Paints the whole front for a machine that nobody sits at. It puts everything where the real cabinet has it, so that
 * one can take the other's place unnoticed.
 */
export function paintCabinetFront(
    ctx: CanvasRenderingContext2D,
    pixelsPerMetre: number,
    machine: MechanicalSlot,
    color: string,
): void {
    const { height: frontHeight, console: consoleLength, lip } = STILL_FRONT;
    /** @param top Down from the top of the picture, in metres. */
    const at = (
        left: number,
        top: number,
        { width, height }: Pick<FrontPanel, "width" | "height">,
        paint: (width: number, height: number) => void,
    ): void => {
        ctx.save();
        ctx.translate(left * pixelsPerMetre, top * pixelsPerMetre);
        ctx.beginPath();
        ctx.rect(0, 0, width * pixelsPerMetre, height * pixelsPerMetre);
        ctx.clip();
        paint(width * pixelsPerMetre, height * pixelsPerMetre);
        ctx.restore();
    };
    const inside = (panel: FrontPanel, paint: (width: number, height: number) => void): void =>
        at(CABINET.width / 2 + panel.x - panel.width / 2, CABINET.top - panel.y - panel.height / 2, panel, paint);
    const picture = (panel: FrontPanel, paint: PaintPanel): void =>
        inside(panel, (width, height) => paint(ctx, width, height, machine));
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, CABINET.width * pixelsPerMetre, (frontHeight + consoleLength + lip) * pixelsPerMetre);
    picture(MARQUEE, paintMarquee);
    picture(PAY_GLASS, paintPayGlass);
    SIDE_PANELS.forEach((panel, side) => picture(panel, PAINT_SIDES[side]));
    picture(BELLY, paintBelly);
    inside(MESSAGE_STRIP, (width, height) => paintMessage(ctx, width, height, "", false));
    inside(BET_METER, (width, height) => paintMeter(ctx, width, height, "0"));

    at(0, frontHeight, { width: CONSOLE.width, height: consoleLength }, (width, height) => {
        paintConsole(ctx, width, height, machine);
        for (let button = 0; button < PUSH_BUTTON.count; button++) {
            ctx.save();
            ctx.translate(width / 2 + buttonTop(button).x * pixelsPerMetre, height / 2);
            const size = 2 * PUSH_BUTTON.radius * pixelsPerMetre;
            ctx.beginPath();
            ctx.arc(0, 0, size / 2, 0, Math.PI * 2);
            ctx.clip();
            paintButton(ctx, button, size);
            ctx.restore();
        }
    });
    at((CABINET.width - LIP.width) / 2, frontHeight + (lip - LIP.height) / 2, LIP, (width, height) =>
        paintLip(ctx, width, height, machine),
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
