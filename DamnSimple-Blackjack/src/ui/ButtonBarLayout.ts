import { ACTION_BUTTON_LAYOUT } from "./ActionButtonLayout";

/** A control in the bar, with its width as a multiple of its height. */
export interface BarControl<Id extends string> {
    readonly id: Id;
    readonly width: number;
}

const HEIGHT_PX = 72;
const EDGE_PX = 20;
const GAP_SHARE = 0.18;
const FONT_SHARE = 0.36;
/** Below this many CSS pixels a button is hard to tap, so the bar takes a second row instead. */
const SMALLEST_CSS = 44;

export interface BarPlace<Id extends string> {
    readonly id: Id;
    /** The middle of the control, from the middle of the screen. */
    readonly centre: number;
    readonly width: number;
    /** From the bottom of the screen to the bottom of the control. */
    readonly bottom: number;
}

/** Everything in GUI pixels. */
export interface ButtonBarLayout<Id extends string> {
    readonly height: number;
    readonly fontSize: number;
    readonly places: readonly BarPlace<Id>[];
    /** How much of the screen's height the bar takes, with a gap above it. */
    readonly coveredShare: number;
}

/** How many times its height a row is wide. */
function rowUnits(row: readonly BarControl<string>[]): number {
    return row.reduce((sum, { width }) => sum + width, (row.length - 1) * GAP_SHARE);
}

function placeRow<Id extends string>(row: readonly BarControl<Id>[], height: number, bottom: number): BarPlace<Id>[] {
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

/**
 * Lays controls out along the bottom of the screen, large enough to tap, in one row or else in two.
 * @param firstRow How many of the controls stay in the upper row when there are two.
 */
export function layoutButtonBar<Id extends string>(
    controls: readonly BarControl<Id>[],
    firstRow: number,
    viewport: { width: number; height: number },
    idealWidth: number,
): ButtonBarLayout<Id> {
    const guiPerCss = idealWidth / viewport.width;
    const wanted = Math.max(HEIGHT_PX, ACTION_BUTTON_LAYOUT.minButtonHeightCss * guiPerCss);
    const heightOf = (rows: readonly (readonly BarControl<Id>[])[]): number =>
        Math.floor(Math.min(wanted, (idealWidth - 2 * EDGE_PX) / Math.max(...rows.map(rowUnits))));
    const oneRow = [controls];
    const twoRows = [controls.slice(0, firstRow), controls.slice(firstRow)];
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
