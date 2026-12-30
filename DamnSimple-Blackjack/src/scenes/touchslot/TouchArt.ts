import { TOUCH_SLOT, SlotSymbol } from "../../games/slots/rules/SlotMachines";
import { SLOT_CHIPS, chipText } from "../../ui/BetChips";
import { paintStarburst } from "../../ui/Motifs";
import { paintNeon } from "../floor/NeonLights";
import { CABINET, CONSOLE, FrontPanel } from "../slots/CabinetLayout";
import { fitText, STILL_FRONT } from "../slots/CabinetArt";
import { payEntries } from "../slots/PayGlass";
import { paintSymbol } from "../slots/SymbolArt";
import { BANNER, chipSpot, METERS, PAY_TABLE, REELS, SCREEN, SPIN_BUTTON, TOUCH_CHIPS, touchCell } from "./TouchLayout";

type Context = CanvasRenderingContext2D;

const PINK = "#FF4FA3";
const CYAN = "#5FE3F2";
const GOLD = "#FFD35C";
const NIGHT = "#0B0A24";

/** Paints inside one part of the screen, with its upper left corner at the origin. */
function inside(ctx: Context, scale: number, panel: FrontPanel, paint: (width: number, height: number) => void): void {
    ctx.save();
    ctx.translate(
        (panel.x - panel.width / 2 - SCREEN.x + SCREEN.width / 2) * scale,
        (SCREEN.y + SCREEN.height / 2 - panel.y - panel.height / 2) * scale,
    );
    paint(panel.width * scale, panel.height * scale);
    ctx.restore();
}

/** Everything on the screen that stays as it is. */
export function paintTouchScreen(ctx: Context, scale: number): void {
    const [width, height] = [SCREEN.width * scale, SCREEN.height * scale];
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, "#1A0F45");
    sky.addColorStop(0.45, NIGHT);
    sky.addColorStop(1, "#2A0E3F");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);
    for (let star = 0; star < 90; star++) {
        const [x, y] = [((star * 0.618) % 1) * width, ((star * 0.3247 + 0.13) % 1) * height];
        ctx.fillStyle = star % 7 === 0 ? CYAN : "rgba(255, 255, 255, 0.55)";
        ctx.beginPath();
        ctx.arc(x, y, ((star % 3) + 1) * scale * 0.0008, 0, Math.PI * 2);
        ctx.fill();
    }
    inside(ctx, scale, PAY_TABLE, (w, h) => paintPays(ctx, w, h));
    inside(ctx, scale, REELS, (w, h) => {
        const frame = 0.008 * scale;
        ctx.fillStyle = "#05051A";
        ctx.fillRect(-frame, -frame, w + 2 * frame, h + 2 * frame);
        ctx.strokeStyle = CYAN;
        ctx.lineWidth = frame * 0.7;
        ctx.shadowColor = CYAN;
        ctx.shadowBlur = frame * 3;
        ctx.strokeRect(-frame / 2, -frame / 2, w + frame, h + frame);
    });
    for (let chip = 0; chip < TOUCH_CHIPS.count; chip++) {
        paintChip(ctx, scale, chip);
    }
}

function paintPays(ctx: Context, width: number, height: number): void {
    ctx.fillStyle = "rgba(12, 10, 40, 0.8)";
    ctx.beginPath();
    ctx.roundRect(0, 0, width, height, height * 0.06);
    ctx.fill();
    ctx.strokeStyle = PINK;
    ctx.lineWidth = height * 0.012;
    ctx.stroke();
    const entries = payEntries(TOUCH_SLOT);
    const columns = 3;
    const rows = Math.ceil(entries.length / columns);
    const cell = { width: (width * 0.97) / columns, height: (height * 0.78) / rows };
    ctx.textBaseline = "middle";
    entries.forEach(({ symbols, pays }, index) => {
        const left = width * 0.015 + Math.floor(index / rows) * cell.width;
        const top = height * 0.03 + (index % rows) * cell.height;
        const size = cell.height * 0.92;
        paintSymbol(ctx, symbols[0], left + size * 0.6, top + cell.height / 2, size);
        const line = cell.height / (pays.length + 0.25);
        pays.forEach(({ count, multiple }, place) => {
            const y = top + cell.height * 0.05 + (place + 0.5) * line;
            ctx.textAlign = "left";
            ctx.fillStyle = "#C9C4F0";
            fitText(ctx, `${count} ×`, left + size * 1.35, y, cell.width * 0.2, line * 0.82);
            ctx.textAlign = "right";
            ctx.fillStyle = place === 0 ? GOLD : "#FFFFFF";
            fitText(ctx, String(multiple), left + cell.width * 0.93, y, cell.width * 0.35, line * 0.9);
        });
    });
    const { freeSpins, lines } = TOUCH_SLOT;
    const least = Math.min(...Object.keys(freeSpins?.awards ?? {}).map(Number));
    ctx.textAlign = "center";
    ctx.fillStyle = CYAN;
    const small = [
        `${lines.length} lines, times your bet per line`,
        "Wild is any symbol but the moon",
        `${least} moons anywhere win ${freeSpins?.awards[least]} free spins that pay ×${freeSpins?.multiplier}, and pay times your whole bet`,
    ];
    [`${small[0]}  •  ${small[1]}`, small[2]].forEach((text, line) =>
        fitText(ctx, text, width / 2, height * (0.855 + line * 0.085), width * 0.95, height * 0.076),
    );
}

function paintChip(ctx: Context, scale: number, chip: number): void {
    const { x, y } = chipSpot(chip).at;
    const radius = TOUCH_CHIPS.radius * scale;
    const denomination = chip < SLOT_CHIPS.length ? SLOT_CHIPS[chip] : null;
    ctx.save();
    ctx.translate((x - SCREEN.x + SCREEN.width / 2) * scale, (SCREEN.y + SCREEN.height / 2 - y) * scale);
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = denomination?.face ?? "#3A1030";
    ctx.shadowColor = denomination === null ? PINK : GOLD;
    ctx.shadowBlur = radius * 0.45;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = denomination?.trim ?? PINK;
    ctx.lineWidth = radius * 0.2;
    ctx.setLineDash(denomination === null ? [] : [radius * 0.35, radius * 0.363]);
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.84, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = denomination?.label ?? "#FFFFFF";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const text = denomination === null ? "CLEAR" : chipText(denomination);
    fitText(ctx, text, 0, 0, radius * (denomination === null ? 1.35 : 1.15), radius * 0.9);
    ctx.restore();
}

/** The top of the screen: the name of the machine, or how many free spins are left. */
export function paintBanner(
    ctx: Context,
    width: number,
    height: number,
    freeSpins: { left: number; won: string } | null,
): void {
    ctx.clearRect(0, 0, width, height);
    if (freeSpins === null) {
        paintName(ctx, width, height);
        return;
    }
    const glow = ctx.createLinearGradient(0, 0, width, 0);
    glow.addColorStop(0, "rgba(255, 79, 163, 0)");
    glow.addColorStop(0.5, "rgba(255, 79, 163, 0.55)");
    glow.addColorStop(1, "rgba(255, 79, 163, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = GOLD;
    ctx.shadowColor = PINK;
    ctx.shadowBlur = height * 0.12;
    const { left, won } = freeSpins;
    const words = left === 1 ? "1 free spin left" : left === 0 ? "Last free spin" : `${left} free spins left`;
    fitText(ctx, words, width / 2, height * 0.36, width * 0.92, height * 0.46);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#FFFFFF";
    fitText(ctx, `Won so far: ${won}`, width / 2, height * 0.78, width * 0.8, height * 0.25);
}

/** The words and counters between the reels and the chips. */
export function paintMeters(
    ctx: Context,
    width: number,
    height: number,
    { bet, win, message }: { bet: string; win: string; message: string },
): void {
    ctx.fillStyle = "#05051A";
    ctx.fillRect(0, 0, width, height);
    ctx.textBaseline = "middle";
    const counter = (label: string, amount: string, left: number, color: string): void => {
        ctx.textAlign = "left";
        ctx.fillStyle = "#A9A3DB";
        fitText(ctx, label, left, height / 2, width * 0.07, height * 0.5);
        ctx.fillStyle = color;
        fitText(ctx, amount, left + width * 0.08, height / 2, width * 0.15, height * 0.78);
    };
    counter("BET", bet, width * 0.02, CYAN);
    counter("WIN", win, width * 0.75, GOLD);
    ctx.textAlign = "center";
    ctx.fillStyle = "#FFFFFF";
    fitText(ctx, message, width * 0.5, height / 2, width * 0.46, height * 0.62);
}

const CELL_GLOW: Partial<Record<SlotSymbol, string>> = { wild: PINK, moon: GOLD };

/** One symbol on the reels, on dark glass. */
export function paintTouchCell(ctx: Context, symbol: SlotSymbol, width: number, height: number): void {
    const glass = ctx.createLinearGradient(0, 0, 0, height);
    glass.addColorStop(0, "#1C2150");
    glass.addColorStop(0.5, "#2D3577");
    glass.addColorStop(1, "#161A42");
    ctx.fillStyle = glass;
    ctx.fillRect(0, 0, width, height);
    const color = CELL_GLOW[symbol] ?? "#8FA2FF";
    const light = ctx.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, height * 0.62);
    light.addColorStop(0, `${color}88`);
    light.addColorStop(1, `${color}00`);
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "rgba(5, 5, 26, 0.7)";
    ctx.fillRect(0, 0, width * 0.015, height);
    ctx.fillRect(width * 0.985, 0, width * 0.015, height);
    paintSymbol(ctx, symbol, width / 2, height / 2, Math.min(width, height) * 0.88);
}

/** Each line has a colour of its own, taken in turn. */
const LINE_COLORS = [GOLD, CYAN, PINK, "#8CF26B", "#FF8A3D", "#C79BFF"];

/** Draws one winning line over the reels, from edge to edge. */
export function paintTouchLine(
    ctx: Context,
    width: number,
    height: number,
    line: number,
    rows: readonly number[],
): void {
    const scale = width / REELS.width;
    const at = (reel: number, row: number): [number, number] => {
        const { x, y } = touchCell(reel, row, rows.length, TOUCH_SLOT.rows);
        return [width / 2 + (x - REELS.x) * scale, height / 2 - (y - REELS.y) * scale];
    };
    ctx.strokeStyle = LINE_COLORS[line % LINE_COLORS.length];
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = width * 0.02;
    ctx.lineWidth = width * 0.009;
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(0, at(0, rows[0])[1]);
    rows.forEach((row, reel) => ctx.lineTo(...at(reel, row)));
    ctx.lineTo(width, at(rows.length - 1, rows[rows.length - 1])[1]);
    ctx.stroke();
    ctx.shadowBlur = 0;
}

/** Large words in front of the reels, with an amount under them. */
export function paintSplash(ctx: Context, width: number, height: number, title: string, amount: string): void {
    ctx.clearRect(0, 0, width, height);
    const shade = ctx.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, width / 2);
    shade.addColorStop(0, "rgba(8, 4, 34, 0.95)");
    shade.addColorStop(0.7, "rgba(8, 4, 34, 0.8)");
    shade.addColorStop(1, "rgba(8, 4, 34, 0)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, width, height);
    paintStarburst(ctx, width / 2, height * 0.4, width * 0.46, width * 0.1, 16, "rgba(255, 79, 163, 0.35)");
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = PINK;
    ctx.shadowBlur = height * 0.05;
    ctx.fillStyle = GOLD;
    fitText(ctx, title, width / 2, height * 0.36, width * 0.86, height * 0.34);
    ctx.fillStyle = "#FFFFFF";
    fitText(ctx, amount, width / 2, height * 0.68, width * 0.8, height * 0.28);
    ctx.shadowBlur = 0;
}

export function paintCoin(ctx: Context, size: number): void {
    const half = size / 2;
    ctx.clearRect(0, 0, size, size);
    for (const [share, color] of [
        [0.96, "#B9791B"],
        [0.84, GOLD],
        [0.62, "#E9A52E"],
    ] as const) {
        ctx.beginPath();
        ctx.arc(half, half, half * share, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
    }
    paintStarburst(ctx, half, half, half * 0.5, half * 0.2, 5, "#FFF3C4");
}

/** The one real button. */
export function paintSpinButton(ctx: Context, width: number, height: number): void {
    const light = ctx.createRadialGradient(width / 2, height * 0.4, 0, width / 2, height / 2, width * 0.55);
    light.addColorStop(0, "#FFF0C2");
    light.addColorStop(0.5, GOLD);
    light.addColorStop(1, "#E07A1F");
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#5A1030";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    fitText(ctx, "SPIN", width / 2, height * 0.52, width * 0.75, height * 0.66);
}

function paintPlate(ctx: Context, width: number, height: number): void {
    const plate = ctx.createLinearGradient(0, 0, 0, height);
    plate.addColorStop(0, "#15122E");
    plate.addColorStop(1, "#2B2552");
    ctx.fillStyle = plate;
    ctx.fillRect(0, 0, width, height);
}

/** The top of the console, with a dark place for the button. */
export function paintTouchConsole(ctx: Context, width: number, height: number): void {
    paintPlate(ctx, width, height);
    const scale = width / CONSOLE.width;
    const [wide, deep] = [(SPIN_BUTTON.width + 0.016) * scale, (SPIN_BUTTON.depth + 0.016) * scale];
    ctx.fillStyle = "#05051A";
    ctx.strokeStyle = CYAN;
    ctx.lineWidth = 0.003 * scale;
    ctx.beginPath();
    ctx.roundRect((width - wide) / 2, (height - deep) / 2, wide, deep, deep * 0.2);
    ctx.fill();
    ctx.stroke();
}

/** The picture under the console. */
export function paintTouchBelly(ctx: Context, width: number, height: number): void {
    paintPlate(ctx, width, height);
    paintStarburst(ctx, width / 2, height / 2, height * 0.46, height * 0.12, 12, "#3B2F78");
    paintSymbol(ctx, "planet", width / 2, height / 2, height * 0.62);
}

/** Where the picture under the console is. */
export const TOUCH_BELLY: FrontPanel = { x: 0, y: 0.4, width: 0.6, height: 0.4 };

/** The whole front in one picture, for a machine that nobody sits at. */
export function paintTouchFront(ctx: Context, scale: number, color: string): void {
    const { width, height, console: consoleLength, lip } = STILL_FRONT;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, width * scale, (height + consoleLength + lip) * scale);
    const at = (panel: FrontPanel, paint: (wide: number, high: number) => void): void => {
        ctx.save();
        ctx.translate(
            (CABINET.width / 2 + panel.x - panel.width / 2) * scale,
            (CABINET.top - panel.y - panel.height / 2) * scale,
        );
        ctx.beginPath();
        ctx.rect(0, 0, panel.width * scale, panel.height * scale);
        ctx.clip();
        paint(panel.width * scale, panel.height * scale);
        ctx.restore();
    };
    at(SCREEN, () => paintTouchScreen(ctx, scale));
    at(BANNER, (wide, high) => paintName(ctx, wide, high));
    at(METERS, (wide, high) => paintMeters(ctx, wide, high, { bet: "0", win: "0", message: "" }));
    const { reels, rows } = TOUCH_SLOT;
    const [wide, high] = [REELS.width / reels.length, REELS.height / rows];
    openingTouchStops().forEach((stop, reel) => {
        for (let row = 0; row < rows; row++) {
            const symbol = reels[reel][(stop + row) % reels[reel].length];
            at({ ...touchCell(reel, row, reels.length, rows), width: wide, height: high }, (w, h) =>
                paintTouchCell(ctx, symbol, w, h),
            );
        }
    });
    at(TOUCH_BELLY, (w, h) => paintTouchBelly(ctx, w, h));
    ctx.save();
    ctx.translate(0, height * scale);
    paintTouchConsole(ctx, width * scale, consoleLength * scale);
    const button = { width: SPIN_BUTTON.width * scale, height: SPIN_BUTTON.depth * scale };
    ctx.translate((width * scale - button.width) / 2, (consoleLength * scale - button.height) / 2);
    ctx.beginPath();
    ctx.rect(0, 0, button.width, button.height);
    ctx.clip();
    paintSpinButton(ctx, button.width, button.height);
    ctx.restore();
}

function paintName(ctx: Context, width: number, height: number): void {
    paintNeon(ctx, TOUCH_SLOT.name, PINK, {
        x: width / 2,
        y: height * 0.52,
        maxWidth: width * 0.62,
        size: height * 0.62,
    });
    paintSymbol(ctx, "planet", width * 0.1, height / 2, height * 0.72);
    paintSymbol(ctx, "moon", width * 0.9, height / 2, height * 0.66);
}

/** What the reels show before anybody has played: a different good symbol on each. */
export function openingTouchStops(): number[] {
    const wanted: readonly SlotSymbol[] = ["rocket", "wild", "moon", "wild", "saucer"];
    return TOUCH_SLOT.reels.map((strip, reel) => (strip.indexOf(wanted[reel]) + strip.length - 1) % strip.length);
}
