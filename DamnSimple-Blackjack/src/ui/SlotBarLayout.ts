import { ACTION_BUTTON_LAYOUT } from "./ActionButtonLayout";

/** The controls under a slot machine, in order, with their widths as multiples of their height. */
const CONTROLS = [
    { id: "lowerStake", width: 1 },
    { id: "stake", width: 2.7 },
    { id: "raiseStake", width: 1 },
    { id: "spin", width: 3 },
    { id: "rules", width: 1.8 },
    { id: "leave", width: 1.8 },
] as const;

export type SlotControlId = (typeof CONTROLS)[number]["id"];

const HEIGHT_PX = 72;
const EDGE_PX = 20;
const GAP_SHARE = 0.18;
const FONT_SHARE = 0.36;
/** Below this many CSS pixels a button is hard to tap, so the bar takes a second row instead. */
const SMALLEST_CSS = 44;
/** How many controls stay beside the Spin button when there are two rows. */
const FIRST_ROW = 4;

export interface SlotBarPlace {
    readonly id: SlotControlId;
    /** The middle of the control, from the middle of the screen. */
    readonly centre: number;
    readonly width: number;
    /** From the bottom of the screen to the bottom of the control. */
    readonly bottom: number;
}

/** Everything in GUI pixels. */
export interface SlotBarLayout {
    readonly height: number;
    readonly fontSize: number;
    readonly places: readonly SlotBarPlace[];
    /** How much of the screen's height the bar takes, with a gap above it. */
    readonly coveredShare: number;
}

type Row = readonly (typeof CONTROLS)[number][];

/** How many times its height a row is wide. */
function rowUnits(row: Row): number {
    return row.reduce((sum, { width }) => sum + width, (row.length - 1) * GAP_SHARE);
}

function placeRow(row: Row, height: number, bottom: number): SlotBarPlace[] {
    let left = (-rowUnits(row) * height) / 2;
    return row.map(({ id, width }) => {
        const place = {
            id,
            centre: Math.round(left + (width * height) / 2),
            width: Math.floor(width * height),
            bottom,
        };
        left += (width + GAP_SHARE) * height;
        return place;
    });
}

/** Lays the controls out along the bottom of the screen, large enough to tap, in one row or else in two. */
export function layoutSlotBar(viewport: { width: number; height: number }, idealWidth: number): SlotBarLayout {
    const guiPerCss = idealWidth / viewport.width;
    const wanted = Math.max(HEIGHT_PX, ACTION_BUTTON_LAYOUT.minButtonHeightCss * guiPerCss);
    const heightOf = (rows: readonly Row[]): number =>
        Math.floor(Math.min(wanted, (idealWidth - 2 * EDGE_PX) / Math.max(...rows.map(rowUnits))));
    const oneRow: readonly Row[] = [CONTROLS];
    const twoRows: readonly Row[] = [CONTROLS.slice(0, FIRST_ROW), CONTROLS.slice(FIRST_ROW)];
    const rows = heightOf(oneRow) >= SMALLEST_CSS * guiPerCss ? oneRow : twoRows;
    const height = heightOf(rows);
    const pitch = Math.round(height * (1 + GAP_SHARE));
    const covered = EDGE_PX + pitch * rows.length;
    return {
        height,
        fontSize: Math.round(height * FONT_SHARE),
        places: rows.flatMap((row, index) => placeRow(row, height, EDGE_PX + (rows.length - 1 - index) * pitch)),
        coveredShare: covered / (viewport.height * guiPerCss),
    };
}
