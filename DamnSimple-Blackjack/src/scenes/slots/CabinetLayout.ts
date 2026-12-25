import { CABINET_HEIGHT } from "../../casino/floor/FloorSurfaces";

/** An upright rectangle on the front of a cabinet, by its middle. In metres, seen by the player, from the floor up. */
export interface FrontPanel {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

const TRIM = 0.05;

/** The painted body, between the brass foot and the brass cap. */
export const CABINET = { width: 0.72, depth: 0.62, bottom: 0.12, top: CABINET_HEIGHT - TRIM };

/** The opening that the reels show through. */
export const REEL_WINDOW: FrontPanel = { x: 0, y: 1.22, width: 0.54, height: 0.46 };

/** The pictures on the frame. None of them holds anything a player must read in order to play. */
export const MARQUEE: FrontPanel = { x: 0, y: 1.63, width: 0.66, height: 0.22 };
export const SIDE_PANELS: readonly FrontPanel[] = [-1, 1].map((side) => ({
    x: side * 0.317,
    y: REEL_WINDOW.y,
    width: 0.066,
    height: REEL_WINDOW.height,
}));
export const BELLY: FrontPanel = { x: 0, y: 0.45, width: 0.6, height: 0.54 };

/** The lit strip under the reels that says how a spin went. */
export const MESSAGE_STRIP: FrontPanel = { x: 0, y: 0.91, width: 0.6, height: 0.075 };

/** The brass ledge in front of the message. */
export const DECK = { width: 0.68, bottom: 0.78, top: 0.83, depth: 0.16 };

/** Rows of bulbs above and below the marquee. */
export const BULB_ROWS = [MARQUEE.y - 0.127, MARQUEE.y + 0.127].map((y) => ({ y, width: 0.66, height: 0.026 }));

/**
 * The reels are the front of a drum. The rows that show span the window from edge to edge, so symbols near the
 * top and bottom lean away.
 */
export const DRUM_RADIUS = 0.42;

/** The angle that one symbol covers on the drum. */
export function symbolAngle(rows: number): number {
    return (2 * Math.asin(REEL_WINDOW.height / 2 / DRUM_RADIUS)) / rows;
}

/** The middle of a row, measured up from the middle of the window. */
export function rowHeight(row: number, rows: number): number {
    return DRUM_RADIUS * Math.sin(((rows - 1) / 2 - row) * symbolAngle(rows));
}

/** The middle of a reel, measured from the middle of the window. */
export function reelOffset(reel: number, reelCount: number): number {
    return ((reel + 0.5) / reelCount - 0.5) * REEL_WINDOW.width;
}

/** What a seated player sees of the cabinet: the reels with the frame round them, but not the whole machine. */
const VIEW = { bottom: 0.85, top: 1.79, width: 0.8 };
export const PLAYER_FIELD_OF_VIEW = 0.75;

export interface CabinetView {
    /** How high the camera stands. It looks straight ahead. */
    readonly eyeHeight: number;
    /** How far the camera stands from the front of the cabinet. */
    readonly distance: number;
}

/**
 * Where to look from so that the view fills the screen above the buttons.
 * @param coveredShare How much of the screen's height the buttons cover, from the bottom.
 */
export function frameCabinet(aspect: number, coveredShare: number): CabinetView {
    const seenHeight = Math.max((VIEW.top - VIEW.bottom) / (1 - coveredShare), VIEW.width / aspect);
    return {
        eyeHeight: (VIEW.top + VIEW.bottom) / 2 - (coveredShare / 2) * seenHeight,
        distance: seenHeight / 2 / Math.tan(PLAYER_FIELD_OF_VIEW / 2),
    };
}
