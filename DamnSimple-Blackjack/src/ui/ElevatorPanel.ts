import type { CasinoLevel } from "../casino/floor/CasinoBuilding";
import { hasGames } from "../games/GameFiles";
import { injectStyles } from "./factories/DialogStyles";
import { createButton, createElement, ModalDialog } from "./factories/ModalDialog";
import { isElevatorKey } from "./Shortcuts";
import { COMING_SOON } from "./StationOffer";
import { Theme } from "./Theme";
import { prefersReducedMotion } from "../utils/ReducedMotion";

/** How long a pressed button is seen to light up before the panel makes way for the doors. */
const PRESS_MS = 350;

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
    .elevator-panel button[aria-current] b { border-color: var(--bj-accent); color: var(--bj-accent); }
    .elevator-panel button[aria-pressed="true"] { border-color: var(--bj-brass); }
    .elevator-panel button[aria-pressed="true"] b {
        background: ${Theme.color.bulbLit};
        border-color: ${Theme.color.signOrange};
        color: var(--bj-page);
        box-shadow: 0 0 18px 5px ${Theme.color.bulbGlow};
    }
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
    let departure: number | null = null;
    levels.forEach((level, index) => {
        const button = createButton("", "", () => {
            content.querySelectorAll("button").forEach((other) => (other.disabled = true));
            button.setAttribute("aria-pressed", "true");
            departure = window.setTimeout(
                () => {
                    departure = null;
                    dialog.close();
                    ride(level);
                },
                prefersReducedMotion() ? 0 : PRESS_MS,
            );
        });
        const label = createElement("span", "", level.name);
        if (level === here) {
            label.append(createElement("small", "", "You are here"));
            button.setAttribute("aria-current", "location");
            button.disabled = true;
        } else if (!hasGames(level.layout)) {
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
        onClose: () => {
            // Closing the panel by hand takes the press back.
            if (departure !== null) {
                window.clearTimeout(departure);
            }
            onClose();
        },
    });
    return dialog;
}
