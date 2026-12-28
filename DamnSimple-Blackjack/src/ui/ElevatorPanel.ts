import type { CasinoLevel } from "../casino/floor/CasinoBuilding";
import { isPlayable } from "../games/GameFiles";
import { injectStyles } from "./factories/DialogStyles";
import { createButton, createElement, ModalDialog } from "./factories/ModalDialog";
import { isElevatorKey } from "./Shortcuts";
import { COMING_SOON } from "./StationOffer";

const PANEL_CSS = `
    .elevator-panel {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(190px, 100%), 1fr));
        gap: 10px;
    }
    .elevator-panel button {
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 56px;
        padding: 6px 10px;
        text-align: left;
        font-size: 16px;
        background: var(--bj-raised);
        border: 1px solid var(--bj-border);
        border-radius: 14px;
        cursor: pointer;
    }
    .elevator-panel button:enabled:hover { background: var(--bj-hover); }
    .elevator-panel button[aria-current] { border-color: var(--bj-accent); }
    .elevator-panel button[aria-current] b { background: var(--bj-accent); color: var(--bj-page); }
    .elevator-panel b {
        display: grid;
        place-items: center;
        flex: 0 0 32px;
        height: 32px;
        border: 2px solid var(--bj-brass);
        border-radius: 50%;
        color: var(--bj-brass);
    }
    .elevator-panel button:disabled { cursor: default; }
    .elevator-panel small { display: block; color: var(--bj-muted); font-family: var(--bj-font); }
`;

export function openElevatorPanel(
    levels: readonly CasinoLevel[],
    here: CasinoLevel,
    ride: (level: CasinoLevel) => void,
    onClose: () => void,
): ModalDialog {
    injectStyles("elevator-styles", PANEL_CSS);
    const content = createElement("div", "elevator-panel");
    levels.forEach((level, index) => {
        const button = createButton("", "", () => {
            dialog.close();
            ride(level);
        });
        const label = createElement("span", "", level.name);
        if (level === here) {
            label.append(createElement("small", "", "You are here"));
            button.setAttribute("aria-current", "location");
            button.disabled = true;
        } else if (!level.layout.stations.some(({ kind }) => isPlayable(kind))) {
            label.append(createElement("small", "", COMING_SOON));
            button.disabled = true;
        }
        button.append(createElement("b", "", String(index + 1)), label);
        content.append(button);
    });
    content.querySelector("button:enabled")?.setAttribute("autofocus", "");
    const dialog = new ModalDialog({
        title: "Elevator",
        closeLabel: "Close the elevator panel",
        widthPx: 550,
        content,
        isCloseKey: isElevatorKey,
        onClose,
    });
    return dialog;
}
