import * as fs from "fs";
import * as path from "path";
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

const SRC_ROOT = path.resolve(__dirname, "../..");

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

const FORBIDDEN_IMPORT_PATTERNS: ReadonlyArray<{ label: string; pattern: RegExp }> = [
    { label: "BlackjackGame", pattern: /from\s+["'][^"']*BlackjackGame["']/ },
    { label: "GameActions", pattern: /from\s+["'][^"']*GameActions["']/ },
    { label: "src/game/rules", pattern: /from\s+["'][^"']*rules\// },
    { label: "@babylonjs", pattern: /from\s+["']@babylonjs\// },
    { label: "scenes/", pattern: /from\s+["'][^"']*scenes\// },
    { label: "ui/", pattern: /from\s+["'][^"']*ui\// },
];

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
        (relativeModulePath) => {
            const fullPath = path.join(SRC_ROOT, relativeModulePath);
            const source = fs.readFileSync(fullPath, "utf8");

            for (const { label, pattern } of FORBIDDEN_IMPORT_PATTERNS) {
                expect({ module: relativeModulePath, forbidden: label, matches: pattern.test(source) }).toEqual({
                    module: relativeModulePath,
                    forbidden: label,
                    matches: false,
                });
            }
        },
    );
});
