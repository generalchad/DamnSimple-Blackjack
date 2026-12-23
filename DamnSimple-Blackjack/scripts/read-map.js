"use strict";

const { readFileSync } = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const FLOOR_FOLDER = path.resolve(__dirname, "../src/casino/floor");

/** Lets `require` load the floor's modules, which are TypeScript, while something runs. */
function withTypeScript(run) {
    const before = require.extensions[".ts"];
    require.extensions[".ts"] = (module, file) => {
        const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
        });
        module._compile(outputText, file);
    };
    try {
        return run();
    } finally {
        if (before === undefined) {
            delete require.extensions[".ts"];
        } else {
            require.extensions[".ts"] = before;
        }
    }
}

/** Throws an error that says what is wrong if a text is not a map that the game can read. */
function checkMapText(text) {
    // Loaded again each time, so that the dev server keeps up when the map's format changes.
    Object.keys(require.cache)
        .filter((file) => file.startsWith(FLOOR_FOLDER))
        .forEach((file) => delete require.cache[file]);
    const { readCasinoMap } = withTypeScript(() => require(path.join(FLOOR_FOLDER, "CasinoMap.ts")));
    readCasinoMap(JSON.parse(text));
}

module.exports = { checkMapText };
