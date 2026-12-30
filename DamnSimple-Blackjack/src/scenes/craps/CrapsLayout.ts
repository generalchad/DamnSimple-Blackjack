import type { CrapsSpot } from "../../games/craps/BetSlip";
import { POINT_NUMBERS, PointNumber } from "../../games/craps/rules/CrapsBets";
import type { FeltBounds } from "../components/FeltFraming";
import type { FeltArea, FeltZone } from "../components/FeltZoneLayout";
import type { Point } from "../figures/Space";

/**
 * Where everything lies on a Craps table, in scene units from the middle of the felt: +X is the player's left, and -Z
 * is away from the player. The bets are on the right, and the left end is where the dice land.
 */

export type CrapsZone = FeltZone & { readonly id: CrapsSpot };

const LEFT = 3.9;
const GAP = 0.06;
const NUMBER_WIDTH = 1.71;
/** The six numbers side by side are as wide as every other row. */
const FULL_WIDTH = 6 * NUMBER_WIDTH + 5 * GAP;
const SHORT_WIDTH = 3.94;
const DICE_BOX_WIDTH = 1.4;

const TRAVELLED_ROW = { z: -1.72, depth: 0.84, labelDepth: 0.27 };
const PLACE_ROW = { z: -0.76, depth: 0.96, labelDepth: 0.42 };
const COME_ROW = { z: 0.23, depth: 0.9 };
const FIELD_ROW = { z: 1.19, depth: 0.9 };
const NEAR_ROW = { z: 2.175, depth: 0.95 };

type Row = { readonly z: number; readonly depth: number; readonly labelDepth?: number };
/** A spot, its width, and how much of that its name takes. Without the last, the name is above the chips. */
type InRow<Id> = readonly [id: Id, width: number, labelWidth?: number];

/** Lays spots side by side from the player's left. */
function layRow<Id extends CrapsSpot>(left: number, row: Row, spots: readonly InRow<Id>[]): CrapsZone[] {
    let edge = left;
    return spots.map(([id, width, labelWidth]) => {
        const zone = { id, x: edge - width / 2, width, ...row, ...(labelWidth !== undefined && { labelWidth }) };
        edge -= width + GAP;
        return zone;
    });
}

/** The left edge of a number's column. The numbers run from 4 on the player's left to 10. */
function columnLeft(number: PointNumber): number {
    return LEFT - POINT_NUMBERS.indexOf(number) * (NUMBER_WIDTH + GAP);
}

const LONG_WIDTH = FULL_WIDTH - GAP - SHORT_WIDTH;
const PASS_WIDTH = LONG_WIDTH - GAP - DICE_BOX_WIDTH;
const PROPOSITION_WIDTH = (SHORT_WIDTH - GAP) / 2;

/**
 * Every spot that takes chips. A bet on Come or Don't Come that has a number lies above that number, which is also
 * where its Odds go.
 */
export const CRAPS_ZONES: readonly CrapsZone[] = [
    ...POINT_NUMBERS.flatMap((number) => {
        const half = (NUMBER_WIDTH - GAP) / 2;
        return [
            ...layRow(columnLeft(number), TRAVELLED_ROW, [
                [`come-${number}`, half],
                [`dontCome-${number}`, half],
            ]),
            ...layRow(columnLeft(number), PLACE_ROW, [[`place-${number}`, NUMBER_WIDTH]]),
        ];
    }),
    ...layRow(LEFT, COME_ROW, [
        ["come", LONG_WIDTH, 3.4],
        ["dontCome", SHORT_WIDTH, 2.5],
    ]),
    ...layRow(LEFT, FIELD_ROW, [
        ["field", LONG_WIDTH, 5],
        ["anySeven", PROPOSITION_WIDTH, 1.02],
        ["anyCraps", PROPOSITION_WIDTH, 1.02],
    ]),
    ...layRow(LEFT, NEAR_ROW, [["pass", PASS_WIDTH, 3.4]]),
    ...layRow(LEFT - LONG_WIDTH - GAP, NEAR_ROW, [["dontPass", SHORT_WIDTH, 2.5]]),
];

/** Where the dice wait for the player who stands before it, between the Pass Line and Don't Pass. */
export const DICE_BOX: FeltArea = {
    x: LEFT - PASS_WIDTH - GAP - DICE_BOX_WIDTH / 2,
    z: NEAR_ROW.z,
    width: DICE_BOX_WIDTH,
    depth: NEAR_ROW.depth,
};

/** The middle of all the betting spots, from side to side. */
export const LAYOUT_MIDDLE = LEFT - FULL_WIDTH / 2;

/** The strip that says what to do next. */
export const MESSAGE: FeltArea = { x: LAYOUT_MIDDLE, z: -2.44, width: 5.6, depth: 0.46 };

const PUCK_SIZE = 0.42;

/** Where the puck lies: on the point's own number, or beside the message on a come-out roll. */
export function puckPlace(point: PointNumber | null): FeltArea {
    const size = { width: PUCK_SIZE, depth: PUCK_SIZE };
    return point === null
        ? { x: MESSAGE.x - MESSAGE.width / 2 - 0.36, z: MESSAGE.z, ...size }
        : {
              x: columnLeft(point) - NUMBER_WIDTH + 0.28,
              z: PLACE_ROW.z - PLACE_ROW.depth / 2 + 0.25,
              ...size,
          };
}

/** Who is at an online table: beside the message, where neither chips nor any button covers them. */
export const SEATS: FeltArea = { x: MESSAGE.x + MESSAGE.width / 2 + 1.32, z: MESSAGE.z, width: 2.4, depth: 0.46 };

/** Where the dice come to rest, clear of every spot that holds chips. */
export const LANDING: FeltArea = { x: 6.2, z: 0, width: 4.3, depth: 4 };

/** What the player sees from above: everything that takes a press, with room for the panels at the top. */
export const CRAPS_VIEW: FeltBounds = { far: -2.92, near: 2.72, width: FULL_WIDTH + 0.5 };

/** What a player must see with their own eyes while they bet. */
export const CRAPS_SIGHTS: readonly Point[] = [
    ...[LEFT, LEFT - FULL_WIDTH].flatMap((x) => [
        { x, y: 0, z: TRAVELLED_ROW.z - TRAVELLED_ROW.depth / 2 },
        { x, y: 0, z: NEAR_ROW.z + NEAR_ROW.depth / 2 },
    ]),
    { x: MESSAGE.x, y: 0, z: MESSAGE.z - MESSAGE.depth },
];
