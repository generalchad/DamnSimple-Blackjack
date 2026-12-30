import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { RoomLook, RoomStyle, SignEmblem } from "../../casino/floor/CasinoMap";
import type { FloorLayout, FloorRoom } from "../../casino/floor/FloorLayout";
import { paintStarburst } from "../../ui/Motifs";
import { Theme } from "../../ui/Theme";
import { createSeededRandom } from "../components/SeededRandom";
import { dressCar } from "./ElevatorCar";
import type { FloorKit } from "./FloorKit";
import type { SignLetters } from "./SignLettering";

type Context = CanvasRenderingContext2D;

/** One repeat of a picture is this many pixels across. Every picture must meet itself at the edges. */
export const STYLE_PIXELS = 512;
const SIZE = STYLE_PIXELS;

/** A picture that covers a floor or the lower part of the walls. */
export interface Covering {
    readonly paint: (ctx: Context) => void;
    /** How much of the room one repeat covers, in metres. */
    readonly metres: number;
}

/** How rooms from one place are fitted out. Their colours come from each room's own look. */
interface StyleDesign {
    /** Null for the casino's own carpet. */
    readonly floor: Covering | null;
    /** The lower part of the walls. Null for the casino's walnut. */
    readonly panelling: Covering | null;
    /** The mouldings along the walls. Null for brass, with a lit tube at the top. */
    readonly moulding: string | null;
    readonly paintCeiling: (ctx: Context, look: RoomLook) => void;
    /** The board of the signs to it, behind the words. */
    readonly paintSignBoard: (ctx: Context, look: RoomLook, width: number, height: number) => void;
    readonly signLetters: (look: RoomLook) => SignLetters;
    /** The walls from the rail to the top, once from below to above. Left out, they have the room's wallpaper. */
    readonly upperWalls?: Covering;
    /** Walls that mirror the room. */
    readonly isMetal?: boolean;
    /** What the pile of its carpet shines in where somebody looks along it. */
    readonly velvet?: string;
    /** Adds what no other room has, for the room's lamp to light. */
    readonly dress?: (kit: FloorKit, layout: FloorLayout, room: FloorRoom) => Mesh[];
}

/** From the floor to the rail, so that panelling fits between them once. */
const PANELLING_HEIGHT = 1.05;
const SERIF = 'Georgia, "Times New Roman", serif';

const COLORS = {
    oak: "#2E190F",
    oakLight: "#5A3520",
    oakDark: "#170B06",
    claret: "#4A1219",
    bottleGreen: "#17382B",
    gold: "#C79A46",
    cream: "#EFE2C4",
    terracotta: "#B5532F",
    indigo: "#22336B",
    peacock: "#0F6C72",
    marigold: "#F0A024",
    pine: "#A66E3C",
    pineLight: "#C08A52",
    pineDark: "#6B4120",
    flannel: "#9C2A24",
    rush: "#B9B27A",
    rushDark: "#A29A62",
    cedar: "#3A2419",
    ink: "#1A1412",
    cloth: "#1E2F52",
    paper: "#F4EEDC",
    leaf: "#2F6B3C",
    stone: "#9A9488",
};

function fill(ctx: Context, color: string): void {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, SIZE, SIZE);
}

/** Thin lines along a board, a little different from one to the next. */
function paintGrain(ctx: Context, x: number, y: number, width: number, height: number, color: string): void {
    const random = createSeededRandom(Math.round(x * 31 + y * 17 + 7));
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, width, height);
    ctx.clip();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    const isUpright = height > width;
    for (let line = 0; line < (isUpright ? width : height) / 9; line++) {
        const across = random() * (isUpright ? width : height);
        const sway = (random() - 0.5) * 8;
        ctx.globalAlpha = 0.15 + random() * 0.35;
        ctx.beginPath();
        if (isUpright) {
            ctx.moveTo(x + across, y);
            ctx.quadraticCurveTo(x + across + sway, y + height / 2, x + across, y + height);
        } else {
            ctx.moveTo(x, y + across);
            ctx.quadraticCurveTo(x + width / 2, y + across + sway, x + width, y + across);
        }
        ctx.stroke();
    }
    ctx.restore();
}

/** A pub's worn tartan carpet: claret and bottle green with gold threads. */
function paintTartan(ctx: Context): void {
    fill(ctx, COLORS.claret);
    const bands: [number, number, string, number][] = [
        [30, 110, COLORS.bottleGreen, 0.75],
        [286, 110, COLORS.bottleGreen, 0.75],
        [166, 22, COLORS.ink, 0.6],
        [212, 22, COLORS.ink, 0.6],
        [80, 8, COLORS.gold, 0.7],
        [336, 8, COLORS.gold, 0.7],
        [198, 6, COLORS.cream, 0.55],
        [454, 6, COLORS.cream, 0.55],
    ];
    for (const [start, width, color, strength] of bands) {
        ctx.fillStyle = color;
        ctx.globalAlpha = strength;
        ctx.fillRect(start, 0, width, SIZE);
        // The threads that cross lie half over and half under.
        ctx.globalAlpha = strength * 0.7;
        ctx.fillRect(0, start, SIZE, width);
    }
    ctx.globalAlpha = 0.12;
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 2;
    for (let start = -SIZE; start < SIZE; start += 8) {
        ctx.beginPath();
        ctx.moveTo(start, 0);
        ctx.lineTo(start + SIZE, SIZE);
        ctx.stroke();
    }
    ctx.globalAlpha = 1;
}

/** Raised and fielded oak panels, dark with smoke and polish. */
function paintOakPanels(ctx: Context): void {
    fill(ctx, COLORS.oak);
    paintGrain(ctx, 0, 0, SIZE, SIZE, COLORS.oakLight);
    for (const left of [0, SIZE / 2]) {
        const [x, y, width, height] = [left + 32, 60, SIZE / 2 - 64, SIZE - 150];
        ctx.fillStyle = COLORS.oakDark;
        ctx.fillRect(x, y, width, height);
        ctx.fillStyle = COLORS.oakLight;
        ctx.fillRect(x + 10, y + 10, width - 10, height - 10);
        ctx.fillStyle = COLORS.oak;
        ctx.fillRect(x + 16, y + 16, width - 32, height - 32);
        paintGrain(ctx, x + 16, y + 16, width - 32, height - 32, COLORS.oakLight);
        ctx.strokeStyle = COLORS.oakDark;
        ctx.lineWidth = 3;
        ctx.strokeRect(x + 34, y + 34, width - 68, height - 68);
    }
    ctx.fillStyle = COLORS.oakDark;
    ctx.fillRect(0, SIZE - 46, SIZE, 6);
}

/** Yellowed plaster between dark beams, with a pressed pattern. */
function paintBeams(ctx: Context, { ceiling, ceilingMotif }: RoomLook): void {
    fill(ctx, ceiling);
    ctx.strokeStyle = ceilingMotif;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.25;
    for (let x = 32; x < SIZE; x += 64) {
        for (let y = 32; y < SIZE; y += 64) {
            ctx.beginPath();
            ctx.arc(x, y, 24, 0, Math.PI * 2);
            ctx.stroke();
            paintStarburst(ctx, x, y, 14, 5, 4, ceilingMotif);
        }
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = ceilingMotif;
    ctx.fillRect(0, 0, SIZE, 74);
    paintGrain(ctx, 0, 0, SIZE, 74, COLORS.oakLight);
}

/** Cement tiles with an eight-pointed star, as in the old houses of Rajasthan and Gujarat. */
function paintStarTiles(ctx: Context): void {
    const tile = SIZE / 4;
    for (let column = 0; column < 4; column++) {
        for (let row = 0; row < 4; row++) {
            const isDark = (column + row) % 2 === 0;
            const [x, y] = [column * tile, row * tile];
            const [ground, star] = isDark ? [COLORS.terracotta, COLORS.cream] : [COLORS.cream, COLORS.indigo];
            ctx.fillStyle = ground;
            ctx.fillRect(x, y, tile, tile);
            const [middleX, middleY] = [x + tile / 2, y + tile / 2];
            paintStarburst(ctx, middleX, middleY, 50, 34, 8, star);
            paintStarburst(ctx, middleX, middleY, 26, 11, 8, isDark ? COLORS.peacock : COLORS.marigold);
            ctx.fillStyle = COLORS.peacock;
            for (const [cornerX, cornerY] of [
                [x, y],
                [x + tile, y],
                [x, y + tile],
                [x + tile, y + tile],
            ]) {
                ctx.beginPath();
                ctx.arc(cornerX, cornerY, 13, 0, Math.PI * 2);
                ctx.save();
                ctx.clip();
                ctx.fillRect(x, y, tile, tile);
                ctx.restore();
            }
            ctx.strokeStyle = "rgba(30, 16, 10, 0.5)";
            ctx.lineWidth = 2;
            ctx.strokeRect(x, y, tile, tile);
        }
    }
}

/** A pierced stone screen over glazed peacock tiles, under a row of marigolds. */
function paintJaali(ctx: Context): void {
    fill(ctx, COLORS.peacock);
    ctx.strokeStyle = COLORS.cream;
    ctx.lineWidth = 7;
    const cell = SIZE / 4;
    for (let x = 0; x <= SIZE; x += cell) {
        for (let y = 80; y <= SIZE + cell; y += cell) {
            ctx.beginPath();
            ctx.arc(x, y, cell * 0.58, 0, Math.PI * 2);
            ctx.stroke();
            paintStarburst(ctx, x + cell / 2, y + cell / 2, 20, 9, 8, COLORS.marigold);
        }
    }
    ctx.fillStyle = COLORS.indigo;
    ctx.fillRect(0, 0, SIZE, 74);
    ctx.fillStyle = COLORS.cream;
    ctx.fillRect(0, 70, SIZE, 6);
    ctx.fillRect(0, SIZE - 22, SIZE, 22);
    for (let x = cell / 4; x < SIZE; x += cell / 2) {
        paintStarburst(ctx, x, 36, 25, 17, 12, COLORS.marigold);
        paintStarburst(ctx, x, 36, 12, 7, 8, COLORS.terracotta);
    }
}

/** A painted lotus in each square, as on the ceilings of a haveli. */
function paintLotusCeiling(ctx: Context, { ceiling, ceilingMotif }: RoomLook): void {
    fill(ctx, ceiling);
    const middle = SIZE / 2;
    ctx.save();
    ctx.translate(middle, middle);
    for (const [petals, length, width, color] of [
        [16, 200, 34, ceilingMotif],
        [12, 146, 34, COLORS.marigold],
        [8, 92, 30, COLORS.cream],
    ] as const) {
        ctx.fillStyle = color;
        for (let petal = 0; petal < petals; petal++) {
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.quadraticCurveTo(width, -length * 0.6, 0, -length);
            ctx.quadraticCurveTo(-width, -length * 0.6, 0, 0);
            ctx.fill();
            ctx.rotate((2 * Math.PI) / petals);
        }
    }
    ctx.restore();
    ctx.fillStyle = COLORS.terracotta;
    ctx.beginPath();
    ctx.arc(middle, middle, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = COLORS.marigold;
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, SIZE - 14, SIZE - 14);
}

/** Broad pine boards with staggered ends, worn pale. */
function paintPlanks(ctx: Context): void {
    const width = SIZE / 4;
    [0, 210, 90, 330].forEach((joint, index) => {
        const y = index * width;
        ctx.fillStyle = index % 2 === 0 ? COLORS.pine : COLORS.pineLight;
        ctx.fillRect(0, y, SIZE, width);
        paintGrain(ctx, 0, y, SIZE, width, COLORS.pineDark);
        ctx.fillStyle = COLORS.pineDark;
        ctx.fillRect(0, y, SIZE, 4);
        ctx.fillRect(joint + 60, y, 4, width);
        for (const nail of [joint + 46, joint + 78]) {
            ctx.fillRect(nail, y + 24, 6, 6);
            ctx.fillRect(nail, y + width - 28, 6, 6);
        }
    });
}

/** Logs laid on each other with pale chinking between them. */
export function paintLogs(ctx: Context, logs: number, wood: string, shade: string): void {
    const height = SIZE / logs;
    for (let log = 0; log < logs; log++) {
        const y = log * height;
        const round = ctx.createLinearGradient(0, y, 0, y + height);
        round.addColorStop(0, shade);
        round.addColorStop(0.35, wood);
        round.addColorStop(0.6, wood);
        round.addColorStop(1, shade);
        ctx.fillStyle = round;
        ctx.fillRect(0, y, SIZE, height);
        paintGrain(ctx, 0, y + 8, SIZE, height - 16, shade);
        ctx.fillStyle = COLORS.cream;
        ctx.globalAlpha = 0.55;
        ctx.fillRect(0, y, SIZE, 9);
        ctx.globalAlpha = 1;
    }
}

function paintRafters(ctx: Context, { ceiling, ceilingMotif }: RoomLook): void {
    fill(ctx, ceiling);
    const width = SIZE / 8;
    for (let x = 0; x < SIZE; x += width) {
        paintGrain(ctx, x, 0, width, SIZE, ceilingMotif);
        ctx.fillStyle = ceilingMotif;
        ctx.fillRect(x, 0, 3, SIZE);
    }
    ctx.fillStyle = ceilingMotif;
    ctx.fillRect(0, SIZE / 2 - 40, SIZE, 80);
    paintGrain(ctx, 0, SIZE / 2 - 40, SIZE, 80, COLORS.pineLight);
}

/** Two rush mats side by side, each bound in dark cloth along its length. */
function paintTatami(ctx: Context): void {
    for (const top of [0, SIZE / 2]) {
        ctx.fillStyle = COLORS.rush;
        ctx.fillRect(0, top, SIZE, SIZE / 2);
        ctx.fillStyle = COLORS.rushDark;
        ctx.globalAlpha = 0.45;
        for (let x = 0; x < SIZE; x += 6) {
            ctx.fillRect(x, top, 2, SIZE / 2);
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = COLORS.bottleGreen;
        ctx.fillRect(0, top, SIZE, 13);
        ctx.fillRect(0, top + SIZE / 2 - 13, SIZE, 13);
        ctx.fillStyle = COLORS.cedar;
        ctx.fillRect(0, top, 4, SIZE / 2);
    }
}

/** Dark cedar boards behind upright slats. */
function paintSlats(ctx: Context): void {
    fill(ctx, COLORS.ink);
    const gap = SIZE / 8;
    for (let x = 0; x < SIZE; x += gap) {
        ctx.fillStyle = COLORS.cedar;
        ctx.fillRect(x + 8, 0, gap - 22, SIZE);
        paintGrain(ctx, x + 8, 0, gap - 22, SIZE, COLORS.pineDark);
    }
    ctx.fillStyle = COLORS.cedar;
    ctx.fillRect(0, 0, SIZE, 36);
    ctx.fillRect(0, SIZE - 50, SIZE, 50);
}

/** Cedar boards under a light lattice. */
function paintLattice(ctx: Context, { ceiling, ceilingMotif }: RoomLook): void {
    fill(ctx, ceiling);
    for (let x = 0; x < SIZE; x += SIZE / 4) {
        paintGrain(ctx, x, 0, SIZE / 4, SIZE, ceilingMotif);
    }
    ctx.fillStyle = ceilingMotif;
    for (let line = 0; line < SIZE; line += SIZE / 4) {
        ctx.fillRect(line, 0, 13, SIZE);
        ctx.fillRect(0, line, SIZE, 13);
    }
}

function paintFlagstones(ctx: Context): void {
    fill(ctx, COLORS.leaf);
    const random = createSeededRandom(44);
    for (let column = 0; column < 4; column++) {
        for (let row = 0; row < 4; row++) {
            ctx.fillStyle = COLORS.stone;
            ctx.globalAlpha = 0.8 + random() * 0.2;
            ctx.beginPath();
            ctx.roundRect(column * 128 + 6, row * 128 + 6, 116, 116, 14);
            ctx.fill();
        }
    }
    ctx.globalAlpha = 1;
}

function paintTrellis(ctx: Context): void {
    fill(ctx, COLORS.leaf);
    ctx.strokeStyle = COLORS.paper;
    ctx.lineWidth = 12;
    for (let start = -SIZE; start <= SIZE; start += SIZE / 4) {
        for (const lean of [1, -1]) {
            ctx.beginPath();
            ctx.moveTo(lean > 0 ? start : SIZE - start, 0);
            ctx.lineTo(lean > 0 ? start + SIZE : -start, SIZE);
            ctx.stroke();
        }
    }
}

function paintGlassRoof(ctx: Context, { ceiling, ceilingMotif }: RoomLook): void {
    fill(ctx, ceiling);
    ctx.fillStyle = ceilingMotif;
    for (let line = 0; line < SIZE; line += SIZE / 4) {
        ctx.fillRect(line, 0, 9, SIZE);
    }
    ctx.fillRect(0, 0, SIZE, 16);
}

/** Stars among lit bulbs. */
function paintStarCeiling(ctx: Context, { ceiling, ceilingMotif }: RoomLook): void {
    fill(ctx, ceiling);
    paintStarburst(ctx, SIZE / 2, SIZE / 2, SIZE * 0.2, SIZE * 0.035, 8, ceilingMotif);
    ctx.fillStyle = Theme.color.bulbLit;
    for (const [x, y] of [
        [0.25, 0.25],
        [0.75, 0.25],
        [0.25, 0.75],
        [0.75, 0.75],
    ]) {
        ctx.beginPath();
        ctx.arc(x * SIZE, y * SIZE, SIZE * 0.012, 0, Math.PI * 2);
        ctx.fill();
    }
}

/** Neon in a dark box of the room's own colours, with stars behind the words. */
function paintNeonBoard(ctx: Context, { wall, motif }: RoomLook, width: number, height: number): void {
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, width, height);
    const shade = ctx.createRadialGradient(width / 2, height / 2, height * 0.2, width / 2, height / 2, width * 0.55);
    shade.addColorStop(0, "rgba(4, 8, 14, 0.42)");
    shade.addColorStop(1, "rgba(4, 8, 14, 0.8)");
    ctx.globalAlpha = 0.6;
    for (const [x, y, radius] of [
        [0.27, 0.24, 46],
        [0.42, 0.82, 34],
        [0.58, 0.2, 30],
        [0.72, 0.76, 48],
    ]) {
        paintStarburst(ctx, width * x, height * y, radius, radius * 0.2, 8, motif);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, width, height);
}

/** Gold leaf on a painted board, as it hangs over a pub's door. */
function paintPubBoard(ctx: Context, _look: RoomLook, width: number, height: number): void {
    ctx.fillStyle = COLORS.bottleGreen;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = COLORS.gold;
    for (const [inset, line] of [
        [14, 9],
        [32, 3],
    ]) {
        ctx.lineWidth = line;
        ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
    }
}

/** A scalloped arch with a string of marigolds. */
function paintArchBoard(ctx: Context, _look: RoomLook, width: number, height: number): void {
    ctx.fillStyle = COLORS.terracotta;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = COLORS.indigo;
    ctx.beginPath();
    ctx.moveTo(30, height - 18);
    ctx.lineTo(30, 80);
    const scallops = 9;
    const step = (width - 60) / scallops;
    for (let scallop = 0; scallop < scallops; scallop++) {
        const left = 30 + scallop * step;
        ctx.quadraticCurveTo(left + step / 2, 0, left + step, scallop === scallops - 1 ? 80 : 50);
    }
    ctx.lineTo(width - 30, height - 18);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = COLORS.cream;
    ctx.lineWidth = 6;
    ctx.stroke();
    for (let x = 48; x < width - 30; x += 33) {
        paintStarburst(ctx, x, height - 18, 14, 9, 10, COLORS.marigold);
    }
}

/** A split log. */
function paintPlankBoard(ctx: Context, _look: RoomLook, width: number, height: number): void {
    ctx.fillStyle = COLORS.pineLight;
    ctx.fillRect(0, 0, width, height);
    paintGrain(ctx, 0, 0, width, height, COLORS.pineDark);
    ctx.fillStyle = COLORS.pineDark;
    ctx.fillRect(0, 0, width, 14);
    ctx.fillRect(0, height - 14, width, 14);
}

/** A split indigo curtain, as it hangs in the door of a tea house. */
function paintNoren(ctx: Context, _look: RoomLook, width: number, height: number): void {
    ctx.fillStyle = COLORS.cedar;
    ctx.fillRect(0, 0, width, height);
    const panels = 5;
    const panelWidth = width / panels;
    for (let panel = 0; panel < panels; panel++) {
        ctx.fillStyle = COLORS.cloth;
        ctx.fillRect(panel * panelWidth + 3, 20, panelWidth - 6, height - 26);
    }
}

function paintEnamelBoard(ctx: Context, _look: RoomLook, width: number, height: number): void {
    ctx.fillStyle = COLORS.paper;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = COLORS.leaf;
    ctx.lineWidth = 16;
    ctx.strokeRect(14, 14, width - 28, height - 28);
}

/** Letters painted on a board, with a lamp behind them. */
function painted(font: SignLetters["font"], color: string, unlit: string): StyleDesign["signLetters"] {
    return ({ neon }) => ({ font, lit: color, unlit, glow: neon });
}

/** Signs of these rooms are in upright capitals, and of the others in a flowing hand. */
const UPRIGHT: readonly SignEmblem[] = ["reels", "dice", "pool"];

function neonLetters({ neon, emblem }: RoomLook): SignLetters {
    const isCapitals = UPRIGHT.includes(emblem);
    const family = isCapitals ? Theme.displayFontFamily : Theme.signFontFamily;
    return {
        font: (size) => `${isCapitals ? size * 0.72 : size}px ${family}`,
        isCapitals,
        lit: Theme.color.signFace,
        unlit: `${neon}80`,
        glow: neon,
        isTube: true,
    };
}

const BRASS = { light: "#E2B45C", plain: "#C08F3C", dark: "#7C5520", line: "#4A300E", gleam: "#FFE7AE" };

/** Brass that was brushed upright, a little lighter in the middle. */
function paintBrushedBrass(ctx: Context, x: number, y: number, width: number, height: number): void {
    const metal = ctx.createLinearGradient(x, 0, x + width, 0);
    metal.addColorStop(0, BRASS.plain);
    metal.addColorStop(0.5, BRASS.light);
    metal.addColorStop(1, BRASS.plain);
    ctx.fillStyle = metal;
    ctx.fillRect(x, y, width, height);
    const random = createSeededRandom(17);
    for (let hair = 0; hair < width; hair++) {
        ctx.globalAlpha = 0.03 + random() * 0.07;
        ctx.fillStyle = random() < 0.5 ? BRASS.gleam : BRASS.dark;
        ctx.fillRect(x + random() * width, y, 1, height);
    }
    ctx.globalAlpha = 1;
}

/** An edge that stands out: light at the top left, and dark at the bottom right. */
function paintRaisedFrame(ctx: Context, x: number, y: number, width: number, height: number, thick: number): void {
    ctx.fillStyle = BRASS.gleam;
    ctx.fillRect(x, y, width, thick);
    ctx.fillRect(x, y, thick, height);
    ctx.fillStyle = BRASS.line;
    ctx.fillRect(x, y + height - thick, width, thick);
    ctx.fillRect(x + width - thick, y, thick, height);
}

/** One panel of the car's walls, framed, with a tall starburst cut into it as on the doors. */
function paintBrassPanel(ctx: Context): void {
    paintBrushedBrass(ctx, 0, 0, SIZE, SIZE);
    // Panels meet in a dark seam.
    ctx.fillStyle = BRASS.line;
    ctx.fillRect(0, 0, 4, SIZE);
    ctx.fillRect(SIZE - 4, 0, 4, SIZE);
    // The picture is stretched to the height of the wall, so what goes across has to be thinner.
    paintRaisedFrame(ctx, 34, 20, SIZE - 68, SIZE - 40, 5);
    paintRaisedFrame(ctx, 52, 30, SIZE - 104, SIZE - 60, 3);
    ctx.save();
    ctx.translate(SIZE / 2, SIZE / 2);
    ctx.scale(1, 0.62);
    for (const [color, shift] of [
        [BRASS.gleam, 2],
        [BRASS.dark, 0],
    ] as const) {
        ctx.save();
        ctx.translate(shift, shift);
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.75;
        for (let ray = 0; ray < 16; ray++) {
            const length = [250, 96, 150, 96][ray % 4] * (ray % 8 === 0 ? 1 : 0.8);
            ctx.beginPath();
            ctx.moveTo(-7, -14);
            ctx.lineTo(0, -length);
            ctx.lineTo(7, -14);
            ctx.closePath();
            ctx.fill();
            ctx.rotate(Math.PI / 8);
        }
        ctx.restore();
    }
    ctx.fillStyle = BRASS.light;
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}

/** Upright rods of brass, side by side, between two smooth bands. */
function paintReeding(ctx: Context): void {
    const rod = SIZE / 16;
    for (let left = 0; left < SIZE; left += rod) {
        const round = ctx.createLinearGradient(left, 0, left + rod, 0);
        round.addColorStop(0, BRASS.line);
        round.addColorStop(0.3, BRASS.light);
        round.addColorStop(0.42, BRASS.gleam);
        round.addColorStop(0.6, BRASS.plain);
        round.addColorStop(1, BRASS.line);
        ctx.fillStyle = round;
        ctx.fillRect(left, 0, rod, SIZE);
    }
    for (const [top, height] of [
        [0, 34],
        [SIZE - 74, 74],
    ]) {
        ctx.fillStyle = BRASS.plain;
        ctx.fillRect(0, top, SIZE, height);
        ctx.fillStyle = BRASS.gleam;
        ctx.fillRect(0, top, SIZE, 3);
        ctx.fillStyle = BRASS.line;
        ctx.fillRect(0, top + height - 3, SIZE, 3);
    }
}

/** Deep red pile, brushed this way and that, with stars pressed into it. */
function paintVelvet(ctx: Context): void {
    fill(ctx, "#6A0C18");
    const random = createSeededRandom(29);
    for (let spot = 0; spot < 900; spot++) {
        const [x, y, size] = [random() * SIZE, random() * SIZE, 6 + random() * 22];
        ctx.globalAlpha = 0.05 + random() * 0.07;
        ctx.fillStyle = random() < 0.5 ? "#9E1C2C" : "#3C050C";
        // Drawn again past each edge, so that the picture meets itself.
        for (const [right, down] of [
            [0, 0],
            [-SIZE, 0],
            [0, -SIZE],
            [-SIZE, -SIZE],
        ]) {
            ctx.beginPath();
            ctx.ellipse(x + right + size, y + down + size, size, size * 0.45, 0.6, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    ctx.globalAlpha = 0.3;
    const cell = SIZE / 2;
    for (const [column, row] of [
        [0, 0],
        [1, 1],
    ]) {
        paintStarburst(ctx, (column + 0.5) * cell, (row + 0.5) * cell, 92, 18, 8, "#9E1C2C");
    }
    ctx.globalAlpha = 1;
}

export const ROOM_STYLES: Readonly<Record<RoomStyle, StyleDesign>> = {
    googie: {
        floor: null,
        panelling: null,
        moulding: null,
        paintCeiling: paintStarCeiling,
        paintSignBoard: paintNeonBoard,
        signLetters: neonLetters,
    },
    "british-pub": {
        floor: { paint: paintTartan, metres: 1.5 },
        panelling: { paint: paintOakPanels, metres: PANELLING_HEIGHT },
        moulding: COLORS.oakLight,
        paintCeiling: paintBeams,
        paintSignBoard: paintPubBoard,
        signLetters: painted((size) => `bold small-caps ${size}px ${SERIF}`, "#FFE9B0", "#8A6A36"),
    },
    "indian-court": {
        floor: { paint: paintStarTiles, metres: 1.6 },
        panelling: { paint: paintJaali, metres: PANELLING_HEIGHT },
        moulding: COLORS.marigold,
        paintCeiling: paintLotusCeiling,
        paintSignBoard: paintArchBoard,
        signLetters: painted((size) => `italic bold ${size}px ${SERIF}`, "#FFE6B8", "#8C7A9A"),
    },
    "log-cabin": {
        floor: { paint: paintPlanks, metres: 1.2 },
        panelling: { paint: (ctx) => paintLogs(ctx, 3, COLORS.pine, COLORS.pineDark), metres: PANELLING_HEIGHT },
        moulding: COLORS.flannel,
        paintCeiling: paintRafters,
        paintSignBoard: paintPlankBoard,
        signLetters: painted((size) => `bold ${size}px ${SERIF}`, "#FFF3D6", COLORS.oak),
    },
    "tea-house": {
        floor: { paint: paintTatami, metres: 1.8 },
        panelling: { paint: paintSlats, metres: PANELLING_HEIGHT },
        moulding: COLORS.cedar,
        paintCeiling: paintLattice,
        paintSignBoard: paintNoren,
        signLetters: painted((size) => `${size}px ${SERIF}`, COLORS.paper, "#7F8AA6"),
    },
    garden: {
        floor: { paint: paintFlagstones, metres: 2.4 },
        panelling: { paint: paintTrellis, metres: PANELLING_HEIGHT },
        moulding: COLORS.paper,
        paintCeiling: paintGlassRoof,
        paintSignBoard: paintEnamelBoard,
        signLetters: painted((size) => `italic bold ${size}px ${SERIF}`, COLORS.leaf, "#A9BFA6"),
    },
    elevator: {
        floor: { paint: paintVelvet, metres: 1.6 },
        panelling: { paint: paintReeding, metres: PANELLING_HEIGHT },
        moulding: null,
        paintCeiling: (ctx, { ceiling }) => fill(ctx, ceiling),
        paintSignBoard: paintNeonBoard,
        signLetters: neonLetters,
        upperWalls: { paint: paintBrassPanel, metres: 1 },
        isMetal: true,
        velvet: "#C4283C",
        dress: dressCar,
    },
};
