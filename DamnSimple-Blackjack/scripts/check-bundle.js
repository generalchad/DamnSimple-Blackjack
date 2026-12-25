#!/usr/bin/env node
"use strict";

const { readBundleFiles } = require("./bundle-files");

// Each allows 10% growth from the build that first made the file.
const BUNDLE_BUDGET = 1_175_473;
const ENGINE_BUDGET = 901_060;
const GAME_BUDGETS = { shared: 45_376, blackjack: 190_477, baccarat: 28_558, slots: 25_203 };
// Debug commands, the casino floor until it opens to players, and the map editor.
const FORBIDDEN_TOKENS = ["debugStartSplitHand", "conciergeCanopy", "casino-editor"];

function budgetFor(name) {
    if (!name.startsWith("game-")) {
        return BUNDLE_BUDGET;
    }
    if (name.startsWith("game-engine.")) {
        return ENGINE_BUDGET;
    }
    const game = /^game-([a-z]+)\./.exec(name)?.[1];
    if (!Object.hasOwn(GAME_BUDGETS, game)) {
        throw new Error(`${name} has no size budget`);
    }
    return GAME_BUDGETS[game];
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
