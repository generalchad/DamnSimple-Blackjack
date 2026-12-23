/** The board behind the neon words over a doorway. */
export const SIGN_BOARD_COLOR = "#061217";
/** What accessibility guidelines ask of large words. */
const LEAST_CONTRAST = 3;

/** Whether neon of a colour stands out from its board. The words are pale, so only their glow would be lost. */
export function looksLit(neon: string): boolean {
    return contrastBetween(neon, SIGN_BOARD_COLOR) >= LEAST_CONTRAST;
}

/**
 * How far apart in brightness two colours are, from 1 to 21. Colours are written as `#RRGGBB`.
 * See https://www.w3.org/TR/WCAG22/#dfn-contrast-ratio
 */
export function contrastBetween(a: string, b: string): number {
    const [darker, lighter] = [luminanceOf(a), luminanceOf(b)].sort((first, second) => first - second);
    return (lighter + 0.05) / (darker + 0.05);
}

/** See https://www.w3.org/TR/WCAG22/#dfn-relative-luminance */
function luminanceOf(color: string): number {
    const [red, green, blue] = [1, 3, 5].map((start) => {
        const share = Number.parseInt(color.slice(start, start + 2), 16) / 255;
        return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}
