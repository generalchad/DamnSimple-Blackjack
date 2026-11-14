/**
 * The one palette for every panel and dialog, whether it is drawn on the canvas
 * (Babylon GUI) or in the page (HTML). Plain strings only, so both can read it.
 */
export const Theme = {
    fontFamily: '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif',
    color: {
        /** Dims whatever sits behind a modal dialog. */
        scrim: "rgba(5, 9, 12, 0.66)",
        surface: "rgba(21, 26, 33, 0.95)",
        /** A control resting on a surface: an unselected option, a text field. */
        surfaceRaised: "rgba(255, 255, 255, 0.08)",
        surfaceHover: "rgba(255, 255, 255, 0.14)",
        border: "rgba(255, 255, 255, 0.14)",
        text: "#F3F5F8",
        textMuted: "#A3ADBB",
        accent: "#E8BA4E",
        onAccent: "#1D1503",
        danger: "#E5484D",
        onDanger: "#FFFFFF",
        shadow: "rgba(0, 0, 0, 0.5)",
    },
    radius: {
        panel: 18,
        control: 10,
    },
};
