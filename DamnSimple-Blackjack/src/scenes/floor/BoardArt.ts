import { BoardArt, BoardPen, rowOf, upTo } from "./BoardPen";

const INK = "#2B1B0E";
const IVORY = "#F3E8CF";
const EBONY = "#211A17";
const RED = "#A8292C";

/** The squares of a chequered board, eight by eight. */
function chequer(pen: BoardPen, light: string, dark: string): void {
    pen.oblong(INK, 0, 0, 46, 46);
    rowOf(8, 5).forEach((y, row) =>
        rowOf(8, 5).forEach((x, column) => pen.oblong((row + column) % 2 === 0 ? light : dark, x, y, 5, 5)),
    );
}

/** Straight lines both ways, as on the boards where pieces stand on the crossings. */
function grid(pen: BoardPen, columns: readonly number[], rows: readonly number[], width = 0.15): void {
    const [left, right, top, bottom] = [columns[0], columns.at(-1)!, rows[0], rows.at(-1)!];
    columns.forEach((x) => pen.line(INK, width, [x, top], [x, bottom]));
    rows.forEach((y) => pen.line(INK, width, [left, y], [right, y]));
}

const CHESS: BoardArt = {
    width: 46,
    depth: 46,
    table: "#4A2C1C",
    paint: (pen) => {
        chequer(pen, "#EAD3A2", "#7A4B2A");
        // The last sign keeps phones from drawing a pawn as a picture.
        const pieces = [..."♜♞♝♛♚♝♞♜"];
        rowOf(8, 5).forEach((x, column) => {
            [
                { color: EBONY, edge: IVORY, back: -17.5, front: -12.5 },
                { color: IVORY, edge: EBONY, back: 17.5, front: 12.5 },
            ].forEach(({ color, edge, back, front }) => {
                pen.text(edge, 5.2, `${pieces[column]}\uFE0E`, x + 0.15, back + 0.35);
                pen.text(color, 5, `${pieces[column]}\uFE0E`, x, back + 0.2);
                pen.text(edge, 4.8, "♟\uFE0E", x + 0.15, front + 0.35);
                pen.text(color, 4.6, "♟\uFE0E", x, front + 0.2);
            });
        });
    },
};

const DRAUGHTS: BoardArt = {
    width: 46,
    depth: 46,
    table: "#5A2A20",
    paint: (pen) => {
        chequer(pen, "#E6C894", "#5B2D22");
        rowOf(8, 5).forEach((y, row) =>
            rowOf(8, 5).forEach((x, column) => {
                if ((row + column) % 2 === 1 && (row < 3 || row > 4)) {
                    const color = row < 3 ? EBONY : IVORY;
                    pen.piece(color, x, y, 2);
                    pen.piece(color, x, y, 1.2);
                }
            }),
        );
    },
};

/** How many men stand on each point at the start, counted from the far left, and whose they are. */
const BACKGAMMON_START: readonly (readonly [point: number, men: number, color: string])[] = [
    [0, 5, EBONY],
    [4, 3, IVORY],
    [6, 5, IVORY],
    [11, 2, EBONY],
    [12, 5, IVORY],
    [16, 3, EBONY],
    [18, 5, EBONY],
    [23, 2, IVORY],
];

const BACKGAMMON: BoardArt = {
    width: 56,
    depth: 44,
    table: "#3E2418",
    paint: (pen) => {
        pen.oblong("#5A3320", 0, 0, 56, 44);
        [-13.5, 13.5].forEach((x) => pen.oblong("#C9A26A", x, 0, 25, 40));
        const across = (point: number): number => ((point % 12) - 5.5) * 4 + (point % 12 < 6 ? -1.5 : 1.5);
        upTo(24).forEach((point) => {
            const [x, side] = [across(point), point < 12 ? -1 : 1];
            const color = point % 2 === (point < 12 ? 0 : 1) ? RED : "#2F4A3C";
            pen.shape(color, [x - 1.9, side * 20], [x + 1.9, side * 20], [x, side * 4]);
        });
        BACKGAMMON_START.forEach(([point, men, color]) =>
            upTo(men).forEach((man) => pen.piece(color, across(point), (point < 12 ? -1 : 1) * (18 - man * 3.3), 1.65)),
        );
    },
};

const MANCALA: BoardArt = {
    width: 62,
    depth: 20,
    table: "#7A4F2C",
    paint: (pen) => {
        pen.oblong("#A56A38", 0, 0, 62, 20);
        [-26.5, 26.5].forEach((x) => {
            pen.at(x, 0, 0, () => [-3.5, 0, 3.5].forEach((y) => pen.disc("#5E3719", 0, y, 3.3)));
        });
        rowOf(6, 7.3).forEach((x) =>
            [-4.6, 4.6].forEach((y) => {
                pen.disc("#5E3719", x, y, 3.2);
                [
                    [-1, -0.8],
                    [1, -0.7],
                    [-0.8, 1],
                    [1, 0.9],
                ].forEach(([dx, dy], seed) => pen.piece(seed % 2 === 0 ? "#D9C6A0" : "#8C9AA0", x + dx, y + dy, 0.85));
            }),
        );
    },
};

const NINE_MENS_MORRIS: BoardArt = {
    width: 40,
    depth: 40,
    table: "#54412A",
    paint: (pen) => {
        pen.oblong("#D7B47C", 0, 0, 40, 40);
        const squares = [16, 10.7, 5.4];
        squares.forEach((half) =>
            pen.line(INK, 0.4, [-half, -half], [half, -half], [half, half], [-half, half], [-half, -half]),
        );
        const ways = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
        ] as const;
        ways.forEach(([x, y]) =>
            pen.line(INK, 0.4, [x * squares[0], y * squares[0]], [x * squares[2], y * squares[2]]),
        );
        const corners = [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((y) => [x, y])).filter(([x, y]) => x !== 0 || y !== 0);
        squares.forEach((half) => corners.forEach(([x, y]) => pen.disc(INK, x * half, y * half, 0.7)));
        [
            [-16, -16],
            [0, -10.7],
            [5.4, 5.4],
            [10.7, 0],
        ].forEach(([x, y]) => pen.piece(IVORY, x, y, 1.7));
        [
            [16, -16],
            [-5.4, 0],
            [0, 16],
            [-10.7, 10.7],
        ].forEach(([x, y]) => pen.piece(EBONY, x, y, 1.7));
    },
};

const PACHISI: BoardArt = {
    width: 66,
    depth: 66,
    table: "#7B2442",
    paint: (pen) => {
        const colors = ["#E0A526", "#2F7D4F", RED, "#2B3A67"];
        pen.oblong("#EBD9AE", 0, 0, 66, 66);
        colors.forEach((color, arm) =>
            pen.at(0, 0, (arm * Math.PI) / 2, () => {
                pen.oblong(color, 0, 18.5, 12.6, 25.6);
                rowOf(3, 4).forEach((x, column) =>
                    upTo(8).forEach((step) => {
                        const y = 7.5 + step * 3.15;
                        pen.oblong(column === 1 ? "#F6E7C4" : "#FFF6DF", x, y, 3.7, 2.85);
                        if ((column === 1 && step === 7) || (column !== 1 && step === 4)) {
                            // A castle, where a piece is safe.
                            pen.line(color, 0.35, [x - 1.4, y - 1.1], [x + 1.4, y + 1.1]);
                            pen.line(color, 0.35, [x - 1.4, y + 1.1], [x + 1.4, y - 1.1]);
                        }
                    }),
                );
                pen.disc(color, 19, 19, 7);
                pen.disc("#EBD9AE", 19, 19, 5.8);
                rowOf(2, 4.4).forEach((x) => rowOf(2, 4.4).forEach((y) => pen.piece(color, 19 + x, 19 + y, 1.6)));
            }),
        );
        pen.oblong("#7B2442", 0, 0, 11.6, 11.6);
    },
};

/** A round or pointed piece with its name on it. */
function namedPiece(pen: BoardPen, name: string, color: string, x: number, y: number): void {
    pen.piece("#EED6A2", x, y, 1.9);
    pen.text(color, 2.6, name, x, y + 0.15);
}

const XIANGQI: BoardArt = {
    width: 42,
    depth: 46,
    table: "#5A1F1A",
    paint: (pen) => {
        pen.oblong("#D9AE6B", 0, 0, 42, 46);
        const [columns, rows] = [rowOf(9, 4.4), rowOf(10, 4.4)];
        grid(pen, columns, rows);
        pen.oblong("#D9AE6B", 0, 0, 34.9, 4.1);
        pen.text(INK, 3, "楚 河", -9, 0.2);
        pen.text(INK, 3, "漢 界", 9, 0.2);
        [0, 7].forEach((row) => {
            pen.line(INK, 0.15, [columns[3], rows[row]], [columns[5], rows[row + 2]]);
            pen.line(INK, 0.15, [columns[5], rows[row]], [columns[3], rows[row + 2]]);
        });
        const [black, red] = [[..."車馬象士將士象馬車"], [..."俥傌相仕帥仕相傌俥"]];
        columns.forEach((x, column) => {
            namedPiece(pen, black[column], EBONY, x, rows[0]);
            namedPiece(pen, red[column], RED, x, rows[9]);
            if (column % 2 === 0) {
                namedPiece(pen, "卒", EBONY, x, rows[3]);
                namedPiece(pen, "兵", RED, x, rows[6]);
            }
        });
        [1, 7].forEach((column) => {
            namedPiece(pen, "砲", EBONY, columns[column], rows[2]);
            namedPiece(pen, "炮", RED, columns[column], rows[7]);
        });
    },
};

const SHOGI: BoardArt = {
    width: 40,
    depth: 43,
    table: "#3B1C17",
    paint: (pen) => {
        pen.oblong("#E0B468", 0, 0, 40, 43);
        const [columns, rows] = [rowOf(9, 4), rowOf(9, 4.3)];
        grid(pen, rowOf(10, 4), rowOf(10, 4.3));
        const man = (name: string, x: number, y: number, isFar: boolean): void =>
            pen.at(x, y, isFar ? Math.PI : 0, () => {
                pen.shape(INK, [0, -1.95], [1.5, -1.3], [1.75, 1.85], [-1.75, 1.85], [-1.5, -1.3]);
                pen.shape("#F2D79B", [0, -1.75], [1.35, -1.15], [1.55, 1.7], [-1.55, 1.7], [-1.35, -1.15]);
                pen.text(INK, 2.1, name, 0, 0.35);
            });
        const back = [..."香桂銀金王金銀桂香"];
        columns.forEach((x, column) => {
            [true, false].forEach((isFar) => {
                const row = (near: number): number => rows[isFar ? near : 8 - near];
                man(back[column], x, row(0), isFar);
                man("歩", x, row(2), isFar);
                if (column === 1 || column === 7) {
                    man((column === 1) === isFar ? "飛" : "角", x, row(1), isFar);
                }
            });
        });
    },
};

/** Slate with nine beds, a halfpenny deep and a little more. */
const SHOVE_HAPENNY: BoardArt = {
    width: 36,
    depth: 60,
    table: "#4A2C1C",
    paint: (pen) => {
        pen.oblong("#6B4427", 0, 0, 36, 60);
        pen.oblong("#3C474C", 0, 0, 30, 58);
        upTo(10).forEach((line) => pen.line("#C9CDD0", 0.18, [-15, -22 + line * 3.2], [15, -22 + line * 3.2]));
        [-12, 12].forEach((x) => pen.line("#C9CDD0", 0.18, [x, -22], [x, 6.8]));
        [
            [-6, -10.8],
            [2, -4.4],
            [7, -17.2],
            [-3, 2],
            [0, 25],
        ].forEach(([x, y]) => pen.piece("#B87333", x, y, 1.3));
    },
};

export const BOARD_ART = {
    chess: CHESS,
    draughts: DRAUGHTS,
    backgammon: BACKGAMMON,
    mancala: MANCALA,
    "nine-mens-morris": NINE_MENS_MORRIS,
    pachisi: PACHISI,
    xiangqi: XIANGQI,
    shogi: SHOGI,
    "shove-hapenny": SHOVE_HAPENNY,
};
