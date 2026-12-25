import type { BaccaratBet } from "../../games/baccarat/rules/BaccaratBets";
import type { Side } from "../../games/baccarat/rules/Coup";
import type { FeltZone } from "../components/FeltZoneLayout";

/**
 * Where everything lies on a Baccarat table, in scene units from the middle of the felt: +X is the player's left,
 * and -Z is toward the dealer.
 */

/** A flat rectangle on the felt, by its middle. */
export interface FeltArea {
    readonly x: number;
    readonly z: number;
    readonly width: number;
    readonly depth: number;
}

const SIDE_ROW = { z: -0.17, depth: 1, labelDepth: 0.36 };
const MAIN_ROW = { z: 1.27, depth: 1.64, labelDepth: 0.62 };

export const BACCARAT_ZONES: readonly (FeltZone & { readonly id: BaccaratBet })[] = [
    { id: "playerPair", x: 2.7, width: 2.2, ...SIDE_ROW },
    { id: "tie", x: 0, width: 3, ...SIDE_ROW },
    { id: "bankerPair", x: -2.7, width: 2.2, ...SIDE_ROW },
    { id: "player", x: 1.95, width: 3.7, ...MAIN_ROW },
    { id: "banker", x: -1.95, width: 3.7, ...MAIN_ROW },
];

/** The strip that says what is happening. */
export const MESSAGE: FeltArea = { x: 0, z: -0.97, width: 4.6, depth: 0.42 };

/** The disc with each hand's total, at either end of the message. */
export const TOTALS: Readonly<Record<Side, FeltArea>> = {
    player: { x: 2.75, z: -0.97, width: 0.52, depth: 0.52 },
    banker: { x: -2.75, z: -0.97, width: 0.52, depth: 0.52 },
};

/** Where the shoe stands. */
export const SHOE = { x: -5, z: -0.4 };

const HAND_Z = -2.05;
/** The first card of each hand. The others lie to the player's right of it, and a third one lies on its side. */
const FIRST_CARD_X: Readonly<Record<Side, number>> = { player: 3.4, banker: -0.95 };
const SECOND_CARD = 1.08;
const THIRD_CARD = 2.36;

export function cardPlace(side: Side, index: number): { x: number; z: number; isSideways: boolean } {
    const along = [0, SECOND_CARD, THIRD_CARD][index];
    return { x: FIRST_CARD_X[side] - along, z: HAND_Z, isSideways: index === 2 };
}

/** The scoreboard fills down each column and then moves one column to the player's right. */
const BEAD_ROWS = 6;
const BEAD_COLUMNS = 6;
const BEAD_PITCH = 0.34;
export const BEAD_PLATE: FeltArea = {
    x: 4.97,
    z: 0,
    width: BEAD_COLUMNS * BEAD_PITCH,
    depth: BEAD_ROWS * BEAD_PITCH,
};

/** The last coups that fit on the scoreboard, each with its column and row. Whole columns make way for new ones. */
export function placeBeads<Winner>(winners: readonly Winner[]): { winner: Winner; column: number; row: number }[] {
    const columns = Math.ceil(winners.length / BEAD_ROWS);
    const hidden = Math.max(0, columns - BEAD_COLUMNS) * BEAD_ROWS;
    return winners.slice(hidden).map((winner, index) => ({
        winner,
        column: Math.floor(index / BEAD_ROWS),
        row: index % BEAD_ROWS,
    }));
}

export const BEAD_GRID = { rows: BEAD_ROWS, columns: BEAD_COLUMNS };

/** What the player sees: the felt with everything on it, and room above it for the panels at the top. */
const VIEW = { far: -3.3, near: 2.3, width: 12.9 };
/** How far above the felt the player's eyes are. Much higher, and they would be above the casino's ceiling. */
export const EYE_HEIGHT = 14.5;

/**
 * Where to look straight down from and how wide, so that the view fills the screen above the buttons.
 * @param coveredShare How much of the screen's height the buttons cover, from the bottom.
 */
export function frameTable(aspect: number, coveredShare: number): { fieldOfView: number; z: number } {
    const seenDepth = Math.max((VIEW.near - VIEW.far) / (1 - coveredShare), VIEW.width / aspect);
    return {
        fieldOfView: 2 * Math.atan(seenDepth / 2 / EYE_HEIGHT),
        z: (VIEW.near + VIEW.far) / 2 + (coveredShare / 2) * seenDepth,
    };
}
