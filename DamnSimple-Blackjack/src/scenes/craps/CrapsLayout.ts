import type { CrapsSpot } from "../../games/craps/BetSlip";
import { POINT_NUMBERS, PointNumber } from "../../games/craps/rules/CrapsBets";
import type { FeltBounds } from "../components/FeltFraming";
import type { FeltArea, FeltZone } from "../components/FeltZoneLayout";

/**
 * Where everything lies on a Craps table, in scene units from the middle of the felt: +X is the player's left, and -Z
 * is away from the player. The bets are on the left, and the dice have the right side to themselves.
 */

type CrapsZone = FeltZone & { readonly id: CrapsSpot };

const LEFT = 6.85;
const GAP = 0.06;
const NUMBER_WIDTH = 1.7;

const TRAVELLED_ROW = { z: -1.975, depth: 0.85, labelDepth: 0.26 };
const PLACE_ROW = { z: -0.89, depth: 1.2, labelDepth: 0.46 };
const MIDDLE_ROW = { z: 0.32, depth: 1.1, labelDepth: 0.38 };
const NEAR_ROW = { z: 1.58, depth: 1.3, labelDepth: 0.42 };

/** Lays spots side by side from the player's left. */
function layRow<Id extends CrapsSpot>(
    left: number,
    row: { readonly z: number; readonly depth: number; readonly labelDepth: number },
    spots: readonly (readonly [Id, number])[],
): CrapsZone[] {
    let edge = left;
    return spots.map(([id, width]) => {
        const zone = { id, x: edge - width / 2, width, ...row };
        edge -= width + GAP;
        return zone;
    });
}

/** The left edge of a number's column. The numbers run from 4 on the player's left to 10. */
function columnLeft(number: PointNumber): number {
    return LEFT - POINT_NUMBERS.indexOf(number) * (NUMBER_WIDTH + GAP);
}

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
    ...layRow(LEFT, MIDDLE_ROW, [
        ["come", 4.2],
        ["dontCome", 2.3],
        ["field", 3.88],
    ]),
    ...layRow(LEFT, NEAR_ROW, [
        ["pass", 4.2],
        ["dontPass", 2.3],
        ["anySeven", 1.91],
        ["anyCraps", 1.91],
    ]),
];

/** The strip that says what to do next. */
export const MESSAGE: FeltArea = { x: 0, z: -2.9, width: 5.6, depth: 0.5 };

const PUCK_SIZE = 0.44;

/** Where the puck lies: on the point's own number, or beside the message on a come-out roll. */
export function puckPlace(point: PointNumber | null): FeltArea {
    const size = { width: PUCK_SIZE, depth: PUCK_SIZE };
    return point === null
        ? { x: MESSAGE.x + MESSAGE.width / 2 + 0.36, z: MESSAGE.z, ...size }
        : {
              x: columnLeft(point) - NUMBER_WIDTH + 0.3,
              z: PLACE_ROW.z - PLACE_ROW.depth / 2 + 0.265,
              ...size,
          };
}

/**
 * The part of the table where only dice go. Its far edge is the wall they bounce off, which stays clear of the panels
 * at the top of a phone's screen.
 */
export const LANE: FeltArea = { x: -5.375, z: 0.1, width: 3.05, depth: 4.4 };

/** Who is at an online table: at the near end of the lane, where neither the dice nor any button covers them. */
export const SEATS: FeltArea = { x: LANE.x, z: 2.02, width: 2.9, depth: 0.46 };

/** The wall at the far end of the lane, which stands on the felt. */
export const DICE_WALL = { thickness: 0.16, height: 0.55 };

/** What the player sees: the felt with everything on it, and room above it for the panels at the top. */
export const CRAPS_VIEW: FeltBounds = { far: -3.4, near: 2.35, width: 14.2 };
