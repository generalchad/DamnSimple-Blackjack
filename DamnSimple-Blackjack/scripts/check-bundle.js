#!/usr/bin/env node
"use strict";

const { readBundleFiles } = require("./bundle-files");

// Each allows 10% growth from the build that split the games into files.
const BUNDLE_BUDGET = 1_175_473;
const ENGINE_BUDGET = 901_060;
const GAME_BUDGET = 212_253;
// Debug commands, the casino floor until it opens to players, and the map editor.
const FORBIDDEN_TOKENS = ["debugStartSplitHand", "conciergeCanopy", "casino-editor"];

function budgetFor(name) {
    if (!name.startsWith("game-")) {
        return BUNDLE_BUDGET;
    }
    return name.startsWith("game-engine.") ? ENGINE_BUDGET : GAME_BUDGET;
}

try {
    for (const { name, bytes, text } of readBundleFiles(process.argv[2])) {
        const size = `${name} (${bytes} bytes, budget ${budgetFor(name)} bytes)`;
        if (bytes > budgetFor(name)) {
            throw new Error(`Too large: ${size}`);
        }
        const found = FORBIDDEN_TOKENS.filter((token) => text.includes(token));
        if (found.length > 0) {
            throw new Error(`${name} holds code that must not ship: ${found.join(", ")}`);
        }
        console.log(`Bundle check passed: ${size}`);
    }
} catch (error) {
    console.error(`Bundle check failed: ${error.message}`);
    process.exit(1);
}
