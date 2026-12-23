"use strict";

const { readFileSync } = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const vm = require("node:vm");
const ts = require("typescript");

const FLOOR_FOLDER = path.resolve(__dirname, "../src/casino/floor");

/** Loads one of the floor's modules, which are TypeScript, along with what it imports. */
function loadFloorModule(file, loaded = new Map()) {
    const known = loaded.get(file);
    if (known !== undefined) {
        return known.exports;
    }
    const module = { exports: {} };
    loaded.set(file, module);
    const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    });
    const require = (name) =>
        name.startsWith(".")
            ? loadFloorModule(path.resolve(path.dirname(file), `${name}.ts`), loaded)
            : createRequire(file)(name);
    vm.runInThisContext(`(function (module, exports, require) {${outputText}\n})`, { filename: file })(
        module,
        module.exports,
        require,
    );
    return module.exports;
}

/** Throws an error that says what is wrong if a text is not a map that the game can read. */
function checkMapText(text) {
    const { readCasinoMap } = loadFloorModule(path.join(FLOOR_FOLDER, "CasinoMap.ts"));
    readCasinoMap(JSON.parse(text));
}

module.exports = { checkMapText };
