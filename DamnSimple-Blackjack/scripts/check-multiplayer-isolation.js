#!/usr/bin/env node
"use strict";

const { readBundleFiles } = require("./bundle-files");

const FORBIDDEN_TOKENS = ["better-sqlite3", "better_sqlite3.node", "ws/lib/websocket-server", "server/src/"];

try {
    for (const { name, bytes, text } of readBundleFiles(process.argv[2])) {
        const normalizedText = text.replace(/\\+/g, "/");
        const found = FORBIDDEN_TOKENS.filter((token) => text.includes(token) || normalizedText.includes(token));
        if (found.length > 0) {
            throw new Error(`${name} holds server code: ${found.join(", ")}`);
        }
        console.log(`Multiplayer isolation check passed: ${name} (${bytes} bytes)`);
    }
} catch (error) {
    console.error(`Multiplayer isolation check failed: ${error.message}`);
    process.exit(1);
}
