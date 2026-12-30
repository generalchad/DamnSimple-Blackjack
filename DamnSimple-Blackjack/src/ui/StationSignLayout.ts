/** The smallest a description may be drawn, in CSS pixels, so that it can be read on a phone. */
const MIN_TEXT_CSS = 13;
/** The most of the screen's height the sign may take. */
const MAX_HEIGHT_SHARE = 0.62;

/**
 * The sign at each station, after a national historic marker: a cast plaque with a crest on top, on two posts.
 * Sizes are in the sign's own pixels, from its top left corner.
 */
export const STATION_SIGN = {
    width: 580,
    height: 326,
    plaque: { x: 8, y: 6, width: 564, height: 292 },
    /** How far the shoulders sit below the top of the crest. */
    shoulderDrop: 44,
    /** Between the plaque's edge and its raised line. */
    borderInset: 11,
    crest: { x: 290, y: 38, radius: 19 },
    /** The posts stand this far in from each end of the plaque. */
    post: { inset: 96, width: 16 },
    name: { x: 60, y: 62, width: 460, height: 42 },
    nameFontSize: 31,
    /** Room for three lines of text. */
    description: { x: 48, y: 122, width: 484, height: 84 },
    textFontSize: 18,
    buttons: { x: 40, y: 220, width: 500, height: 50 },
    buttonGap: 12,
    keyCap: { size: 25, inset: 11 },
    barrier: { width: 260, height: 50 },
} as const;

export interface Screen {
    /** In CSS pixels. */
    readonly width: number;
    readonly height: number;
}

/** How much larger than its own pixels to draw the sign, in GUI pixels. */
export function stationSignScale(screen: Screen, idealWidth: number): number {
    const guiPerCss = idealWidth / screen.width;
    const readable = (MIN_TEXT_CSS * guiPerCss) / STATION_SIGN.textFontSize;
    const tallest = (screen.height * guiPerCss * MAX_HEIGHT_SHARE) / STATION_SIGN.height;
    const widest = (idealWidth * 0.96) / STATION_SIGN.width;
    // Hundredths, so that a window being dragged does not build a new sign for every pixel.
    return Math.floor(Math.min(Math.max(1, readable), tallest, widest) * 100) / 100;
}
