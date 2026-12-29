import {
    areSameRules,
    RuleChoice,
    RuleList,
    RuleOption,
    RuleSet,
    RuleValue,
    standardRules,
    versionRules,
    versionWith,
} from "../core/RuleOptions";
import { injectStyles } from "./factories/DialogStyles";
import { createButton, createElement } from "./factories/ModalDialog";

const PICKER_CSS = `
    .rule-picker { margin-top: 18px; padding-top: 4px; border-top: 1px solid var(--bj-border); }
    .rule-picker:focus { outline: none; }
    .rule-picker h3 { margin: 12px 0 4px; color: var(--bj-brass); font: 20px var(--bj-display-font); }
    .rule-picker p { margin: 4px 0 10px; color: var(--bj-muted); font-size: 14px; }
    .rule-picker .rule-picker-wait { color: var(--bj-mustard); font-size: 16px; }
    .rule-picker label { display: block; margin-top: 14px; font-size: 16px; }
    .rule-picker select {
        display: block; box-sizing: border-box; width: 100%; min-height: 44px; margin-top: 6px; padding: 8px 12px;
        border: 2px solid var(--bj-border); border-radius: var(--bj-control-radius);
        background-color: var(--bj-page); color: var(--bj-text); font: 16px var(--bj-font); color-scheme: dark;
    }
    .rule-picker select:focus-visible { outline: 2px solid var(--bj-accent); outline-offset: 2px; }
    .rule-picker select:disabled { opacity: 0.6; }
    .rule-picker button {
        min-height: 44px; margin: 14px 0 4px; padding: 10px 16px; border: 2px solid var(--bj-border);
        border-radius: var(--bj-control-radius); background-color: var(--bj-raised); font-size: 16px; cursor: pointer;
    }
    .rule-picker button:hover:enabled { background-color: var(--bj-hover); }
    .rule-picker button:disabled { opacity: 0.6; cursor: default; }
`;

const OWN_MIX = { id: "own-mix", name: "Your own mix" };

export interface RulePickerOptions<Rules extends RuleSet<Rules>> {
    readonly list: RuleList<Rules>;
    /** The rules in play. */
    readonly rules: Rules;
    /** False while a bet is undecided, because it has to end under the rules it was made under. */
    readonly canChange: boolean;
    /** Why the rules cannot change now. Left out, it is because of a bet. */
    readonly whyNot?: string;
    /** Called with every change, which counts at once. */
    readonly onChange: (rules: Rules) => void;
}

/** What to call these rules: the version they belong to, or the player's own mix. */
export function nameOfRules<Rules extends RuleSet<Rules>>(list: RuleList<Rules>, rules: Rules): string {
    return (versionWith(list, rules) ?? OWN_MIX).name;
}

/** Lets a player choose a named version of a game or change single rules. Any game's list of rules will do. */
export function createRulePicker<Rules extends RuleSet<Rules>>({
    list,
    rules: current,
    canChange,
    whyNot = "You have bets on the table. You can change the rules once they are decided or taken back.",
    onChange,
}: RulePickerOptions<Rules>): HTMLElement {
    injectStyles("rule-picker-styles", PICKER_CSS);
    const picker = createElement("section", "rule-picker");
    picker.append(createElement("h3", "", "Change the Rules"));
    picker.append(
        canChange
            ? createElement("p", "", "Play it the way you know it. Your choice is kept for this game.")
            : createElement("p", "rule-picker-wait", whyNot),
    );

    let rules = current;
    const change = (next: Rules): void => {
        rules = next;
        show();
        onChange(next);
    };

    const { versions } = list;
    const version =
        versions.length === 0
            ? null
            : addSelect(picker, {
                  name: "Version",
                  description: "The rules as they are in one part of the world.",
                  choices: [
                      ...versions.map(({ id, name }) => ({ value: id, name })),
                      { value: OWN_MIX.id, name: OWN_MIX.name },
                  ],
                  onPick: (id) => {
                      const picked = versions.find((candidate) => candidate.id === id);
                      // "Your own mix" only names what the single rules below already are.
                      change(picked === undefined ? rules : versionRules(list, picked));
                  },
              });
    const options = (Object.entries(list.options) as [keyof Rules & string, RuleOption<RuleValue>][]).map(
        ([id, option]) => ({
            id,
            select: addSelect(picker, { ...option, onPick: (value) => change({ ...rules, [id]: value }) }),
        }),
    );
    const standard = standardRules(list);
    const reset = createButton("", "Back to Standard Rules", () => change(standard));
    picker.append(reset);

    const show = (): void => {
        version?.show((versionWith(list, rules) ?? OWN_MIX).id);
        options.forEach(({ id, select }) => select.show(rules[id]));
        reset.disabled = !canChange || areSameRules(list, rules, standard);
        for (const { element } of [...(version === null ? [] : [version]), ...options.map(({ select }) => select)]) {
            element.disabled = !canChange;
        }
    };
    show();
    return picker;
}

interface SelectOptions<Value extends RuleValue> {
    readonly name: string;
    readonly description: string;
    readonly choices: readonly RuleChoice<Value>[];
    readonly onPick: (value: Value) => void;
}

/** Adds a labelled list to choose from, with a line that says what it changes. */
function addSelect<Value extends RuleValue>(
    parent: HTMLElement,
    { name, description, choices, onPick }: SelectOptions<Value>,
): { readonly element: HTMLSelectElement; readonly show: (value: RuleValue) => void } {
    const element = document.createElement("select");
    element.append(...choices.map((choice) => createElement("option", "", choice.name)));
    element.addEventListener("change", () => onPick(choices[element.selectedIndex].value));
    const line = createElement("p", "", description);
    line.id = `rule-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    element.setAttribute("aria-describedby", line.id);
    const label = createElement("label", "", name);
    label.append(element);
    parent.append(label, line);
    return {
        element,
        show: (value) => (element.selectedIndex = choices.findIndex((choice) => choice.value === value)),
    };
}
