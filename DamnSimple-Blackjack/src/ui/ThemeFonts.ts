import { Logger } from "../utils/Logger";

/** A bundled font: the family name the theme asks for and the file that provides it. */
interface ThemeFont {
    family: string;
    file: string;
}

/** The fonts the theme names. Each family here must match a name in `Theme`. */
export const THEME_FONTS: readonly ThemeFont[] = [
    { family: "Yellowtail", file: "assets/font/Yellowtail-Regular.ttf" },
    { family: "Righteous", file: "assets/font/Righteous-Regular.ttf" },
];

/**
 * Babylon GUI paints text onto a canvas once and does not repaint when a web
 * font arrives later, so the theme's fonts must be ready before the first scene.
 * A font that fails to load leaves its fallbacks in place; the others still load.
 */
export async function loadThemeFonts(): Promise<void> {
    if (typeof document === "undefined" || typeof FontFace === "undefined" || !document.fonts) {
        Logger.warn("[ThemeFonts] CSS Font Loading API unavailable; using fallback fonts.");
        return;
    }
    await Promise.all(THEME_FONTS.map(loadThemeFont));
}

async function loadThemeFont({ family, file }: ThemeFont): Promise<void> {
    try {
        const font = new FontFace(family, `url(${file})`);
        // FontFaceSet is set-like in browsers, but this TypeScript DOM lib omits its add().
        (document.fonts as FontFaceSet & { add(face: FontFace): void }).add(font);
        await font.load();
    } catch (error) {
        Logger.warn(`[ThemeFonts] Could not load ${family}; using fallback fonts.`, error);
    }
}
