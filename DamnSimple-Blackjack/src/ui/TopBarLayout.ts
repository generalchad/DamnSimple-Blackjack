import { ACTION_BUTTON_LAYOUT } from "./ActionButtonLayout";

/** The sign at the top of an online table, measured from the middle of the screen in GUI pixels. */
export const STATUS_SIGN = { widthPx: 510, offsetPx: 74 } as const;

/** The floor map button on a screen as wide as the GUI's own space. */
export const FLOOR_MAP_BUTTON = { widthPx: 150, heightPx: 46, fontSizePx: 17, gapPx: 12 } as const;

export interface FloorMapButtonSize {
    readonly width: number;
    readonly height: number;
    readonly fontSize: number;
}

/**
 * Sizes the floor map button in GUI pixels. It stays as easy to tap as the action buttons, unless it would
 * then reach the status sign.
 */
export function floorMapButtonSize(viewportWidthCss: number, idealWidth: number, leftPx: number): FloorMapButtonSize {
    const { widthPx, heightPx, fontSizePx, gapPx } = FLOOR_MAP_BUTTON;
    const guiPerCss = idealWidth / viewportWidthCss;
    const wanted = Math.max(1, (ACTION_BUTTON_LAYOUT.minButtonHeightCss * guiPerCss) / heightPx);
    const signLeft = idealWidth / 2 + STATUS_SIGN.offsetPx - STATUS_SIGN.widthPx / 2;
    const scale = Math.min(wanted, (signLeft - gapPx - leftPx) / widthPx);
    return {
        width: Math.floor(widthPx * scale),
        height: Math.floor(heightPx * scale),
        fontSize: Math.floor(fontSizePx * scale),
    };
}
