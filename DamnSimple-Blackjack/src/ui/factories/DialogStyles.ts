import { MARQUEE_FRAME } from "../MarqueeFrameLayout";
import { Theme } from "../Theme";

const STYLE_ELEMENT_ID = "blackjack-dialog-styles";

const DIALOG_CSS = `
    .bj-dialog-base {
        --bj-scrim: ${Theme.color.scrim};
        --bj-surface: ${Theme.color.surface};
        --bj-raised: ${Theme.color.surfaceRaised};
        --bj-hover: ${Theme.color.surfaceHover};
        --bj-border: ${Theme.color.border};
        --bj-text: ${Theme.color.text};
        --bj-muted: ${Theme.color.textMuted};
        --bj-accent: ${Theme.color.accent};
        --bj-on-accent: ${Theme.color.onAccent};
        --bj-neon: ${Theme.color.neon};
        --bj-brass: ${Theme.color.brass};
        --bj-page: ${Theme.color.page};
        --bj-mustard: ${Theme.color.mustard};
        --bj-sign-red: ${Theme.color.signRed};
        --bj-glow-bulb: ${Theme.color.bulbGlow};
        --bj-danger: ${Theme.color.danger};
        --bj-on-danger: ${Theme.color.onDanger};
        --bj-shadow: ${Theme.color.shadow};
        --bj-glow-accent: ${Theme.color.glowAccent};
        --bj-glow-neon: ${Theme.color.glowNeon};
        --bj-radius: ${Theme.radius.panel}px;
        --bj-control-radius: ${Theme.radius.control}px;
        --bj-font: ${Theme.fontFamily};
        --bj-display-font: ${Theme.displayFontFamily};
        --bj-sign-font: ${Theme.signFontFamily};

        position: absolute;
        z-index: 1002;
        display: none;
        box-sizing: border-box;
        border: 2px solid var(--bj-border);
        border-radius: var(--bj-radius);
        background-color: var(--bj-surface);
        backdrop-filter: blur(18px) saturate(140%);
        -webkit-backdrop-filter: blur(18px) saturate(140%);
        box-shadow: 0 18px 48px var(--bj-shadow), 0 0 20px var(--bj-glow-accent);
        color: var(--bj-text);
        font-family: var(--bj-font);
        font-size: 14px;
        line-height: 1.4;
        animation: bj-dialog-in 140ms ease-out;
    }
    @keyframes bj-dialog-in {
        from { opacity: 0; scale: 0.97; }
    }
    .bj-dialog-base button {
        font-family: var(--bj-display-font);
        color: inherit;
        transition: background-color 120ms ease, color 120ms ease, border-color 120ms ease,
            box-shadow 120ms ease, filter 120ms ease;
    }
    .bj-dialog-base button:focus-visible,
    .bj-dialog-base input:focus-visible {
        outline: 2px solid var(--bj-accent);
        outline-offset: 2px;
    }
    .bj-dialog-base ::-webkit-scrollbar { width: 10px; }
    .bj-dialog-base ::-webkit-scrollbar-thumb {
        border: 3px solid transparent;
        border-radius: 5px;
        background-color: var(--bj-hover);
        background-clip: content-box;
    }
    .bj-dialog-draggable { cursor: move; }

    .bj-dialog-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 12px 12px 10px 20px;
        border-bottom: 1px solid var(--bj-border);
        cursor: grab;
    }
    .bj-dialog-header:active { cursor: grabbing; }
    .bj-dialog-title {
        position: relative;
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding-bottom: 6px;
        color: var(--bj-text);
        font-family: var(--bj-sign-font);
        font-size: 24px;
        font-weight: 400;
        letter-spacing: 0.03em;
        text-shadow: 0 0 10px var(--bj-glow-neon);
    }
    .bj-dialog-title::before {
        content: "";
        flex-shrink: 0;
        width: 12px;
        height: 12px;
        background-color: var(--bj-brass);
        clip-path: polygon(50% 0%, 61% 39%, 100% 50%, 61% 61%, 50% 100%, 39% 61%, 0% 50%, 39% 39%);
    }
    .bj-dialog-title::after {
        content: "";
        position: absolute;
        right: 0;
        bottom: 0;
        left: 0;
        height: 2px;
        border-radius: 1px;
        background-color: var(--bj-neon);
        box-shadow: 0 0 10px var(--bj-glow-neon);
    }
    .bj-dialog-close-button {
        flex-shrink: 0;
        width: 28px;
        height: 28px;
        padding: 0;
        border: 1px solid transparent;
        border-radius: 50%;
        background-color: transparent;
        color: var(--bj-muted);
        font-size: 13px;
        line-height: 26px;
        text-align: center;
        cursor: pointer;
    }
    .bj-dialog-close-button:hover {
        border-color: var(--bj-danger);
        background-color: var(--bj-danger);
        color: var(--bj-on-danger);
    }
    .bj-dialog-content {
        max-height: 450px;
        padding: 16px;
        overflow-x: hidden;
        overflow-y: auto;
    }

    .debug-card-container {
        position: relative;
        display: inline-block;
        width: 60px;
        height: 84px;
    }
    .debug-card-container playing-card {
        width: 100%;
        height: 100%;
        border-radius: 4px;
        box-shadow: 0 2px 6px var(--bj-shadow);
    }
    .debug-card-indicator {
        position: absolute;
        top: 2px;
        right: 2px;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 18px;
        height: 18px;
        border-radius: 50%;
        background-color: var(--bj-scrim);
        font-family: var(--bj-font);
        font-size: 12px;
        line-height: 1;
        pointer-events: none;
    }
    @keyframes green-flash {
        from { box-shadow: 0 0 8px 3px var(--bj-accent); }
        to { box-shadow: 0 2px 6px var(--bj-shadow); }
    }
    .card-dealt { animation: green-flash 0.5s ease-out; }
    @keyframes red-flash-and-fade {
        0% { box-shadow: 0 0 8px 3px var(--bj-danger); opacity: 1; }
        70% { box-shadow: none; opacity: 1; }
        100% { opacity: 0; transform: scale(0.9); }
    }
    .card-discarded .debug-card-container { animation: red-flash-and-fade 0.5s ease-out forwards; }

    .debug-header-nav { display: flex; gap: 6px; margin-left: auto; }
    .debug-header-nav button {
        padding: 4px 12px;
        border: 2px solid var(--bj-border);
        border-radius: var(--bj-control-radius);
        background-color: var(--bj-raised);
        color: var(--bj-text);
        font-size: 12px;
        cursor: pointer;
    }
    .debug-header-nav button:hover:not(:disabled) {
        background-color: var(--bj-hover);
        box-shadow: 0 0 10px var(--bj-glow-accent);
    }
    .debug-header-nav button:disabled { opacity: 0.4; cursor: default; }

    .debug-menu-button-container {
        display: flex;
        flex-direction: column;
        gap: 2px;
    }
    #blackjack-debug-menu .debug-menu-button-container { padding: 6px; }
    .debug-menu-button {
        box-sizing: border-box;
        width: 100%;
        padding: 8px 10px;
        border: none;
        border-radius: var(--bj-control-radius);
        background-color: transparent;
        font-size: 13px;
        text-align: left;
        cursor: pointer;
    }
    .debug-menu-button:hover,
    .debug-menu-button:focus-visible { background-color: var(--bj-hover); }
    .debug-menu-separator {
        height: 1px;
        margin: 4px 6px;
        background-color: var(--bj-border);
    }
    .debug-menu-button-group { position: relative; }
    .debug-submenu {
        position: fixed;
        z-index: 1005;
        display: none;
        min-width: 220px;
        padding: 6px;
        border: 2px solid var(--bj-border);
        border-radius: var(--bj-radius);
        background-color: var(--bj-surface);
        backdrop-filter: blur(18px) saturate(140%);
        -webkit-backdrop-filter: blur(18px) saturate(140%);
        box-shadow: 0 12px 32px var(--bj-shadow), 0 0 16px var(--bj-glow-accent);
    }
    .debug-submenu-button {
        display: block;
        box-sizing: border-box;
        width: 100%;
        padding: 8px 10px;
        border: none;
        border-radius: var(--bj-control-radius);
        background-color: transparent;
        font-size: 13px;
        text-align: left;
        cursor: pointer;
    }
    .debug-submenu-button:hover,
    .debug-submenu-button:focus-visible { background-color: var(--bj-hover); }
    .debug-submenu-button u { text-decoration-color: var(--bj-accent); text-underline-offset: 2px; }

    .debug-prompt-overlay {
        position: fixed;
        inset: 0;
        z-index: 1010;
        display: flex;
        align-items: center;
        justify-content: center;
        background-color: ${Theme.color.scrim};
    }
    .debug-prompt-dialog {
        position: absolute;
        z-index: 1011;
        min-width: min(340px, 90%);
        max-width: 90%;
        padding: 0;
    }
    .debug-prompt-dialog p {
        margin: 0 0 12px 0;
        color: var(--bj-muted);
        font-size: 15px;
    }
    .debug-prompt-dialog input[type="number"] {
        box-sizing: border-box;
        width: 100%;
        margin-bottom: 20px;
        padding: 10px 12px;
        border: 2px solid var(--bj-border);
        border-radius: var(--bj-control-radius);
        background-color: var(--bj-raised);
        color: var(--bj-text);
        color-scheme: dark;
        font-family: inherit;
        font-size: 16px;
        transition: border-color 120ms ease, box-shadow 120ms ease;
    }
    .debug-prompt-dialog input[type="number"]:focus,
    .debug-prompt-dialog input[type="number"]:focus-visible {
        outline: none;
        border-color: var(--bj-accent);
        box-shadow: 0 0 14px var(--bj-glow-accent);
    }
    .debug-prompt-buttons { display: flex; justify-content: flex-end; gap: 10px; }
    .debug-prompt-buttons button {
        min-width: 96px;
        padding: 10px 16px;
        border: 2px solid transparent;
        border-radius: var(--bj-control-radius);
        font-size: 15px;
        font-weight: 400;
        cursor: pointer;
    }
    .debug-prompt-buttons .debug-prompt-confirm {
        background-color: var(--bj-accent);
        color: var(--bj-on-accent);
        box-shadow: 0 0 16px var(--bj-glow-accent);
    }
    .debug-prompt-confirm:hover { filter: brightness(1.08); }
    .debug-prompt-buttons .debug-prompt-cancel {
        border-color: var(--bj-border);
        background-color: var(--bj-raised);
        color: var(--bj-text);
    }
    .debug-prompt-cancel:hover {
        background-color: var(--bj-hover);
        box-shadow: 0 0 10px var(--bj-glow-accent);
    }

    /* A modal dialog is a lit sign: a bulb marquee runs round its border. */
    .bj-dialog-base.marquee-dialog {
        /* A wrapped title takes another line on phones. Keep the frame in view and scroll only the body. */
        display: grid;
        grid-template-rows: auto minmax(0, 1fr);
        max-height: calc(100vh - 16px);
        max-height: calc(100dvh - 16px);
        border: ${MARQUEE_FRAME.bandWidth}px solid var(--bj-mustard);
        border-radius: ${MARQUEE_FRAME.cornerRadius}px;
        background-color: var(--bj-page);
        box-shadow: inset 0 0 0 2px var(--bj-sign-red), 0 0 0 3px var(--bj-brass),
            0 18px 48px var(--bj-shadow), 0 0 28px -6px var(--bj-glow-bulb);
    }
    .marquee-dialog .bj-dialog-content { max-height: none; }
    .marquee-frame {
        --bulb: ${2 * MARQUEE_FRAME.bulb.radius}px;
        position: absolute;
        inset: -${MARQUEE_FRAME.bandWidth / 2}px;
        pointer-events: none;
    }
    .marquee-frame svg {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        overflow: visible;
    }

    .debug-player-hand-section {
        margin-bottom: 10px;
        padding: 6px 8px;
        border: 1px solid var(--bj-border);
        border-radius: var(--bj-control-radius);
    }
    .debug-player-hand-section.active-hand {
        border-color: var(--bj-accent);
        box-shadow: 0 0 10px var(--bj-glow-accent);
    }
    #blackjack-debug-hand-display .bj-dialog-content { padding-top: 6px; }
    #blackjack-debug-hand-display h4 {
        border-bottom-color: var(--bj-border) !important;
        color: var(--bj-muted);
        font-size: 13px;
        font-weight: 600;
    }

    .deck-inspector-grid {
        display: grid;
        grid-template-columns: repeat(6, 1fr);
        gap: 8px;
        justify-items: center;
    }
    .deck-inspector-grid .debug-card-container {
        width: 50px;
        height: 70px;
    }
    @media (prefers-reduced-motion: reduce) {
        .bj-dialog-base,
        .card-dealt,
        .card-discarded .debug-card-container { animation: none; }
        .bj-dialog-base button,
        .bj-dialog-base input { transition: none; }
    }
`;

/** Adds the stylesheet shared by every HTML dialog to the page, once. */
export function injectDialogStyles(): void {
    injectStyles(STYLE_ELEMENT_ID, DIALOG_CSS);
}

/** Adds a stylesheet to the page, once for each id. */
export function injectStyles(id: string, css: string): void {
    if (document.getElementById(id)) {
        return;
    }
    const styleSheet = document.createElement("style");
    styleSheet.id = id;
    styleSheet.textContent = css;
    document.head.appendChild(styleSheet);
}
