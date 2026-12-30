import { BET_CHIPS, SLOT_CHIPS } from "./BetChips";
import type { MatchCommand } from "./MatchView";

/** The parts of a `KeyboardEvent` that decide what a key press does. */
export type KeyPress = Pick<KeyboardEvent, "key" | "code" | "shiftKey" | "ctrlKey" | "altKey" | "metaKey" | "repeat">;

export type WelcomeShortcut = "sitDown" | "join";

/** What a player can ask of a slot machine. A change of the stake is in chips, below zero to take some back. */
export type SlotCommand =
    { readonly action: "spin" | "clear" | "rules" | "leave" | "openMap" } | { action: "change"; chips: number };

/** `chip` is an index into `BET_CHIPS`. */
export type BettingShortcut =
    { action: "addChip" | "removeChip"; chip: number } | { action: "clear" | "confirm" | "pass" | "sameBet" };

const TYPING_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);
const PRESSABLE_TAGS = new Set(["BUTTON", "A"]);

/**
 * True for a fresh press of a key on its own. Chords such as Ctrl+R belong to the browser. A
 * held key does nothing more, so Enter cannot sit the player down and then place their bet.
 */
export function isShortcutPress(press: KeyPress): boolean {
    return !press.repeat && !press.ctrlKey && !press.altKey && !press.metaKey;
}

/** True when the focused page element should get the key: any key for a field, Enter or Space for a button. */
export function belongsToFocused(
    press: KeyPress,
    focused: Pick<HTMLElement, "tagName" | "isContentEditable"> | null,
): boolean {
    if (focused === null) {
        return false;
    }
    if (TYPING_TAGS.has(focused.tagName) || focused.isContentEditable) {
        return true;
    }
    return PRESSABLE_TAGS.has(focused.tagName) && (press.key === "Enter" || press.key === " ");
}

/** What a key does on the welcome sign. */
export function welcomeShortcut(press: KeyPress): WelcomeShortcut | null {
    switch (press.key.toLowerCase()) {
        case "enter":
        case " ":
            return "sitDown";
        case "j":
            return "join";
        default:
            return null;
    }
}

/** What a key does at a station on the casino floor. The keys lie under the hand that walks. */
export function stationShortcut(press: KeyPress): WelcomeShortcut | null {
    switch (press.key.toLowerCase()) {
        case "e":
            return "sitDown";
        case "q":
            return "join";
        default:
            return welcomeShortcut(press);
    }
}

export function isElevatorKey(press: KeyPress): boolean {
    return press.key.toLowerCase() === "e";
}

export function isFloorMapKey(press: KeyPress): boolean {
    return press.key.toLowerCase() === "m";
}

/** Changes between the player's own eyes and the view from behind them, on the casino floor. */
export function isViewKey(press: KeyPress): boolean {
    return press.key.toLowerCase() === "v";
}

/** Changes between the player's own eyes and the view from above, at a table. */
export function isTableViewKey(press: KeyPress): boolean {
    return press.key.toLowerCase() === "t";
}

/** Shows the rules of the game in front of the player on the casino floor. R is for a game of their own. */
export function isStationRulesKey(press: KeyPress): boolean {
    return press.key.toLowerCase() === "f";
}

/** Shows the rules at a table. */
export function isRulesKey(press: KeyPress): boolean {
    return press.key.toLowerCase() === "r";
}

/** What a key does on the betting panel. */
export function bettingShortcut(press: KeyPress): BettingShortcut | null {
    const chip = chipIndex(press);
    if (chip !== null) {
        return { action: press.shiftKey ? "removeChip" : "addChip", chip };
    }
    switch (press.key.toLowerCase()) {
        case "-":
            return { action: "removeChip", chip: 0 };
        case "backspace":
        case "delete":
            return { action: "clear" };
        case "enter":
            return { action: "confirm" };
        case "p":
            return { action: "pass" };
        case "r":
            return { action: "sameBet" };
        default:
            return null;
    }
}

/** What a key does at a slot machine. */
export function slotShortcut(press: KeyPress): SlotCommand | null {
    const chip = chipIndex(press, SLOT_CHIPS.length);
    if (chip !== null) {
        const { value } = SLOT_CHIPS[chip];
        return { action: "change", chips: press.shiftKey ? -value : value };
    }
    switch (press.key.toLowerCase()) {
        case " ":
        case "enter":
            return { action: "spin" };
        // The plus sign shares a key with the equals sign on many keyboards.
        case "+":
        case "=":
        case "arrowup":
            return { action: "change", chips: 1 };
        case "-":
        case "arrowdown":
            return { action: "change", chips: -1 };
        case "backspace":
        case "delete":
            return { action: "clear" };
        case "q":
            return { action: "leave" };
    }
    if (isRulesKey(press)) {
        return { action: "rules" };
    }
    return isFloorMapKey(press) ? { action: "openMap" } : null;
}

/** `chip` is an index into `BET_CHIPS`. `right` and `up` are the way to the next spot, as the player sees it. */
export type FeltShortcut =
    | { action: "pickChip"; chip: number }
    | { action: "move"; right: number; up: number }
    | { action: "add" | "remove" | "clear" | "play" | "rules" | "leave" | "openMap" };

const ARROWS: Readonly<Record<string, readonly [right: number, up: number]>> = {
    arrowleft: [-1, 0],
    arrowright: [1, 0],
    arrowup: [0, 1],
    arrowdown: [0, -1],
};

/** What a key does at a table where players bet on spots of the felt. */
export function feltShortcut(press: KeyPress): FeltShortcut | null {
    const chip = chipIndex(press);
    if (chip !== null) {
        return { action: "pickChip", chip };
    }
    const key = press.key.toLowerCase();
    if (key in ARROWS) {
        const [right, up] = ARROWS[key];
        return { action: "move", right, up };
    }
    switch (key) {
        case " ":
        case "+":
        case "=":
            return { action: "add" };
        case "-":
            return { action: "remove" };
        case "backspace":
        case "delete":
            return { action: "clear" };
        case "enter":
            return { action: "play" };
        case "q":
            return { action: "leave" };
    }
    if (isRulesKey(press)) {
        return { action: "rules" };
    }
    return isFloorMapKey(press) ? { action: "openMap" } : null;
}

const NUDGES: Readonly<Record<string, readonly [right: number, up: number]>> = {
    a: [-1, 0],
    d: [1, 0],
    w: [0, 1],
    s: [0, -1],
};

/** What a key does at a board where a match is played. */
export function matchShortcut(press: KeyPress): MatchCommand | null {
    const key = press.key.toLowerCase();
    if (key in ARROWS) {
        const [right, up] = ARROWS[key];
        return { action: "move", right, up, isFast: press.shiftKey };
    }
    if (key in NUDGES) {
        const [right, up] = NUDGES[key];
        return { action: "nudge", right, up };
    }
    switch (key) {
        case " ":
        case "enter":
            return { action: "main" };
        case "x":
            return { action: "extra" };
        case "c":
            return { action: "lean" };
        case "e":
        case "pageup":
            return { action: "tilt", up: 1 };
        case "f":
        case "pagedown":
            return { action: "tilt", up: -1 };
        case "t":
            return { action: "look", from: "above" };
        case "v":
            return { action: "look", from: "outside" };
        case "p":
            return { action: "players" };
        case "q":
            return { action: "leave" };
    }
    if (isRulesKey(press)) {
        return { action: "rules" };
    }
    return isFloorMapKey(press) ? { action: "openMap" } : null;
}

/**
 * The chip a number key stands for. The digit row goes by position, because Shift changes what
 * those keys type and some layouts need Shift to type a digit at all.
 */
function chipIndex(press: KeyPress, chipCount = BET_CHIPS.length): number | null {
    const digit = /^Digit(\d)$/.exec(press.code)?.[1] ?? press.key;
    const index = /^\d$/.test(digit) ? Number(digit) - 1 : -1;
    return index >= 0 && index < chipCount ? index : null;
}
