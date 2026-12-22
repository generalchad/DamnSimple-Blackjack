const fs = require("node:fs");
const path = require("node:path");

/**
 * The full path of an installed program, or undefined. Given only a name, Windows would try the
 * current folder first, so a file put there could run in the program's place.
 */
function findProgram(name) {
    const file = process.platform === "win32" ? `${name}.exe` : name;
    return (process.env.PATH ?? "")
        .split(path.delimiter)
        .filter((folder) => path.isAbsolute(folder))
        .map((folder) => path.join(folder, file))
        .find((candidate) => fs.existsSync(candidate));
}

module.exports = { findProgram };
