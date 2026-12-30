import { BET_CHIPS } from "../BetChips";
import {
    feltShortcut,
    KeyPress,
    belongsToFocused,
    bettingShortcut,
    isElevatorKey,
    isStationRulesKey,
    stationShortcut,
    isFloorMapKey,
    isShortcutPress,
    matchShortcut,
    slotShortcut,
    welcomeShortcut,
} from "../Shortcuts";

function press(key: string, extra: Partial<KeyPress> = {}): KeyPress {
    return { key, code: "", shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, repeat: false, ...extra };
}

describe("isShortcutPress", () => {
    it("takes a key on its own, or with Shift", () => {
        expect(isShortcutPress(press("w"))).toBe(true);
        expect(isShortcutPress(press("W", { shiftKey: true }))).toBe(true);
    });

    it.each(["ctrlKey", "altKey", "metaKey", "repeat"] as const)("leaves a press with %s alone", (flag) => {
        expect(isShortcutPress(press("r", { [flag]: true }))).toBe(false);
    });
});

describe("belongsToFocused", () => {
    const element = (tagName: string, isContentEditable = false) => ({ tagName, isContentEditable });

    it.each(["INPUT", "TEXTAREA", "SELECT"])("gives every key to a focused %s", (tag) => {
        expect(belongsToFocused(press("w"), element(tag))).toBe(true);
    });

    it("gives every key to editable text", () => {
        expect(belongsToFocused(press("1"), element("DIV", true))).toBe(true);
    });

    it("gives a focused button only the keys that press it", () => {
        expect(belongsToFocused(press("Enter"), element("BUTTON"))).toBe(true);
        expect(belongsToFocused(press(" "), element("BUTTON"))).toBe(true);
        expect(belongsToFocused(press("w"), element("BUTTON"))).toBe(false);
    });

    it("leaves keys to the game when the table, the page or nothing has focus", () => {
        expect(belongsToFocused(press("Enter"), element("CANVAS"))).toBe(false);
        expect(belongsToFocused(press("Enter"), element("BODY"))).toBe(false);
        expect(belongsToFocused(press("Enter"), null)).toBe(false);
    });
});

describe("welcomeShortcut", () => {
    it("sits down on Enter or Space and joins on J", () => {
        expect(welcomeShortcut(press("Enter"))).toBe("sitDown");
        expect(welcomeShortcut(press(" "))).toBe("sitDown");
        expect(welcomeShortcut(press("j"))).toBe("join");
        expect(welcomeShortcut(press("J", { shiftKey: true }))).toBe("join");
        expect(welcomeShortcut(press("w"))).toBeNull();
    });
});

describe("stationShortcut", () => {
    it("sits down on E and joins on Q, and takes the keys of the welcome sign too", () => {
        expect(stationShortcut(press("e"))).toBe("sitDown");
        expect(stationShortcut(press("Enter"))).toBe("sitDown");
        expect(stationShortcut(press("Q", { shiftKey: true }))).toBe("join");
        expect(stationShortcut(press("j"))).toBe("join");
        expect(stationShortcut(press("r"))).toBeNull();
    });

    it("shows the rules on F, which leaves R for a game of the player's own", () => {
        expect(isStationRulesKey(press("f"))).toBe(true);
        expect(isStationRulesKey(press("r"))).toBe(false);
    });
});

it("uses E inside the elevator without taking the floor map key", () => {
    expect(isElevatorKey(press("e"))).toBe(true);
    expect(isElevatorKey(press("E", { shiftKey: true }))).toBe(true);
    expect(isElevatorKey(press("m"))).toBe(false);
});

describe("isFloorMapKey", () => {
    it("is M, with or without Shift or Caps Lock", () => {
        expect(isFloorMapKey(press("m"))).toBe(true);
        expect(isFloorMapKey(press("M", { shiftKey: true }))).toBe(true);
        expect(isFloorMapKey(press("n"))).toBe(false);
    });

    it("clashes with no key of the welcome sign, the floor's card or the betting panel", () => {
        expect(welcomeShortcut(press("m"))).toBeNull();
        expect(bettingShortcut(press("m"))).toBeNull();
    });
});

describe("slotShortcut", () => {
    it.each([
        [" ", { action: "spin" }],
        ["Enter", { action: "spin" }],
        ["+", { action: "change", chips: 1 }],
        ["=", { action: "change", chips: 1 }],
        ["ArrowUp", { action: "change", chips: 1 }],
        ["-", { action: "change", chips: -1 }],
        ["ArrowDown", { action: "change", chips: -1 }],
        ["1", { action: "change", chips: 1 }],
        ["3", { action: "change", chips: 10 }],
        ["5", { action: "change", chips: 100 }],
        ["6", null],
        ["Backspace", { action: "clear" }],
        ["R", { action: "rules" }],
        ["q", { action: "leave" }],
        ["m", { action: "openMap" }],
        ["x", null],
    ])("reads %p as %p", (key, shortcut) => {
        expect(slotShortcut(press(key))).toEqual(shortcut);
    });

    it("takes a chip back with Shift, whatever that makes the key type", () => {
        const shifted = press("$", { code: "Digit4", shiftKey: true });
        expect(slotShortcut(shifted)).toEqual({ action: "change", chips: -25 });
    });
});

describe("feltShortcut", () => {
    it.each([
        [" ", { action: "add" }],
        ["+", { action: "add" }],
        ["=", { action: "add" }],
        ["-", { action: "remove" }],
        ["Backspace", { action: "clear" }],
        ["Delete", { action: "clear" }],
        ["Enter", { action: "play" }],
        ["ArrowLeft", { action: "move", right: -1, up: 0 }],
        ["ArrowRight", { action: "move", right: 1, up: 0 }],
        ["ArrowUp", { action: "move", right: 0, up: 1 }],
        ["ArrowDown", { action: "move", right: 0, up: -1 }],
        ["R", { action: "rules" }],
        ["q", { action: "leave" }],
        ["m", { action: "openMap" }],
        ["x", null],
        ["9", null],
    ])("reads %p as %p", (key, shortcut) => {
        expect(feltShortcut(press(key))).toEqual(shortcut);
    });

    it("picks each chip by its number", () => {
        BET_CHIPS.forEach((_, chip) => {
            expect(feltShortcut(press(`${chip + 1}`))).toEqual({ action: "pickChip", chip });
        });
    });
});

describe("bettingShortcut", () => {
    it("adds each chip by its number, and takes it off with Shift", () => {
        BET_CHIPS.forEach((_, chip) => {
            const code = `Digit${chip + 1}`;
            expect(bettingShortcut(press(`${chip + 1}`, { code }))).toEqual({ action: "addChip", chip });
            expect(bettingShortcut(press("!", { code, shiftKey: true }))).toEqual({ action: "removeChip", chip });
        });
    });

    it("goes by position on a layout whose digit row types symbols first", () => {
        expect(bettingShortcut(press("&", { code: "Digit1" }))).toEqual({ action: "addChip", chip: 0 });
    });

    it("takes digits from the number pad, but not its arrows and End", () => {
        expect(bettingShortcut(press("2", { code: "Numpad2" }))).toEqual({ action: "addChip", chip: 1 });
        expect(bettingShortcut(press("End", { code: "Numpad1" }))).toBeNull();
    });

    it("ignores numbers with no chip", () => {
        expect(bettingShortcut(press("0", { code: "Digit0" }))).toBeNull();
        expect(bettingShortcut(press("9", { code: "Digit9" }))).toBeNull();
        expect(bettingShortcut(press(`${BET_CHIPS.length + 1}`))).toBeNull();
    });

    it.each([
        ["-", { action: "removeChip", chip: 0 }],
        ["Backspace", { action: "clear" }],
        ["Delete", { action: "clear" }],
        ["Enter", { action: "confirm" }],
        ["p", { action: "pass" }],
        ["r", { action: "sameBet" }],
    ])("maps %s", (key, shortcut) => {
        expect(bettingShortcut(press(key))).toEqual(shortcut);
    });

    it("leaves the action keys, and Q for Leave, to the action buttons", () => {
        for (const key of ["w", "s", "a", "e", "f", "d", "q"]) {
            expect(bettingShortcut(press(key))).toBeNull();
        }
    });
});

describe("matchShortcut", () => {
    it("aims with the arrows, faster with Shift, and nudges with the letters beside them", () => {
        expect(matchShortcut(press("ArrowLeft"))).toEqual({ action: "move", right: -1, up: 0, isFast: false });
        expect(matchShortcut(press("ArrowUp", { shiftKey: true }))).toEqual({
            action: "move",
            right: 0,
            up: 1,
            isFast: true,
        });
        expect(matchShortcut(press("d"))).toEqual({ action: "nudge", right: 1, up: 0 });
    });

    it.each([
        ["Enter", "main"],
        [" ", "main"],
        ["x", "extra"],
        ["p", "players"],
        ["r", "rules"],
        ["q", "leave"],
        ["m", "openMap"],
    ])("reads %s as %s", (key, action) => {
        expect(matchShortcut(press(key))).toEqual({ action });
    });

    it.each([
        ["e", 1],
        ["PageUp", 1],
        ["f", -1],
        ["PageDown", -1],
    ])("raises or lowers the cue with %s", (key, up) => {
        expect(matchShortcut(press(key))).toEqual({ action: "tilt", up });
    });

    it("leaves other keys alone", () => {
        expect(matchShortcut(press("z"))).toBeNull();
    });
});
