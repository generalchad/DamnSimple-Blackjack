import { Theme } from "../ui/Theme";

const { color, radius } = Theme;

/** Also marks this code, so that `check-bundle.js` can tell if a production build holds any of it. */
export const EDITOR_CLASS = "casino-editor";

export const EDITOR_CSS = `
    .${EDITOR_CLASS} {
        display: grid;
        grid-template: auto minmax(0, 1fr) 212px auto / minmax(0, 1fr) minmax(0, 1fr);
        gap: 8px;
        box-sizing: border-box;
        width: 100%;
        height: 100%;
        padding: 8px;
        background: ${color.page};
        color: ${color.text};
        font: 14px/1.4 ${Theme.fontFamily};
    }
    .${EDITOR_CLASS} header, .${EDITOR_CLASS} footer {
        grid-column: 1 / -1;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px 16px;
    }
    .${EDITOR_CLASS} h1 {
        margin: 0 auto 0 8px;
        color: ${color.neon};
        font: 30px/1.2 ${Theme.signFontFamily};
        text-shadow: 0 0 12px ${color.glowNeon};
    }
    .${EDITOR_CLASS} .group { display: flex; gap: 6px; }
    .${EDITOR_CLASS} button, .casino-editor-dialog button, .${EDITOR_CLASS} select, .${EDITOR_CLASS} input {
        min-height: 34px;
        padding: 0 16px;
        border: 1px solid ${color.border};
        border-radius: ${radius.control}px;
        background: ${color.surfaceRaised};
        color: ${color.text};
        font: 14px ${Theme.displayFontFamily};
        cursor: pointer;
    }
    .${EDITOR_CLASS} button:hover:enabled, .casino-editor-dialog button:hover { background: ${color.surfaceHover}; }
    .${EDITOR_CLASS} button:disabled { opacity: 0.4; cursor: default; }
    .${EDITOR_CLASS} button[aria-pressed="true"], .${EDITOR_CLASS} button.primary:enabled,
    .casino-editor-dialog button.primary {
        border-color: ${color.accent};
        background: ${color.accent};
        color: ${color.onAccent};
    }
    .${EDITOR_CLASS} select, .${EDITOR_CLASS} input {
        box-sizing: border-box;
        padding: 0 10px;
        color-scheme: dark;
        user-select: text;
    }
    .${EDITOR_CLASS} input { width: 170px; cursor: text; }
    .${EDITOR_CLASS} input[type="number"] { width: 84px; }
    .${EDITOR_CLASS} button:focus-visible, .casino-editor-dialog button:focus-visible,
    .${EDITOR_CLASS} select:focus-visible, .${EDITOR_CLASS} input:focus-visible,
    .${EDITOR_CLASS} .pane:focus-within {
        outline: 2px solid ${color.accent};
        outline-offset: 1px;
    }
    .${EDITOR_CLASS} .pane {
        position: relative;
        overflow: hidden;
        border: 2px solid ${color.border};
        border-radius: 14px;
        background: ${color.surface};
    }
    .${EDITOR_CLASS} .pane > svg, .${EDITOR_CLASS} .pane > canvas {
        position: absolute;
        width: 100%;
        height: 100%;
        outline: none;
        touch-action: none;
    }
    .${EDITOR_CLASS} .pane > .group { position: absolute; right: 10px; bottom: 10px; }
    .${EDITOR_CLASS} .details, .${EDITOR_CLASS} .problems { overflow: auto; padding: 0 8px; }
    .${EDITOR_CLASS} .chosen-row { display: flex; align-items: center; gap: 16px; min-height: 36px; }
    .${EDITOR_CLASS} .part { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; margin-top: 8px; }
    .${EDITOR_CLASS} .part .setting { display: flex; align-items: center; gap: 6px; color: ${color.textMuted}; }
    .${EDITOR_CLASS} .part button.swatch { width: 34px; min-height: 28px; padding: 0; border-radius: 8px; }
    .${EDITOR_CLASS} .part button.swatch:hover { box-shadow: 0 0 0 2px ${color.text}; }
    .${EDITOR_CLASS} .part button.swatch[aria-pressed="true"] { border: 3px solid ${color.text}; }
    .${EDITOR_CLASS} .colors {
        position: fixed;
        inset: auto;
        margin: 0;
        padding: 12px;
        border: 2px solid ${color.border};
        border-radius: 14px;
        background: ${color.page};
        color: ${color.text};
    }
    .${EDITOR_CLASS} .swatches { display: grid; grid-template-columns: repeat(8, 34px); gap: 6px; margin-bottom: 12px; }
    .${EDITOR_CLASS} .colors label { display: flex; align-items: center; gap: 10px; }
    .${EDITOR_CLASS} .colors input { width: 64px; padding: 2px; cursor: pointer; }
    .${EDITOR_CLASS} .problems p { margin: 6px 0 4px; }
    .${EDITOR_CLASS} .problems ul { margin: 0; padding: 0; list-style: none; }
    .${EDITOR_CLASS} .problems button {
        width: 100%;
        min-height: 26px;
        padding: 2px 10px;
        border: none;
        border-left: 4px solid ${color.mustard};
        border-radius: 0;
        background: none;
        font: 14px/1.4 ${Theme.fontFamily};
        text-align: left;
        user-select: text;
    }
    .${EDITOR_CLASS} .problems button.must-fix { border-color: ${color.danger}; }
    .${EDITOR_CLASS} footer { min-height: 22px; padding: 0 8px; color: ${color.textMuted}; }
    .${EDITOR_CLASS} footer .status { margin-left: auto; }
    .${EDITOR_CLASS} footer .status.problem { color: ${color.danger}; }

    .${EDITOR_CLASS} .aim { display: none; }
    .${EDITOR_CLASS} .has-tool svg, .${EDITOR_CLASS} .has-tool svg * { cursor: crosshair; }
    .${EDITOR_CLASS} .has-tool:focus-within .aim {
        position: absolute;
        left: 50%;
        top: 50%;
        display: block;
        width: 24px;
        height: 24px;
        margin: -12px;
        background:
            linear-gradient(${color.accent}, ${color.accent}) center / 2px 100% no-repeat,
            linear-gradient(${color.accent}, ${color.accent}) center / 100% 2px no-repeat;
        pointer-events: none;
    }

    .${EDITOR_CLASS} svg * { vector-effect: non-scaling-stroke; outline: none; }
    .${EDITOR_CLASS} svg text {
        fill: ${color.text};
        font-family: ${Theme.displayFontFamily};
        text-anchor: middle;
        dominant-baseline: central;
        pointer-events: none;
    }
    .${EDITOR_CLASS} .room > .area { fill-opacity: 0.55; cursor: pointer; }
    .${EDITOR_CLASS} .room > .wall { fill: none; stroke: ${color.brass}; stroke-width: 3; pointer-events: none; }
    .${EDITOR_CLASS} .room > .hedge { stroke-dasharray: 2 5; stroke-linecap: round; }
    .${EDITOR_CLASS} .room > .fence { stroke-dasharray: 8 4; }
    .${EDITOR_CLASS} .nook > .area {
        fill-opacity: 0.7;
        stroke: ${color.brass};
        stroke-width: 1;
        stroke-dasharray: 3 3;
        cursor: pointer;
    }
    .${EDITOR_CLASS} .nook > .divider { fill: none; stroke: ${color.brass}; stroke-width: 3; pointer-events: none; }
    .${EDITOR_CLASS} .doorway > path { stroke: ${color.neon}; stroke-width: 6; stroke-opacity: 0.55; fill: none; cursor: grab; }
    .${EDITOR_CLASS} .side > path, .${EDITOR_CLASS} .corner > path, .${EDITOR_CLASS} .marks > path {
        fill: none;
        stroke-linecap: round;
    }
    .${EDITOR_CLASS} .side > path { stroke: ${color.accent}; stroke-width: 8; stroke-opacity: 0.35; cursor: move; }
    .${EDITOR_CLASS} .side > .bend { stroke: ${color.mustard}; stroke-width: 12; stroke-opacity: 1; }
    .${EDITOR_CLASS} .corner > path { stroke: ${color.text}; stroke-width: 14; cursor: move; }
    .${EDITOR_CLASS} .marks > path { stroke: ${color.mustard}; stroke-width: 18; stroke-opacity: 0.6; pointer-events: none; }
    .${EDITOR_CLASS} .marks > .must-fix { stroke: ${color.danger}; }
    .${EDITOR_CLASS} .room[aria-pressed="true"] > .area, .${EDITOR_CLASS} .nook[aria-pressed="true"] > .area {
        fill-opacity: 1;
    }
    .${EDITOR_CLASS} .names > text { opacity: 0.8; }
    .${EDITOR_CLASS} .station > path { stroke: ${color.brass}; stroke-width: 1.5; cursor: grab; }
    .${EDITOR_CLASS} .station > circle { fill: ${color.signRed}; pointer-events: none; }
    .${EDITOR_CLASS} .is-dragging, .${EDITOR_CLASS} .is-dragging * { cursor: grabbing; }
    .${EDITOR_CLASS} [data-part]:hover > path:first-of-type { filter: brightness(1.25); }
    .${EDITOR_CLASS} [data-part]:focus-visible > path:first-of-type,
    .${EDITOR_CLASS} [aria-pressed="true"] > path:first-of-type { stroke: ${color.accent}; stroke-opacity: 1; }
    .${EDITOR_CLASS} .station[aria-pressed="true"] > path:first-of-type { stroke-width: 4; }
    .${EDITOR_CLASS} .entrance { fill: none; stroke: ${color.mustard}; stroke-width: 2; pointer-events: none; }
    .${EDITOR_CLASS} .eyes { fill: ${color.neon}; stroke: ${color.page}; stroke-width: 1; pointer-events: none; }

    .casino-editor-dialog {
        max-width: 440px;
        padding: 24px;
        border: 2px solid ${color.border};
        border-radius: ${radius.panel}px;
        background: ${color.page};
        color: ${color.text};
        font: 15px/1.5 ${Theme.fontFamily};
    }
    .casino-editor-dialog::backdrop { background: ${color.scrim}; }
    .casino-editor-dialog h2 { margin: 0 0 8px; font: 24px ${Theme.displayFontFamily}; }
    .casino-editor-dialog .choices { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 20px; }
`;
