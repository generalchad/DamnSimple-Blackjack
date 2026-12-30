/**
 * The one palette for every panel and dialog, whether it is drawn on the canvas
 * (Babylon GUI) or in the page (HTML). Plain strings only, so both can read it.
 */
export const Theme = {
    fontFamily: '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif',
    /** A 1960s neon-sign script for status signs, titles and the house crest. */
    signFontFamily: '"Yellowtail", "Segoe Script", "Brush Script MT", cursive',
    /** Geometric caps for captions and readouts, legible at small sizes. */
    displayFontFamily: '"Righteous", "Segoe UI", system-ui, sans-serif',
    /** Letters of the thirties for the signs over the doors, as are the next three. */
    decoFontFamily: '"Limelight", Georgia, serif',
    /** Every letter is a set of glass tubes. */
    tubeFontFamily: '"Monoton", "Righteous", sans-serif',
    fatFontFamily: '"Chango", "Arial Black", sans-serif',
    westernFontFamily: '"Rye", Rockwell, Georgia, serif',
    color: {
        /** Dims whatever sits behind a modal dialog. */
        scrim: "rgba(3, 10, 16, 0.72)",
        surface: "rgba(9, 30, 40, 0.94)",
        /** A control resting on a surface: an unselected option, a text field. */
        surfaceRaised: "rgba(63, 224, 208, 0.10)",
        surfaceHover: "rgba(63, 224, 208, 0.20)",
        border: "rgba(214, 170, 92, 0.70)",
        text: "#FFF4DC",
        textMuted: "#A9C4BF",
        accent: "#3FE0D0",
        onAccent: "#04282A",
        neon: "#FF5FA2",
        onNeon: "#2A0414",
        brass: "#D6AA5C",
        mustard: "#E9B43C",
        danger: "#E8505B",
        onDanger: "#FFFFFF",
        shadow: "rgba(0, 0, 0, 0.55)",
        glowAccent: "rgba(63, 224, 208, 0.65)",
        glowNeon: "rgba(255, 95, 162, 0.65)",
        felt: "#1E5E36",
        feltLight: "#2F7E48",
        feltPrint: "#E6C67A",
        rail: "#151312",
        railHighlight: "#3A3532",
        walnut: "#4A2A16",
        walnutDark: "#24130A",
        walnutLight: "#7A4C2A",
        page: "#061217",
        carpet: "#2E0B12",
        carpetTeal: "#1D5F5A",
        carpetGold: "#9C7530",
        lamp: "#FFE7C2",
        cardBack: "#A8222E",
        cardBackDeep: "#6A0E17",
        /** The welcome sign, after the Las Vegas sign: red and blue lettering on a cream face. */
        signFace: "#FFF6E4",
        signRed: "#D3262F",
        signBlue: "#1E5BB8",
        signOrange: "#FF6B2C",
        signChrome: "#E6ECEF",
        signChromeRim: "#8C989E",
        /** The cast face of the marker at each station, painted a deep turquoise. */
        markerFace: "#0C3B40",
        markerFaceLight: "#17616A",
        bulbLit: "#FFF6D2",
        bulbGlow: "rgba(255, 206, 110, 0.9)",
        bulbDim: "#A07E40",
    },
    radius: {
        panel: 28,
        control: 23,
    },
};
