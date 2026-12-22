import { listModules, resolvedImports } from "../../core/__tests__/moduleBoundaries";

const GAME_MAY_IMPORT = [/^game\//, /^core\//, /^utils\//, /^Constants$/];
const RULES_MAY_IMPORT = [/^game\/rules\//, /^game\/(?:Card|GameState)$/, /^Constants$/];

const outside = (allowed: RegExp[], imports: string[]): string[] =>
    imports.filter((name) => !allowed.some((pattern) => pattern.test(name)));

const GAME_MODULES = listModules("game");
const RULE_MODULES = listModules("game/rules");

describe("Game module boundaries", () => {
    it("discovers the production modules", () => {
        expect(GAME_MODULES).toEqual(expect.arrayContaining(["game/BlackjackGame.ts", "game/actions/DealerAI.ts"]));
        expect(RULE_MODULES).toContain("game/rules/Payouts.ts");
        expect(GAME_MODULES.filter((name) => name.includes("__tests__"))).toEqual([]);
    });

    it.each(GAME_MODULES)("%s imports only the game, core, utils and Constants", (name) => {
        expect(outside(GAME_MAY_IMPORT, resolvedImports(name))).toEqual([]);
    });

    it.each(RULE_MODULES)("%s imports only cards, result enums, Constants and other rules", (name) => {
        expect(outside(RULES_MAY_IMPORT, resolvedImports(name))).toEqual([]);
    });

    it("flags every import form that leaves the allowed folders", () => {
        const source = [
            'import "@babylonjs/core";',
            'import { Theme } from "../ui/Theme";',
            'import type { GameScene } from "../scenes/GameScene";',
            'const scene = import("../scenes/SettingsScene");',
            'const fs = require("node:fs");',
            'import { Card } from "./Card";',
        ].join("\n");

        expect(outside(GAME_MAY_IMPORT, resolvedImports("game/Example.ts", source)).sort()).toEqual([
            "@babylonjs/core",
            "node:fs",
            "scenes/GameScene",
            "scenes/SettingsScene",
            "ui/Theme",
        ]);
    });

    it("flags a rule that reaches into round flow or storage", () => {
        const source = 'import { GameStorage } from "../GameStorage"; import { Payouts } from "./Payouts";';
        expect(outside(RULES_MAY_IMPORT, resolvedImports("game/rules/Example.ts", source))).toEqual([
            "game/GameStorage",
        ]);
    });
});
