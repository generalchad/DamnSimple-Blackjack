#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

const FORBIDDEN_TOKENS = [
    "better-sqlite3",
    "better_sqlite3.node",
    "ws/lib/websocket-server",
    "server/src/",
];

const bundlePath = process.argv[2]
    ? path.resolve(process.argv[2])
    : path.resolve(__dirname, "..", "dist", "bundle.js");

if (!fs.existsSync(bundlePath)) {
    console.error(`Bundle not found: ${bundlePath}`);
    process.exit(1);
}

const bundleText = fs.readFileSync(bundlePath, "utf8");
const normalizedText = bundleText.replace(/\\+/g, "/");

const matchedTokens = FORBIDDEN_TOKENS.filter(
    (token) => bundleText.includes(token) || normalizedText.includes(token)
);

if (matchedTokens.length > 0) {
    console.error(
        `Multiplayer isolation check failed for ${bundlePath}: found forbidden token(s):`
    );
    for (const token of matchedTokens) {
        console.error(`  - ${token}`);
    }
    process.exit(1);
}

const byteSize = fs.statSync(bundlePath).size;
console.log(
    `Multiplayer isolation check passed: ${bundlePath} (${byteSize} bytes)`
);
