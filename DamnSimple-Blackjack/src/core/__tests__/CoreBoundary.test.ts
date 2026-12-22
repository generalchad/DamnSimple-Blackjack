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
import { resolvedImports } from "./moduleBoundaries";

const CORE_MODULES = [
    "core/index.ts",
    "core/storage/KeyValueStorage.ts",
    "game/Card.ts",
    "game/Deck.ts",
    "game/HandManager.ts",
    "game/PlayerFunds.ts",
    "game/animation.ts",
    "utils/Logger.ts",
] as const;

const FORBIDDEN_IMPORTS = [/^@babylonjs\//, /^(?:scenes|ui)\//, /^game\/(?:BlackjackGame|GameActions|rules\/.*)$/];

const forbiddenImports = (modulePath: string, source?: string): string[] =>
    resolvedImports(modulePath, source).filter((name) => FORBIDDEN_IMPORTS.some((pattern) => pattern.test(name)));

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

    it.each(CORE_MODULES)(
        "%s does not import BlackjackGame, GameActions, rules, Babylon, scenes, or UI modules",
        (modulePath) => {
            expect(forbiddenImports(modulePath)).toEqual([]);
        },
    );

    it("flags forbidden imports across import forms", () => {
        const source = [
            'import "@babylonjs/core";',
            'export { Theme } from "../ui/Theme";',
            'import type { BlackjackGame } from "./BlackjackGame";',
            'const actions = require("./GameActions");',
            'const payouts = import("./rules/Payouts");',
            'import { Card } from "./Card";',
        ].join("\n");

        expect(forbiddenImports("game/Example.ts", source).sort()).toEqual([
            "@babylonjs/core",
            "game/BlackjackGame",
            "game/GameActions",
            "game/rules/Payouts",
            "ui/Theme",
        ]);
    });
});
