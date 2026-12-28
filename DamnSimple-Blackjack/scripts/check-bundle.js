#!/usr/bin/env node
"use strict";

const { readBundleFiles } = require("./bundle-files");

// Each allows 10% growth from the build that last set it.
const BUNDLE_BUDGET = 1_175_473;
const ENGINE_BUDGET = 901_060;
const GAME_BUDGETS = {
    shared: 108_628,
    floor: 60_800,
    cashier: 4_064,
    blackjack: 173_230,
    baccarat: 21_705,
    slots: 16_729,
};
// Debug commands, the map editor, and the Craps table, which is not open to players yet.
const FORBIDDEN_TOKENS = ["debugStartSplitHand", "casino-editor", "crapsCamera"];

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
