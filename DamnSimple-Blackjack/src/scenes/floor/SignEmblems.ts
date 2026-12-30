import type { SignEmblem } from "../../casino/floor/CasinoMap";
import { paintStarburst } from "../../ui/Motifs";
import { Theme } from "../../ui/Theme";

type Context = CanvasRenderingContext2D;
/** Draws around the middle of a square that reaches `REACH` each way. */
type Painter = (ctx: Context) => void;

/** How far a cut-out may reach from its middle, in pixels, with its lit edge still inside its picture. */
const REACH = 220;
const EDGE = 9;
const TURN = Math.PI * 2;

const INK = "#1A1210";
const RED = "#D8232F";
const PAPER = "#FFFBF0";
const GOLD = "#F2B632";
const GOLD_DARK = "#A86E12";
const WOOD = "#B9793F";
const WOOD_DARK = "#6E3F1D";
const LEAF = "#3E9A46";
const LEAF_DARK = "#20632C";

function circle(ctx: Context, x: number, y: number, radius: number, fill: string | CanvasGradient): void {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TURN);
    ctx.fill();
}

function ring(ctx: Context, x: number, y: number, radius: number, line: number, color: string): void {
    ctx.strokeStyle = color;
    ctx.lineWidth = line;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TURN);
    ctx.stroke();
}

function box(ctx: Context, x: number, y: number, width: number, height: number, round: number, fill: string): void {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, round);
    ctx.fill();
}

/** A closed shape through points, with straight sides. */
function shape(ctx: Context, points: readonly (readonly [number, number])[], fill: string): void {
    ctx.fillStyle = fill;
    ctx.beginPath();
    points.forEach(([x, y]) => ctx.lineTo(x, y));
    ctx.closePath();
    ctx.fill();
}

/** Draws something moved and turned. */
function placed(ctx: Context, x: number, y: number, turn: number, paint: Painter, scale = 1): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.scale(scale, scale);
    paint(ctx);
    ctx.restore();
}

/** A ball lit from the top left. */
function ball(ctx: Context, x: number, y: number, radius: number, color: string, dark: string): void {
    const light = ctx.createRadialGradient(x - radius * 0.35, y - radius * 0.4, radius * 0.1, x, y, radius);
    light.addColorStop(0, "#FFFFFF");
    light.addColorStop(0.22, color);
    light.addColorStop(1, dark);
    circle(ctx, x, y, radius, light);
}

function write(ctx: Context, text: string, x: number, y: number, size: number, color: string): void {
    ctx.font = `${size}px ${Theme.displayFontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
}

type Suit = "heart" | "spade" | "diamond" | "club";

/** One suit's mark around (0, 0), `size` high. The letters of a font could come out as little pictures instead. */
function suit(ctx: Context, kind: Suit, x: number, y: number, size: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 100, size / 100);
    ctx.fillStyle = kind === "heart" || kind === "diamond" ? RED : INK;
    ctx.beginPath();
    if (kind === "diamond") {
        ctx.moveTo(0, -50);
        ctx.quadraticCurveTo(14, -20, 38, 0);
        ctx.quadraticCurveTo(14, 20, 0, 50);
        ctx.quadraticCurveTo(-14, 20, -38, 0);
        ctx.quadraticCurveTo(-14, -20, 0, -50);
    } else if (kind === "club") {
        for (const [cx, cy] of [
            [0, -24],
            [-24, 10],
            [24, 10],
        ]) {
            ctx.moveTo(cx + 23, cy);
            ctx.arc(cx, cy, 23, 0, TURN);
        }
        ctx.rect(-10, -14, 20, 30);
    } else {
        // A spade is a heart on its head, on a foot.
        const up = kind === "heart" ? 1 : -1;
        const middle = kind === "heart" ? 0 : -8;
        ctx.moveTo(0, middle + 46 * up);
        ctx.bezierCurveTo(-70, middle, -44, middle - 62 * up, 0, middle - 22 * up);
        ctx.bezierCurveTo(44, middle - 62 * up, 70, middle, 0, middle + 46 * up);
    }
    if (kind === "spade" || kind === "club") {
        ctx.moveTo(-5, 10);
        ctx.quadraticCurveTo(-4, 38, -20, 48);
        ctx.lineTo(20, 48);
        ctx.quadraticCurveTo(4, 38, 5, 10);
    }
    ctx.fill();
    ctx.restore();
}

/** A playing card, 240 wide and 340 high. */
function card(rank: string, kind: Suit): Painter {
    return (ctx) => {
        box(ctx, -120, -170, 240, 340, 26, "#8E8676");
        box(ctx, -117, -168, 234, 334, 24, PAPER);
        const color = kind === "heart" || kind === "diamond" ? RED : INK;
        for (const turn of [0, Math.PI]) {
            placed(ctx, 0, 0, turn, () => {
                write(ctx, rank, -82, -124, 66, color);
                suit(ctx, kind, -82, -68, 46);
            });
        }
        suit(ctx, kind, 14, 2, 150);
    };
}

function chip(color: string): Painter {
    return (ctx) => {
        circle(ctx, 0, 0, 78, INK);
        circle(ctx, 0, 0, 75, color);
        ctx.strokeStyle = PAPER;
        ctx.lineWidth = 20;
        for (let mark = 0; mark < 6; mark++) {
            ctx.beginPath();
            ctx.arc(0, 0, 65, (mark / 6) * TURN - 0.2, (mark / 6) * TURN + 0.2);
            ctx.stroke();
        }
        ring(ctx, 0, 0, 47, 5, PAPER);
        paintStarburst(ctx, 0, 0, 34, 14, 8, GOLD);
    };
}

/** A die seen from a corner: its top, its left side and its right side, each with its own pips. */
function die(color: string, pipColor: string): Painter {
    const size = 128;
    const [across, down] = [size * 0.866, size * 0.5];
    const faces = [
        { axes: [across, -down, -across, -down], from: [0, 0], shade: 0, pips: [[0.5, 0.5]] },
        {
            axes: [-across, -down, 0, size],
            from: [0, 0],
            shade: 0.16,
            pips: [
                [0.25, 0.25],
                [0.25, 0.75],
                [0.5, 0.5],
                [0.75, 0.25],
                [0.75, 0.75],
            ],
        },
        {
            axes: [across, -down, 0, size],
            from: [0, 0],
            shade: 0.32,
            pips: [
                [0.27, 0.27],
                [0.5, 0.5],
                [0.73, 0.73],
            ],
        },
    ] as const;
    return (ctx) => {
        for (const { axes, from, shade, pips } of faces) {
            ctx.save();
            ctx.transform(axes[0] / 100, axes[1] / 100, axes[2] / 100, axes[3] / 100, from[0], from[1]);
            box(ctx, 0, 0, 100, 100, 0, color);
            box(ctx, 0, 0, 100, 100, 0, `rgba(0, 0, 0, ${shade})`);
            pips.forEach(([x, y]) => circle(ctx, x * 100, y * 100, 11, pipColor));
            ctx.restore();
        }
        ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
        ctx.lineWidth = 5;
        for (const [x, y] of [
            [across, -down],
            [-across, -down],
            [0, size],
        ]) {
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(x, y);
            ctx.stroke();
        }
    };
}

const rouletteWheel: Painter = (ctx) => {
    circle(ctx, 0, 0, 205, WOOD_DARK);
    circle(ctx, 0, 0, 192, WOOD);
    circle(ctx, 0, 0, 172, GOLD);
    const pockets = 26;
    for (let pocket = 0; pocket < pockets; pocket++) {
        ctx.fillStyle = pocket === 0 ? "#1F8A45" : pocket % 2 === 0 ? INK : RED;
        ctx.beginPath();
        ctx.arc(0, 0, 166, (pocket / pockets) * TURN, ((pocket + 0.92) / pockets) * TURN);
        ctx.arc(0, 0, 112, ((pocket + 0.92) / pockets) * TURN, (pocket / pockets) * TURN, true);
        ctx.fill();
    }
    circle(ctx, 0, 0, 106, WOOD_DARK);
    for (let arm = 0; arm < 4; arm++) {
        placed(ctx, 0, 0, (arm / 4) * TURN + 0.4, () => {
            box(ctx, -7, -84, 14, 84, 6, GOLD);
            ball(ctx, 0, -84, 15, GOLD, GOLD_DARK);
        });
    }
    ball(ctx, 0, 0, 34, GOLD, GOLD_DARK);
    ball(ctx, 96, -100, 17, PAPER, "#A9A294");
};

/** Three reels that stopped on sevens, in a chrome case with a handle. */
const reels: Painter = (ctx) => {
    box(ctx, 158, -118, 16, 150, 8, "#C9CED6");
    ball(ctx, 166, -130, 34, RED, "#6A0710");
    box(ctx, 130, 10, 50, 44, 10, "#7F8794");
    ctx.fillStyle = "#C9CED6";
    ctx.beginPath();
    ctx.roundRect(-205, -150, 345, 310, [120, 120, 30, 30]);
    ctx.fill();
    ctx.fillStyle = "#A21A6A";
    ctx.beginPath();
    ctx.roundRect(-190, -136, 315, 282, [108, 108, 20, 20]);
    ctx.fill();
    paintStarburst(ctx, -32, -92, 36, 13, 8, GOLD);
    for (let reel = 0; reel < 3; reel++) {
        const left = -176 + reel * 98;
        box(ctx, left, -46, 92, 140, 10, PAPER);
        write(ctx, "7", left + 46, 28, 120, RED);
        box(ctx, left, -46, 92, 16, 8, "rgba(0, 0, 0, 0.28)");
        box(ctx, left, 78, 92, 16, 8, "rgba(0, 0, 0, 0.28)");
    }
    box(ctx, -120, 112, 176, 20, 10, GOLD);
};

/** Coins that spill out of a heap, with cherries on top. */
const jackpot: Painter = (ctx) => {
    ctx.strokeStyle = LEAF_DARK;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(-70, -80);
    ctx.quadraticCurveTo(-40, -180, 50, -200);
    ctx.quadraticCurveTo(50, -130, 62, -60);
    ctx.stroke();
    placed(ctx, 92, -176, 0.5, () => {
        ctx.fillStyle = LEAF;
        ctx.beginPath();
        ctx.ellipse(0, 0, 58, 24, 0, 0, TURN);
        ctx.fill();
    });
    ball(ctx, -78, -48, 66, "#E8203A", "#75040F");
    ball(ctx, 64, -26, 66, "#E8203A", "#75040F");
    for (const [x, y] of [
        [-150, 120],
        [150, 116],
        [-52, 92],
        [58, 88],
        [-100, 160],
        [100, 162],
        [0, 146],
    ]) {
        circle(ctx, x, y, 56, GOLD_DARK);
        circle(ctx, x, y - 4, 52, GOLD);
        ring(ctx, x, y - 4, 40, 5, GOLD_DARK);
        write(ctx, "$", x, y, 58, GOLD_DARK);
    }
};

const royalFlush: Painter = (ctx) => {
    ["10", "J", "Q", "K", "A"].forEach((rank, index) => {
        const turn = (index - 2) * 0.27;
        placed(ctx, Math.sin(turn) * 205, 160 - Math.cos(turn) * 180, turn, card(rank, "spade"), 0.68);
    });
};

const chipStack: Painter = (ctx) => {
    for (const [x, count, color] of [
        [-96, 4, "#1F6FBF"],
        [96, 6, "#1F8A45"],
        [0, 8, RED],
    ] as const) {
        for (let level = 0; level < count; level++) {
            const top = 168 - level * 34 - (x === 0 ? 0 : 20);
            box(ctx, x - 86, top - 17, 172, 33, 9, INK);
            box(ctx, x - 84, top - 16, 168, 30, 8, color);
            for (const mark of [-60, -14, 32]) {
                box(ctx, x + mark, top - 16, 28, 30, 2, PAPER);
            }
        }
    }
    placed(ctx, 0, -138, 0.25, chip(RED), 0.95);
};

const serviceBell: Painter = (ctx) => {
    box(ctx, -190, 104, 380, 46, 22, WOOD_DARK);
    box(ctx, -170, 82, 340, 32, 14, GOLD_DARK);
    const brass = ctx.createLinearGradient(-160, -80, 160, 90);
    brass.addColorStop(0, "#FFF0B8");
    brass.addColorStop(0.45, GOLD);
    brass.addColorStop(1, GOLD_DARK);
    ctx.fillStyle = brass;
    ctx.beginPath();
    ctx.arc(0, 84, 156, Math.PI, TURN);
    ctx.closePath();
    ctx.fill();
    box(ctx, -12, -104, 24, 44, 6, GOLD_DARK);
    ball(ctx, 0, -112, 28, GOLD, GOLD_DARK);
    ctx.strokeStyle = PAPER;
    ctx.lineWidth = 13;
    ctx.lineCap = "round";
    for (const turn of [-0.95, -0.55, 0.55, 0.95]) {
        ctx.beginPath();
        ctx.moveTo(Math.sin(turn) * 190, 84 - Math.cos(turn) * 190 - 20);
        ctx.lineTo(Math.sin(turn) * 235, 84 - Math.cos(turn) * 235 - 20);
        ctx.stroke();
    }
};

const roomKey: Painter = (ctx) => {
    placed(ctx, 34, -10, 0.55, () => {
        ring(ctx, 0, -120, 56, 26, GOLD);
        box(ctx, -14, -66, 28, 240, 8, GOLD);
        for (const [y, width] of [
            [92, 62],
            [136, 76],
        ]) {
            box(ctx, 4, y, width, 26, 6, GOLD);
        }
    });
    placed(ctx, -66, 56, -0.2, () => {
        shape(
            ctx,
            [
                [0, -150],
                [84, -60],
                [84, 120],
                [-84, 120],
                [-84, -60],
            ],
            RED,
        );
        circle(ctx, 0, -98, 16, INK);
        write(ctx, "109", 0, 34, 82, PAPER);
    });
};

const dartboard: Painter = (ctx) => {
    circle(ctx, 0, 0, 212, INK);
    const slices = 20;
    for (let slice = 0; slice < slices; slice++) {
        const [from, to] = [((slice - 0.5) / slices) * TURN, ((slice + 0.5) / slices) * TURN];
        const isDark = slice % 2 === 0;
        for (const [radius, color] of [
            [182, isDark ? RED : LEAF],
            [166, isDark ? INK : "#EBD9AE"],
            [112, isDark ? RED : LEAF],
            [98, isDark ? INK : "#EBD9AE"],
        ] as const) {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.arc(0, 0, radius, from, to);
            ctx.fill();
        }
    }
    circle(ctx, 0, 0, 32, LEAF);
    circle(ctx, 0, 0, 16, RED);
    placed(ctx, 0, 0, 0.75, () => {
        box(ctx, -5, -70, 10, 74, 3, "#D9DEE6");
        box(ctx, -11, -138, 22, 76, 8, GOLD);
        shape(
            ctx,
            [
                [0, -128],
                [44, -166],
                [44, -226],
                [0, -196],
                [-44, -226],
                [-44, -166],
            ],
            PAPER,
        );
    });
};

const pint: Painter = (ctx) => {
    const glass = (top: number, bottom: number, inset: number, fill: string): void =>
        shape(
            ctx,
            [
                [-118 + inset, top],
                [118 - inset, top],
                [90 - inset, bottom],
                [-90 + inset, bottom],
            ],
            fill,
        );
    glass(-150, 210, 0, "#DCE8EA");
    glass(-110, 192, 12, "#B5540F");
    shape(
        ctx,
        [
            [-92, -90],
            [-52, -90],
            [-44, 180],
            [-70, 180],
        ],
        "#E98A24",
    );
    for (const [x, y, radius] of [
        [-88, -140, 40],
        [-34, -162, 48],
        [32, -158, 50],
        [90, -138, 38],
        [104, -100, 24],
    ]) {
        circle(ctx, x, y, radius, "#FFF6DF");
    }
    box(ctx, -112, -146, 224, 56, 22, "#FFF6DF");
};

const eightBall: Painter = (ctx) => {
    ball(ctx, 0, 0, 205, "#3A3A44", "#050507");
    circle(ctx, 0, -8, 94, PAPER);
    write(ctx, "8", 0, 0, 150, INK);
};

/** Two cues across each other, behind three balls. */
const cuesAndBalls: Painter = (ctx) => {
    for (const turn of [-0.7, 0.7]) {
        placed(ctx, 0, 0, turn, () => {
            shape(
                ctx,
                [
                    [-8, -215],
                    [8, -215],
                    [17, 215],
                    [-17, 215],
                ],
                "#E5B878",
            );
            box(ctx, -8, -215, 16, 18, 4, "#2E7FC4");
            shape(
                ctx,
                [
                    [-12, 70],
                    [12, 70],
                    [18, 215],
                    [-18, 215],
                ],
                WOOD_DARK,
            );
            box(ctx, -15, 70, 30, 14, 2, PAPER);
        });
    }
    for (const [x, y, color, dark, text] of [
        [0, -58, "#F5BE1E", "#8A5E00", "1"],
        [-74, 66, "#2B62C8", "#0B2357", "2"],
        [74, 66, "#E23A2C", "#6E0D06", "3"],
    ] as const) {
        ball(ctx, x, y, 72, color, dark);
        circle(ctx, x, y, 32, PAPER);
        write(ctx, text, x, y + 3, 46, INK);
    }
};

const lantern: Painter = (ctx) => {
    box(ctx, -6, -215, 12, 50, 4, INK);
    const glow = ctx.createRadialGradient(0, 0, 20, 0, 0, 170);
    glow.addColorStop(0, "#FFE9A8");
    glow.addColorStop(0.45, "#F4643A");
    glow.addColorStop(1, "#B01F1C");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.ellipse(0, 0, 150, 158, 0, 0, TURN);
    ctx.fill();
    ctx.strokeStyle = "rgba(90, 10, 10, 0.5)";
    ctx.lineWidth = 5;
    for (const y of [-105, -63, -21, 21, 63, 105]) {
        const half = 150 * Math.sqrt(1 - (y / 158) ** 2);
        ctx.beginPath();
        ctx.moveTo(-half, y);
        ctx.quadraticCurveTo(0, y + 16, half, y);
        ctx.stroke();
    }
    box(ctx, -80, -172, 160, 30, 6, INK);
    box(ctx, -80, 144, 160, 28, 6, INK);
    for (const x of [-26, 0, 26]) {
        box(ctx, x - 5, 172, 10, 42, 3, GOLD);
    }
    // A plum blossom.
    for (let petal = 0; petal < 5; petal++) {
        const turn = (petal / 5) * TURN - Math.PI / 2;
        circle(ctx, Math.cos(turn) * 38, Math.sin(turn) * 38, 30, PAPER);
    }
    circle(ctx, 0, 0, 17, GOLD);
};

const teapot: Painter = (ctx) => {
    ctx.strokeStyle = WOOD_DARK;
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.arc(-10, -46, 122, Math.PI * 1.06, Math.PI * 1.94);
    ctx.stroke();
    shape(
        ctx,
        [
            [90, 70],
            [196, -62],
            [218, -44],
            [130, 120],
        ],
        "#24506E",
    );
    const glaze = ctx.createRadialGradient(-60, 0, 10, -10, 50, 170);
    glaze.addColorStop(0, "#7FB4CC");
    glaze.addColorStop(0.4, "#2F6E92");
    glaze.addColorStop(1, "#173A52");
    ctx.fillStyle = glaze;
    ctx.beginPath();
    ctx.ellipse(-10, 62, 152, 112, 0, 0, TURN);
    ctx.fill();
    box(ctx, -86, -56, 152, 28, 12, "#173A52");
    ball(ctx, -10, -72, 22, GOLD, GOLD_DARK);
    // Waves around its belly.
    ctx.strokeStyle = PAPER;
    ctx.lineWidth = 7;
    for (const x of [-104, -42, 20, 82]) {
        for (const radius of [30, 17]) {
            ctx.beginPath();
            ctx.arc(x, 100, radius, Math.PI, TURN);
            ctx.stroke();
        }
    }
};

const carromBoard: Painter = (ctx) => {
    placed(ctx, 0, 0, 0.16, () => {
        box(ctx, -186, -186, 372, 372, 18, WOOD_DARK);
        box(ctx, -156, -156, 312, 312, 6, "#F0CF92");
        for (const [x, y] of [
            [-1, -1],
            [1, -1],
            [-1, 1],
            [1, 1],
        ]) {
            circle(ctx, x * 134, y * 134, 23, INK);
        }
        ctx.strokeStyle = RED;
        ctx.lineWidth = 5;
        ctx.strokeRect(-104, -104, 208, 208);
        ring(ctx, 0, 0, 66, 5, INK);
        paintStarburst(ctx, 0, 0, 62, 26, 8, RED);
        for (let man = 0; man < 6; man++) {
            const turn = (man / 6) * TURN;
            circle(ctx, Math.cos(turn) * 42, Math.sin(turn) * 42, 20, man % 2 === 0 ? INK : PAPER);
        }
        circle(ctx, 0, 0, 20, "#C3122E");
    });
};

const striker: Painter = (ctx) => {
    ball(ctx, 0, 0, 200, "#FFE2A0", "#C98B2C");
    circle(ctx, 0, 0, 160, PAPER);
    ring(ctx, 0, 0, 160, 8, "#8C2F4B");
    ring(ctx, 0, 0, 138, 5, GOLD_DARK);
    for (let petal = 0; petal < 12; petal++) {
        placed(ctx, 0, 0, (petal / 12) * TURN, () => {
            ctx.fillStyle = petal % 2 === 0 ? "#8C2F4B" : "#0F6C72";
            ctx.beginPath();
            ctx.ellipse(0, -84, 18, 44, 0, 0, TURN);
            ctx.fill();
        });
    }
    circle(ctx, 0, 0, 40, "#F0A024");
    circle(ctx, 0, 0, 18, "#8C2F4B");
};

const crokinoleBoard: Painter = (ctx) => {
    const corners = Array.from({ length: 8 }, (_, corner) => {
        const turn = ((corner + 0.5) / 8) * TURN;
        return [Math.cos(turn) * 218, Math.sin(turn) * 218] as const;
    });
    shape(ctx, corners, WOOD_DARK);
    circle(ctx, 0, 0, 186, "#E9BD7C");
    ring(ctx, 0, 0, 184, 5, INK);
    ring(ctx, 0, 0, 122, 5, INK);
    ring(ctx, 0, 0, 62, 5, INK);
    for (let peg = 0; peg < 8; peg++) {
        const turn = ((peg + 0.5) / 8) * TURN;
        circle(ctx, Math.cos(turn) * 62, Math.sin(turn) * 62, 9, "#7E8792");
    }
    circle(ctx, 0, 0, 24, INK);
    for (const [x, y, color] of [
        [-104, -62, RED],
        [62, -112, INK],
        [116, 58, RED],
        [-48, 120, INK],
    ] as const) {
        circle(ctx, x, y + 4, 31, WOOD_DARK);
        circle(ctx, x, y, 30, color);
        ring(ctx, x, y, 17, 4, "rgba(255, 255, 255, 0.45)");
    }
};

const pines: Painter = (ctx) => {
    for (const [x, foot, scale] of [
        [-104, 190, 0.78],
        [104, 190, 0.7],
        [0, 205, 1.05],
    ]) {
        placed(
            ctx,
            x,
            foot,
            0,
            () => {
                box(ctx, -16, -60, 32, 60, 2, WOOD_DARK);
                [118, 96, 72].forEach((half, tier) => {
                    const bottom = -44 - tier * 92;
                    shape(
                        ctx,
                        [
                            [-half, bottom],
                            [half, bottom],
                            [0, bottom - 160],
                        ],
                        tier % 2 === 0 ? "#1F6B3A" : "#2C8449",
                    );
                    // Snow lies on the tip of each tier.
                    shape(
                        ctx,
                        [
                            [-half * 0.32, bottom - 109],
                            [0, bottom - 160],
                            [half * 0.32, bottom - 109],
                            [half * 0.1, bottom - 122],
                            [-half * 0.1, bottom - 104],
                        ],
                        PAPER,
                    );
                });
            },
            scale,
        );
    }
};

const boules: Painter = (ctx) => {
    ball(ctx, -84, -36, 112, "#C7CED8", "#4B535F");
    ball(ctx, 78, 62, 122, "#D9B77A", "#6C4717");
    for (const [x, y, radius, color] of [
        [-84, -36, 112, "#6B7480"],
        [78, 62, 122, "#8A6126"],
    ] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 6;
        for (const squeeze of [0.35, 0.62]) {
            ctx.beginPath();
            ctx.ellipse(x, y, radius * 0.97, radius * squeeze * 0.6, 0.5, 0, TURN);
            ctx.stroke();
        }
    }
    ball(ctx, -78, 146, 46, "#F0632E", "#8C2505");
};

const sunflower: Painter = (ctx) => {
    box(ctx, -11, 60, 22, 158, 8, LEAF_DARK);
    for (const side of [-1, 1]) {
        placed(ctx, side * 72, 150, side * 0.55, () => {
            ctx.fillStyle = LEAF;
            ctx.beginPath();
            ctx.ellipse(0, 0, 32, 68, side * 0.6, 0, TURN);
            ctx.fill();
        });
    }
    for (const [count, length, color] of [
        [14, 168, "#E08A12"],
        [14, 150, "#FFC928"],
    ] as const) {
        for (let petal = 0; petal < count; petal++) {
            placed(ctx, 0, -44, ((petal + (length === 150 ? 0.5 : 0)) / count) * TURN, () => {
                ctx.fillStyle = color;
                ctx.beginPath();
                ctx.ellipse(0, -length * 0.62, 27, length * 0.42, 0, 0, TURN);
                ctx.fill();
            });
        }
    }
    circle(ctx, 0, -44, 72, WOOD_DARK);
    circle(ctx, 0, -44, 52, "#4A260F");
};

/** A star with long and short rays, as over any motel of the fifties. */
function star(color: string, middle: string): Painter {
    return (ctx) => {
        paintStarburst(ctx, 0, 0, 214, 44, 4, color);
        placed(ctx, 0, 0, Math.PI / 4, () => paintStarburst(ctx, 0, 0, 142, 40, 4, middle));
        circle(ctx, 0, 0, 52, color);
        circle(ctx, 0, 0, 30, PAPER);
    };
}

/** A brass arrow in a ring, such as the ones that lit up over the doors of old elevators. */
function floorArrow(turn: number, color: string): Painter {
    return (ctx) => {
        const brass = ctx.createLinearGradient(-200, -200, 200, 200);
        brass.addColorStop(0, "#FFF0B8");
        brass.addColorStop(0.5, GOLD);
        brass.addColorStop(1, GOLD_DARK);
        circle(ctx, 0, 0, 205, brass);
        circle(ctx, 0, 0, 172, "#241708");
        ring(ctx, 0, 0, 158, 6, GOLD);
        placed(ctx, 0, 0, turn, () => {
            const arrow = [
                [0, -122],
                [96, -8],
                [40, -8],
                [40, 112],
                [-40, 112],
                [-40, -8],
                [-96, -8],
            ] as const;
            shape(ctx, arrow, color);
        });
    };
}

const EMBLEMS: Readonly<Record<SignEmblem, readonly [left: Painter, right: Painter]>> = {
    stars: [star(GOLD, "#EF5A3C"), star("#3FE0D0", GOLD)],
    elevator: [floorArrow(0, "#FFE08A"), floorArrow(Math.PI, "#FF7A5A")],
    cards: [
        (ctx) => placed(ctx, 0, 0, -0.2, card("A", "spade"), 1.15),
        (ctx) => placed(ctx, 0, 0, 0.2, card("K", "heart"), 1.15),
    ],
    reels: [reels, jackpot],
    poker: [royalFlush, chipStack],
    dice: [
        (ctx) => {
            placed(ctx, -62, -58, -0.25, die(RED, PAPER));
            placed(ctx, 82, 84, 0.3, die(PAPER, INK), 0.86);
        },
        rouletteWheel,
    ],
    concierge: [serviceBell, roomKey],
    darts: [dartboard, pint],
    pool: [eightBall, cuesAndBalls],
    tea: [lantern, teapot],
    carrom: [carromBoard, striker],
    crokinole: [crokinoleBoard, pines],
    garden: [boules, sunflower],
};

/**
 * Paints one of a sign's two cut-outs into a square, with a lit edge all round it in the room's neon colour.
 * @param size The square's side in pixels.
 */
export function paintEmblem(ctx: Context, emblem: SignEmblem, side: 0 | 1, neon: string, size: number): void {
    const picture = document.createElement("canvas");
    picture.width = size;
    picture.height = size;
    const inner = picture.getContext("2d");
    if (inner === null) {
        return;
    }
    const scale = size / 2 / (REACH + EDGE * 3);
    inner.translate(size / 2, size / 2);
    inner.scale(scale, scale);
    EMBLEMS[emblem][side](inner);

    const outline = document.createElement("canvas");
    outline.width = size;
    outline.height = size;
    const edge = outline.getContext("2d");
    if (edge === null) {
        return;
    }
    for (let step = 0; step < 24; step++) {
        const turn = (step / 24) * TURN;
        edge.drawImage(picture, Math.cos(turn) * EDGE * scale, Math.sin(turn) * EDGE * scale);
    }
    edge.globalCompositeOperation = "source-in";
    edge.fillStyle = neon;
    edge.fillRect(0, 0, size, size);

    ctx.save();
    ctx.shadowColor = neon;
    ctx.shadowBlur = EDGE * 1.6;
    ctx.drawImage(outline, 0, 0);
    ctx.restore();
    ctx.drawImage(picture, 0, 0);
}
