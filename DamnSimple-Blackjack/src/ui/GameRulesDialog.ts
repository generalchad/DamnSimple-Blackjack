import { injectStyles } from "./factories/DialogStyles";
import { createElement, ModalDialog } from "./factories/ModalDialog";
import { isRulesKey } from "./Shortcuts";

const RULES_CSS = `
    .game-rules:focus-visible { outline: 2px solid var(--bj-accent); outline-offset: -4px; }
    .game-rules ul { margin: 0; padding: 0; list-style: none; }
    .game-rules li { position: relative; margin-bottom: 10px; padding-left: 24px; font-size: 16px; }
    .game-rules li::before {
        content: "";
        position: absolute;
        top: 5px;
        left: 2px;
        width: 12px;
        height: 12px;
        background-color: var(--bj-brass);
        clip-path: polygon(50% 0%, 61% 39%, 100% 50%, 61% 61%, 50% 100%, 39% 61%, 0% 50%, 39% 39%);
    }
`;

/** Shows how a game is played, a rule to a line. */
export function openGameRules(game: string, rules: readonly string[], onClose: () => void): ModalDialog {
    injectStyles("game-rules-styles", RULES_CSS);
    const content = createElement("div", "game-rules");
    const list = createElement("ul");
    list.append(...rules.map((rule) => createElement("li", "", rule)));
    content.append(list);
    // With the keyboard here, the arrow keys scroll rules that are longer than a phone's screen.
    content.tabIndex = 0;
    content.setAttribute("role", "region");
    content.setAttribute("aria-label", `How to play ${game}`);
    content.setAttribute("autofocus", "");
    return new ModalDialog({
        title: `${game} Rules`,
        closeLabel: "Close the rules",
        widthPx: 600,
        content,
        isCloseKey: isRulesKey,
        onClose,
    });
}
