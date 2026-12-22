import {
    Card,
    Suit,
    Rank,
    Deck,
    HandManager,
    PlayerFunds,
    KeyValueStorage,
    NOOP_ANIMATION_SINK,
    Logger,
    LogLevel,
} from "../index";
import { reachableImports, resolvedImports } from "./moduleBoundaries";

/** Card-game building blocks that know nothing about Blackjack, on top of `core/` and `utils/`. */
const CORE_MAY_REACH = [/^(?:core|utils)\//, /^game\/(?:Card|Deck|HandManager|PlayerFunds|animation)$/];

describe("Core barrel and import boundaries", () => {
    it("re-exports all game-agnostic core building blocks from src/core/index.ts", () => {
        expect(Card).toBeDefined();
        expect(Suit).toBeDefined();
        expect(Rank).toBeDefined();
        expect(Deck).toBeDefined();
        expect(HandManager).toBeDefined();
        expect(PlayerFunds).toBeDefined();
        expect(KeyValueStorage).toBeDefined();
        expect(NOOP_ANIMATION_SINK).toBeDefined();
        expect(Logger).toBeDefined();
        expect(LogLevel).toBeDefined();
    });

    it("reaches no Blackjack, rendering or browser module, however indirectly", () => {
        const reached = reachableImports("core/index.ts");

        expect(reached).toEqual(expect.arrayContaining(["game/Deck", "core/storage/KeyValueStorage", "utils/Logger"]));
        expect(reached.filter((name) => !CORE_MAY_REACH.some((pattern) => pattern.test(name)))).toEqual([]);
    });

    it("follows imports through other modules", () => {
        const reached = reachableImports("game/SoloTableSession.ts");

        expect(resolvedImports("game/SoloTableSession.ts")).not.toContain("game/rules/Payouts");
        expect(reached).toContain("game/rules/Payouts");
    });

    it("sees every import form", () => {
        const source = [
            'import "@babylonjs/core";',
            'export { Theme } from "../ui/Theme";',
            'import type { BlackjackGame } from "./BlackjackGame";',
            'const actions = require("./GameActions");',
            'const payouts = import("./rules/Payouts");',
        ].join("\n");

        expect(resolvedImports("game/Example.ts", source).sort()).toEqual([
            "@babylonjs/core",
            "game/BlackjackGame",
            "game/GameActions",
            "game/rules/Payouts",
            "ui/Theme",
        ]);
    });
});
