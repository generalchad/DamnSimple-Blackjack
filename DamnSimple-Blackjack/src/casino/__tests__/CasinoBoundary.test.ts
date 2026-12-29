import { Linter } from "eslint";
import { parser } from "typescript-eslint";
import { listModules, readModule, resolvedImports } from "../../core/__tests__/moduleBoundaries";

const FLOOR_MODULE = /^casino\/(floor|editor|motion)\//;
const RULES_MODULE = /^(games\/[^/]+\/rules)\//;
/** The simulator, which every game with balls or discs plays its shots with. */
const MOTION_FOLDER = "casino/motion";
const SHARED_PURE_MODULES = [
    "core/Match",
    "core/Money",
    "core/RandomInt",
    "core/RuleOptions",
    "core/SharedBets",
    "core/dice/Dice",
    "core/dice/DiceMotion",
    "core/dice/Toss",
    "game/Card",
    "utils/Logger",
    "utils/amounts",
    "utils/isRecord",
];

const linter = new Linter();

/** Whether a floor or rules module may import a name: its own folder, or a pure shared module. */
function mayImport(modulePath: string, name: string): boolean {
    const ownFolder = RULES_MODULE.exec(modulePath)?.[1] ?? FLOOR_MODULE.exec(modulePath)?.[0].slice(0, -1);
    // The map editor builds on the floor, and the floor knows nothing of the editor.
    const shared = ownFolder === "casino/editor" ? "casino/floor" : MOTION_FOLDER;
    const folders = RULES_MODULE.test(modulePath) || ownFolder === "casino/editor" ? [ownFolder, shared] : [ownFolder];
    return folders.some((folder) => name.startsWith(`${folder}/`)) || SHARED_PURE_MODULES.includes(name);
}

/**
 * Names a module uses without declaring or importing them, beyond what the language itself
 * defines. That covers every browser and Node global without listing any.
 */
function hostGlobals(source: string): string[] {
    return linter
        .verify(source, {
            linterOptions: { noInlineConfig: true },
            languageOptions: { parser, ecmaVersion: 2020, parserOptions: { lib: ["es2020"] } },
            rules: {
                "no-undef": ["error", { typeof: true }],
                "no-restricted-globals": ["error", "globalThis"],
            },
        })
        .map(({ message }) => message);
}

function violations(modulePath: string, source: string): string[] {
    return [
        ...resolvedImports(modulePath, source)
            .filter((name) => !mayImport(modulePath, name))
            .map((name) => `${modulePath} imports ${name}`),
        ...hostGlobals(source).map((message) => `${modulePath}: ${message}`),
    ];
}

describe("Casino module boundaries", () => {
    it("keeps floor math, map editing and every game's rules free of rendering, the browser and other games", () => {
        const pureModules = listModules("").filter((name) => FLOOR_MODULE.test(name) || RULES_MODULE.test(name));
        expect(pureModules.flatMap((name) => violations(name, readModule(name)))).toEqual([]);
    });
});

describe("Casino boundary guard fixtures", () => {
    const ROULETTE = "games/roulette/rules/Example.ts";
    const FLOOR = "casino/floor/Example.ts";

    it.each([
        ["Babylon", 'import "@babylonjs/core";', "@babylonjs/core"],
        ["a scene", 'import type { GameScene } from "../../../scenes/GameScene";', "scenes/GameScene"],
        ["the UI", 'export { Theme } from "../../../ui/Theme";', "ui/Theme"],
        ["the server", 'const db = require("../../../../../server/src/db/Database");', "../../server/src/db/Database"],
        ["another game's rules", 'import { spin } from "../../slots/rules/Spin";', "games/slots/rules/Spin"],
        ["its own station", 'const station = import("../RouletteStation");', "games/roulette/RouletteStation"],
        ["storage", 'import "../../../core/storage/CasinoWalletStorage";', "core/storage/CasinoWalletStorage"],
        ["a package", 'import * as fs from "node:fs";', "node:fs"],
    ])("stops a game's rules importing %s", (_what, source, name) => {
        expect(violations(ROULETTE, source)).toEqual(expect.arrayContaining([`${ROULETTE} imports ${name}`]));
    });

    it("stops floor math importing a scene or a game", () => {
        const source = 'import "../CasinoFloorScene"; import "../../games/slots/rules/Spin";';
        expect(violations(FLOOR, source)).toEqual([
            `${FLOOR} imports casino/CasinoFloorScene`,
            `${FLOOR} imports games/slots/rules/Spin`,
        ]);
    });

    it("lets the map editor use the floor, but not the other way round", () => {
        expect(violations("casino/editor/Example.ts", 'import "../floor/CasinoMap";')).toEqual([]);
        expect(violations(FLOOR, 'import "../editor/MapHistory";')).toEqual([
            `${FLOOR} imports casino/editor/MapHistory`,
        ]);
    });

    it.each([
        ["window", "window.innerWidth"],
        ["document", 'document.createElement("div")'],
        ["localStorage", 'localStorage.getItem("x")'],
        ["fetch", 'fetch("/api")'],
        ["HTMLElement", "{} as HTMLElement"],
        ["process", "process.env.HOME"],
        ["navigator", "typeof navigator"],
        ["globalThis", 'globalThis["document"]'],
    ])("flags the host global %s", (name, expression) => {
        expect(violations(FLOOR, `export const value = ${expression};`)).toEqual([expect.stringContaining(name)]);
    });

    it("accepts pure code that uses its own folder, shared helpers and the language", () => {
        const source = `
            import { Odds, winningsAtOdds } from "../../../core/Money";
            import { Card } from "../../../game/Card";
            import { WHEEL } from "./Wheel";
            /** Pays a window or document bet; the words are only prose. */
            export function settle(stakes: ReadonlyMap<string, number>, odds: Readonly<Record<string, Odds>>): number {
                const status = Array.from(stakes, ([zone, cents]) => winningsAtOdds(cents, odds[zone]));
                return Math.max(0, ...status) + WHEEL.length + ([] as Card[]).length;
            }
        `;
        expect(violations(ROULETTE, source)).toEqual([]);
    });
});
