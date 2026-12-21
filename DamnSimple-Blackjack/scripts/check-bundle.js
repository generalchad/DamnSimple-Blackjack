#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

// Allow 10% growth from the 6,222,028-byte production build at 84e1519.
const MAX_BUNDLE_BYTES = 6_844_230;
const FORBIDDEN_TOKEN = "debugStartSplitHand";

const bundlePath = process.argv[2]
    ? path.resolve(process.argv[2])
    : path.resolve(__dirname, "..", "dist", "bundle.js");

try {
    const byteSize = fs.statSync(bundlePath).size;
    if (byteSize > MAX_BUNDLE_BYTES) {
        console.error(`Bundle too large: ${bundlePath} (${byteSize} bytes, budget ${MAX_BUNDLE_BYTES} bytes)`);
        process.exit(1);
    }
    if (fs.readFileSync(bundlePath, "utf8").includes(FORBIDDEN_TOKEN)) {
        console.error(`Bundle check failed for ${bundlePath}: found forbidden token ${FORBIDDEN_TOKEN}`);
        process.exit(1);
    }
    console.log(`Bundle check passed: ${bundlePath} (${byteSize} bytes, budget ${MAX_BUNDLE_BYTES} bytes)`);
} catch (error) {
    console.error(`Bundle could not be read: ${bundlePath}`);
    console.error(`  ${error.message}`);
    process.exit(1);
}
