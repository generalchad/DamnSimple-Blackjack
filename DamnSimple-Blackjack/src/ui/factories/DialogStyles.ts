import { Theme } from "../Theme";

const STYLE_ELEMENT_ID = "blackjack-dialog-styles";

const DIALOG_CSS = `
    .bj-dialog-base {
        --bj-surface: ${Theme.color.surface};
        --bj-raised: ${Theme.color.surfaceRaised};
        --bj-hover: ${Theme.color.surfaceHover};
        --bj-border: ${Theme.color.border};
        --bj-text: ${Theme.color.text};
        --bj-muted: ${Theme.color.textMuted};
        --bj-accent: ${Theme.color.accent};
        --bj-on-accent: ${Theme.color.onAccent};
        --bj-danger: ${Theme.color.danger};
        --bj-radius: ${Theme.radius.panel}px;
        --bj-control-radius: ${Theme.radius.control}px;

        position: absolute;
        z-index: 1002;
        display: none;
        box-sizing: border-box;
        border: 1px solid var(--bj-border);
        border-radius: var(--bj-radius);
        background-color: var(--bj-surface);
        backdrop-filter: blur(18px) saturate(140%);
        -webkit-backdrop-filter: blur(18px) saturate(140%);
        box-shadow: 0 18px 48px ${Theme.color.shadow}, 0 2px 6px rgba(0, 0, 0, 0.3);
        color: var(--bj-text);
        font-family: ${Theme.fontFamily};
        font-size: 14px;
        line-height: 1.4;
        animation: bj-dialog-in 140ms ease-out;
    }
    /* "scale" is its own property, so it does not fight the transform that centres the prompt. */
    @keyframes bj-dialog-in {
        from { opacity: 0; scale: 0.97; }
    }
    @media (prefers-reduced-motion: reduce) {
        .bj-dialog-base { animation: none; }
    }
    .bj-dialog-base button {
        font-family: inherit;
        color: inherit;
        transition: background-color 120ms ease, color 120ms ease, border-color 120ms ease;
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
        padding: 10px 10px 10px 16px;
        border-bottom: 1px solid var(--bj-border);
        cursor: grab;
    }
    .bj-dialog-header:active { cursor: grabbing; }
    .bj-dialog-title {
        font-size: 15px;
        font-weight: 600;
        letter-spacing: 0.01em;
    }
    .bj-dialog-close-button {
        flex-shrink: 0;
        width: 28px;
        height: 28px;
        padding: 0;
        border: none;
        border-radius: 8px;
        background-color: transparent;
        color: var(--bj-muted);
        font-size: 13px;
        line-height: 28px;
        text-align: center;
        cursor: pointer;
    }
    .bj-dialog-close-button:hover {
        background-color: var(--bj-danger);
        color: #fff;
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
        box-shadow: 0 2px 6px rgba(0, 0, 0, 0.45);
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
        background-color: rgba(0, 0, 0, 0.6);
        font-family: "Segoe UI Symbol", sans-serif;
        font-size: 12px;
        line-height: 1;
        pointer-events: none;
    }
    @keyframes green-flash {
        from { box-shadow: 0 0 8px 3px limegreen; }
        to { box-shadow: 0 2px 6px rgba(0, 0, 0, 0.45); }
    }
    .card-dealt { animation: green-flash 0.5s ease-out; }
    @keyframes red-flash-and-fade {
        0% { box-shadow: 0 0 8px 3px tomato; opacity: 1; }
        70% { box-shadow: none; opacity: 1; }
        100% { opacity: 0; transform: scale(0.9); }
    }
    .card-discarded .debug-card-container { animation: red-flash-and-fade 0.5s ease-out forwards; }

    .debug-header-nav { display: flex; gap: 6px; margin-left: auto; }
    .debug-header-nav button {
        padding: 4px 10px;
        border: 1px solid var(--bj-border);
        border-radius: 8px;
        background-color: var(--bj-raised);
        font-size: 12px;
        cursor: pointer;
    }
    .debug-header-nav button:hover:not(:disabled) { background-color: var(--bj-hover); }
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
        border-radius: 8px;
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
        border: 1px solid var(--bj-border);
        border-radius: 12px;
        background-color: var(--bj-surface);
        backdrop-filter: blur(18px) saturate(140%);
        -webkit-backdrop-filter: blur(18px) saturate(140%);
        box-shadow: 0 12px 32px ${Theme.color.shadow};
    }
    .debug-submenu-button {
        display: block;
        box-sizing: border-box;
        width: 100%;
        padding: 8px 10px;
        border: none;
        border-radius: 8px;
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
        top: 50%;
        left: 50%;
        z-index: 1011;
        min-width: 340px;
        max-width: 90%;
        padding: 0;
        transform: translate(-50%, -50%);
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
        border: 1px solid var(--bj-border);
        border-radius: var(--bj-control-radius);
        background-color: var(--bj-raised);
        color: var(--bj-text);
        color-scheme: dark;
        font-family: inherit;
        font-size: 16px;
    }
    .debug-prompt-buttons { display: flex; justify-content: flex-end; gap: 10px; }
    .debug-prompt-buttons button {
        min-width: 96px;
        padding: 10px 16px;
        border: 1px solid transparent;
        border-radius: var(--bj-control-radius);
        font-size: 14px;
        font-weight: 600;
        cursor: pointer;
    }
    .debug-prompt-buttons .debug-prompt-confirm { background-color: var(--bj-accent); color: var(--bj-on-accent); }
    .debug-prompt-confirm:hover { filter: brightness(1.08); }
    .debug-prompt-buttons .debug-prompt-cancel { border-color: var(--bj-border); background-color: var(--bj-raised); }
    .debug-prompt-cancel:hover { background-color: var(--bj-hover); }

    .debug-player-hand-section {
        margin-bottom: 10px;
        padding: 6px 8px;
        border: 1px solid var(--bj-border);
        border-radius: var(--bj-control-radius);
    }
    .debug-player-hand-section.active-hand {
        border-color: var(--bj-accent);
        box-shadow: 0 0 0 1px var(--bj-accent);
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
`;

/** Adds the stylesheet shared by every HTML dialog to the page, once. */
export function injectDialogStyles(): void {
    if (document.getElementById(STYLE_ELEMENT_ID)) {
        return;
    }
    const styleSheet = document.createElement("style");
    styleSheet.id = STYLE_ELEMENT_ID;
    styleSheet.textContent = DIALOG_CSS;
    document.head.appendChild(styleSheet);
}
