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

/** Only the signs over the casino's doors use these. */
const SIGN_FONTS: readonly ThemeFont[] = [
    { family: "Limelight", file: "assets/font/Limelight-Regular.ttf" },
    { family: "Monoton", file: "assets/font/Monoton-Regular.ttf" },
    { family: "Chango", file: "assets/font/Chango-Regular.ttf" },
    { family: "Rye", file: "assets/font/Rye-Regular.ttf" },
];
/** The game does not wait longer than this for a sign's letters. */
const SIGN_FONTS_MS = 2_500;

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
    const signFonts = Promise.all(SIGN_FONTS.map(loadThemeFont));
    const patience = new Promise((resolve) => setTimeout(resolve, SIGN_FONTS_MS));
    await Promise.all([...THEME_FONTS.map(loadThemeFont), Promise.race([signFonts, patience])]);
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
