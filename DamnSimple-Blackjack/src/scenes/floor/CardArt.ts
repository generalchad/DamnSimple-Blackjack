import { BoardArt, BoardPen, rowOf, upTo } from "./BoardPen";

const FELT = "#1F5B45";
const PAPER = "#F7F1E1";
const EBONY = "#211A17";
const RED = "#B3262B";
/** A quarter turn, for the four players round a table. */
const QUARTER = Math.PI / 2;

/** One playing card, face up with its rank and suit, or face down without. */
function card(pen: BoardPen, x: number, y: number, turn: number, face: string | null = null): void {
    pen.at(x, y, turn, () => {
        pen.oblong(EBONY, 0, 0, 6.5, 9);
        pen.oblong(PAPER, 0, 0, 6.3, 8.8);
        if (face === null) {
            pen.oblong(RED, 0, 0, 5.5, 8);
            pen.shape("#E9B43C", [0, -2.4], [1.6, 0], [0, 2.4], [-1.6, 0]);
        } else {
            const color = /[♥♦]/.test(face) ? RED : EBONY;
            pen.text(color, 3, face.slice(0, -1), 0, -2);
            pen.text(color, 3.8, `${face.slice(-1)}\uFE0E`, 0, 1.9);
        }
    });
}

/** The cards that a player holds, spread like a fan and with their backs up. */
function fan(pen: BoardPen, count: number, distance: number, turn: number): void {
    pen.at(0, 0, turn, () =>
        rowOf(count, 1).forEach((step) => card(pen, step * 2, distance + step * step * 0.08, step * 0.06)),
    );
}

function pips(pen: BoardPen, value: number, size: number): void {
    const half = size * 0.27;
    const spots = [
        ...(value % 2 === 1 ? [[0, 0]] : []),
        ...(value > 1
            ? [
                  [-half, -half],
                  [half, half],
              ]
            : []),
        ...(value > 3
            ? [
                  [half, -half],
                  [-half, half],
              ]
            : []),
        ...(value === 6
            ? [
                  [-half, 0],
                  [half, 0],
              ]
            : []),
    ];
    spots.forEach(([x, y]) => pen.disc(EBONY, x, y, size * 0.095));
}

function die(pen: BoardPen, value: number, x: number, y: number, turn: number, size = 2.4): void {
    pen.at(x, y, turn, () => {
        pen.oblong(EBONY, 0, 0, size + 0.2, size + 0.2);
        pen.oblong(PAPER, 0, 0, size, size);
        pips(pen, value, size);
    });
}

/** Two cards short of a trick, with a hand in front of each of four players. */
function trickTable(table: string, felt: string, trick: readonly string[]): BoardArt {
    return {
        width: 94,
        depth: 94,
        table,
        paint: (pen) => {
            pen.oblong(felt, 0, 0, 94, 94);
            upTo(4).forEach((player) => fan(pen, 9, 36, player * QUARTER));
            trick.forEach((face, player) =>
                pen.at(0, 0, player * QUARTER, () => card(pen, 1, 7, 0.08 * (player - 1), face)),
            );
        },
    };
}

const CRIBBAGE: BoardArt = {
    width: 70,
    depth: 56,
    table: "#54361F",
    paint: (pen) => {
        pen.oblong(FELT, 0, 0, 70, 56);
        pen.oblong("#8A5A33", 10, 0, 38, 9);
        [-2.8, -1.6, 1.6, 2.8].forEach((y) =>
            rowOf(30, 1.15).forEach((x, hole) => pen.disc("#2B1B0E", 10 + x + Math.floor(hole / 5) * 0.12, y, 0.28)),
        );
        [
            [4, -2.8, RED],
            [8.7, -1.6, RED],
            [1.8, 1.6, "#2B4FA0"],
            [6.4, 2.8, "#2B4FA0"],
        ].forEach(([x, y, color]) => pen.disc(String(color), Number(x), Number(y), 0.6));
        fan(pen, 4, 20, 0);
        fan(pen, 4, 20, Math.PI);
        card(pen, -23, 0, 0);
        card(pen, -23.6, -0.5, 0, "5♥");
    },
};

const GIN_RUMMY: BoardArt = {
    width: 70,
    depth: 56,
    table: "#4B1F2B",
    paint: (pen) => {
        pen.oblong("#5E2434", 0, 0, 70, 56);
        fan(pen, 10, 19, 0);
        fan(pen, 10, 19, Math.PI);
        [0, 0.3, 0.6].forEach((lift) => card(pen, -5 - lift, -lift, 0));
        card(pen, 4.6, 0.4, 0.12, "9♣");
        card(pen, 5, 0, -0.05, "Q♦");
    },
};

const DOMINOES: BoardArt = {
    width: 70,
    depth: 56,
    table: "#6B4427",
    paint: (pen) => {
        pen.oblong("#2F5D50", 0, 0, 70, 56);
        const bone = (x: number, y: number, turn: number, ends: readonly [number, number] | null): void =>
            pen.at(x, y, turn, () => {
                pen.oblong(EBONY, 0, 0, 7, 3.6);
                pen.oblong(ends === null ? "#3A2C25" : PAPER, 0, 0, 6.8, 3.4);
                if (ends !== null) {
                    pen.line(EBONY, 0.15, [0, -1.4], [0, 1.4]);
                    ends.forEach((value, end) => pen.at(end === 0 ? -1.7 : 1.7, 0, 0, () => pips(pen, value, 3.2)));
                }
            });
        const chain = [
            [2, 5],
            [5, 5],
            [5, 1],
            [1, 6],
            [6, 3],
        ] as const;
        [-17.3, -11.9, -6.5, 0.7, 7.9].forEach((x, index) => bone(x, 0, index === 1 ? QUARTER : 0, chain[index]));
        bone(13.2, 1.8, QUARTER, [3, 4]);
        [-22, 22].forEach((y) => rowOf(7, 4.2).forEach((x) => bone(x, y, QUARTER, null)));
    },
};

const SHUT_THE_BOX: BoardArt = {
    width: 40,
    depth: 30,
    table: "#3F2A1C",
    paint: (pen) => {
        pen.oblong("#6B4427", 0, 0, 40, 30);
        pen.oblong(FELT, 0, 3, 36, 20);
        rowOf(9, 3.9).forEach((x, index) => {
            const isShut = index === 2 || index === 6;
            pen.oblong(isShut ? "#4A2F1C" : "#E0B468", x, -10.5, 3.5, 6.4);
            if (!isShut) {
                pen.text(EBONY, 4, String(index + 1), x, -10.2);
            }
        });
        die(pen, 6, -4, 4, 0.4);
        die(pen, 4, 5, 6, -0.7);
    },
};

const LIARS_DICE: BoardArt = {
    width: 94,
    depth: 94,
    table: "#3A2418",
    paint: (pen) => {
        pen.oblong("#6A2A22", 0, 0, 94, 94);
        upTo(4).forEach((player) =>
            pen.at(0, 0, player * QUARTER, () => {
                pen.disc("#1F120B", 0, 32, 5.6);
                pen.disc("#8A5A33", 0, 32, 5);
                pen.disc("#6B4427", 0, 32, 3.8);
                rowOf(player + 2, 3.4).forEach((x, index) => die(pen, ((player + index * 2) % 6) + 1, x, 23, x * 0.1));
            }),
        );
    },
};

const MAHJONG: BoardArt = {
    width: 94,
    depth: 94,
    table: "#33211A",
    paint: (pen) => {
        pen.oblong("#1C6B4F", 0, 0, 94, 94);
        const tile = (x: number, y: number, face: string | null, color = EBONY): void => {
            pen.oblong(EBONY, x, y, 2.7, 3.6);
            pen.oblong(face === null ? "#2F8F6B" : PAPER, x, y, 2.5, 3.4);
            if (face !== null) {
                pen.text(color, 2.3, face, x, y + 0.1);
            }
        };
        const discards = [..."中發東南一二"];
        upTo(4).forEach((player) =>
            pen.at(0, 0, player * QUARTER, () => {
                rowOf(17, 2.7).forEach((x) => tile(x, 25, null));
                rowOf(13, 2.7).forEach((x) => tile(x, 37, null));
                rowOf(6, 2.7).forEach((x, index) =>
                    tile(x, 11.5, discards[(index + player) % 6], index % 3 === 0 ? RED : EBONY),
                );
            }),
        );
        die(pen, 5, -2, 0, 0.3);
        die(pen, 2, 2.4, 1, -0.5);
    },
};

export const CARD_ART = {
    cribbage: CRIBBAGE,
    "gin-rummy": GIN_RUMMY,
    dominoes: DOMINOES,
    "shut-the-box": SHUT_THE_BOX,
    hearts: trickTable("#4B1F2B", "#1D4F63", ["10♥", "J♥", "4♥", "A♥"]),
    spades: trickTable("#2A2320", "#22513B", ["K♠", "7♠", "2♦", "A♠"]),
    "liars-dice": LIARS_DICE,
    mahjong: MAHJONG,
};
