import { injectStyles } from "./factories/DialogStyles";
import { createButton, createElement, ModalDialog } from "./factories/ModalDialog";
import type { RuleSet } from "../core/RuleOptions";
import { createRulePicker, nameOfRules, RulePickerOptions } from "./RulePicker";
import { isRulesKey, isStationRulesKey } from "./Shortcuts";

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
    .game-rules-lead {
        display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px;
        margin-bottom: 14px; color: var(--bj-brass); font-size: 16px;
    }
    .game-rules-lead button {
        min-height: 44px; padding: 8px 16px; border: 2px solid var(--bj-border);
        border-radius: var(--bj-control-radius); background-color: var(--bj-raised); font-size: 16px; cursor: pointer;
    }
    .game-rules-lead button:hover { background-color: var(--bj-hover); }
`;

/** Shows how a game is played, a rule to a line. */
export function openGameRules(game: string, rules: readonly string[], onClose: () => void): ModalDialog {
    return openRules(game, [listRules(rules)], onClose);
}

/**
 * Shows how a game is played, and lets the player change its rules. The words follow each change. The choices come
 * after the words, so a line at the top says which rules these are and leads there.
 */
export function openChangeableRules<Rules extends RuleSet<Rules>>(
    game: string,
    describe: (rules: Rules) => readonly string[],
    options: RulePickerOptions<Rules>,
    onClose: () => void,
): ModalDialog {
    const list = listRules(describe(options.rules));
    const inPlay = createElement("span");
    const showName = (rules: Rules): void => {
        inPlay.textContent = `Rules in play: ${nameOfRules(options.list, rules)}`;
    };
    showName(options.rules);
    const picker = createRulePicker({
        ...options,
        onChange: (rules) => {
            list.replaceChildren(...Array.from(listRules(describe(rules)).children));
            showName(rules);
            options.onChange(rules);
        },
    });
    // It takes the keyboard too, even while bets keep the choices themselves switched off.
    picker.tabIndex = -1;
    const lead = createElement("div", "game-rules-lead");
    lead.append(
        inPlay,
        createButton("", "Change the Rules", () => {
            picker.scrollIntoView({ block: "start" });
            picker.focus({ preventScroll: true });
        }),
    );
    return openRules(game, [lead, list, picker], onClose);
}

function listRules(rules: readonly string[]): HTMLElement {
    const list = createElement("ul");
    list.append(...rules.map((rule) => createElement("li", "", rule)));
    return list;
}

function openRules(game: string, parts: readonly HTMLElement[], onClose: () => void): ModalDialog {
    injectStyles("game-rules-styles", RULES_CSS);
    const content = createElement("div", "game-rules");
    content.append(...parts);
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
        isCloseKey: (press) => isRulesKey(press) || isStationRulesKey(press),
        onClose,
    });
}
