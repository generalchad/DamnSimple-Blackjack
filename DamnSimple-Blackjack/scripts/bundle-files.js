"use strict";

const fs = require("node:fs");
const path = require("node:path");

/** Reads the main bundle and every game file beside it. Takes the bundle's path, or uses the one in `dist/`. */
function readBundleFiles(bundleArgument) {
    const bundlePath = path.resolve(bundleArgument ?? path.join(__dirname, "..", "dist", "bundle.js"));
    const folder = path.dirname(bundlePath);
    const scripts = fs.readdirSync(folder).filter((name) => name.endsWith(".js"));
    const gameFiles = scripts.filter((name) => name.startsWith("game-"));
    // The service worker saves only game files for offline play, so a script under another name is a mistake.
    const strays = scripts.filter(
        (name) => !gameFiles.includes(name) && name !== path.basename(bundlePath) && name !== "sw.js",
    );
    if (strays.length > 0) {
        throw new Error(`Unexpected scripts beside ${bundlePath}: ${strays.join(", ")}`);
    }
    if (gameFiles.length === 0) {
        throw new Error(`No game files beside ${bundlePath}`);
    }
    return [path.basename(bundlePath), ...gameFiles].map((name) => {
        const content = fs.readFileSync(path.join(folder, name));
        return { name, bytes: content.length, text: content.toString("utf8") };
    });
}

module.exports = { readBundleFiles };
