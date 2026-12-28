/** The play-money notice at the entrance, on a screen as wide as the GUI's own space. */
const NOTICE = { widthPx: 410, heightPx: 46, bottomPx: 30, fontSizePx: 20 } as const;
const SMALLEST_FONT_CSS = 14;

interface PlayMoneyNoticeSize {
    readonly width: number;
    readonly height: number;
    /** The space under it. */
    readonly bottom: number;
    readonly fontSize: number;
}

/** Sizes the play-money notice in GUI pixels, so that it stays easy to read on a phone. */
export function playMoneyNoticeSize(viewportWidthCss: number, idealWidth: number): PlayMoneyNoticeSize {
    const guiPerCss = idealWidth / viewportWidthCss;
    const scale = Math.max(1, (SMALLEST_FONT_CSS * guiPerCss) / NOTICE.fontSizePx);
    return {
        width: Math.ceil(NOTICE.widthPx * scale),
        height: Math.ceil(NOTICE.heightPx * scale),
        bottom: Math.ceil(NOTICE.bottomPx * scale),
        fontSize: Math.ceil(NOTICE.fontSizePx * scale),
    };
}
