import { ACTION_BUTTON_LAYOUT } from "./ActionButtonLayout";

/** The sign at the top of an online table, measured from the middle of the screen in GUI pixels. */
export const STATUS_SIGN = { widthPx: 510, offsetPx: 74 } as const;

/** The floor map button on a screen as wide as the GUI's own space. */
export const FLOOR_MAP_BUTTON = { widthPx: 150, heightPx: 46, fontSizePx: 17, gapPx: 12 } as const;

/** How far the floor map button stands from the left edge, except at a Blackjack table. */
export const FLOOR_MAP_LEFT_PX = 20;

/** The play-money notice at the entrance, on a screen as wide as the GUI's own space. */
const PLAY_MONEY_SIGN = { widthPx: 470, heightPx: 46, fontSizePx: 20 } as const;
const SMALLEST_NOTICE_FONT_CSS = 14;

/** The gear in the top right corner, on a screen as wide as the GUI's own space. */
export const SETTINGS_BUTTON = { sizePx: 46, topPx: 15, rightPx: 15 } as const;

/** Between the gear and the action buttons under it. */
const GAP_BELOW_PX = 5;

/** The funds panel, which stands beside the gear. */
export const FUNDS_PANEL = { widthPx: 260, gapPx: 11 } as const;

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

/** The size of the play-money notice in GUI pixels, large enough to read and clear of the buttons on either side. */
export function noticeSize(viewportWidthCss: number, idealWidth: number): FloorMapButtonSize {
    const guiPerCss = idealWidth / viewportWidthCss;
    const { widthPx, heightPx, fontSizePx } = PLAY_MONEY_SIGN;
    const button = floorMapButtonSize(viewportWidthCss, idealWidth, FLOOR_MAP_LEFT_PX);
    const room = idealWidth - 2 * (FLOOR_MAP_LEFT_PX + button.width + FLOOR_MAP_BUTTON.gapPx);
    const scale = Math.min(Math.max(1, (SMALLEST_NOTICE_FONT_CSS * guiPerCss) / fontSizePx), room / widthPx);
    return {
        width: Math.floor(widthPx * scale),
        height: Math.floor(heightPx * scale),
        fontSize: Math.floor(fontSizePx * scale),
    };
}

/**
 * The width and height of the settings button in GUI pixels. It stays as easy to tap as the action buttons, unless
 * it would then reach them below it, or push the funds panel on to the status sign.
 */
export function settingsButtonSize(viewportWidthCss: number, idealWidth: number): number {
    const { sizePx, topPx, rightPx } = SETTINGS_BUTTON;
    const { widthPx, gapPx } = FUNDS_PANEL;
    const wanted = Math.max(sizePx, (ACTION_BUTTON_LAYOUT.minButtonHeightCss * idealWidth) / viewportWidthCss);
    const signRight = idealWidth / 2 + STATUS_SIGN.offsetPx + STATUS_SIGN.widthPx / 2;
    const widest = idealWidth - signRight - widthPx - 2 * gapPx - rightPx;
    const tallest = ACTION_BUTTON_LAYOUT.topClearanceVpx - topPx - GAP_BELOW_PX;
    return Math.floor(Math.min(wanted, widest, tallest));
}

/** How far the funds panel stands from the right edge of the screen, to clear the settings button. */
export function fundsPanelRight(settingsButtonPx: number): number {
    return SETTINGS_BUTTON.rightPx + settingsButtonPx + FUNDS_PANEL.gapPx;
}
