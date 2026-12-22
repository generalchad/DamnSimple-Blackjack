import * as fs from "fs";
import * as path from "path";
import * as ts from "typescript";

const SRC_ROOT = path.resolve(__dirname, "../..");
const TESTS_DIRECTORY_NAME = "__tests__";

function collectSourceFiles(directory: string): string[] {
    return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
        const entryPath = path.join(directory, entry.name);
        if (entry.isDirectory()) {
            return entry.name === TESTS_DIRECTORY_NAME ? [] : collectSourceFiles(entryPath);
        }
        return entry.isFile() && entry.name.endsWith(".ts") ? [entryPath] : [];
    });
}

/** Every production module under a folder of `src/`, as sorted paths relative to `src/`. */
export function listModules(folder: string): string[] {
    return collectSourceFiles(path.join(SRC_ROOT, folder))
        .map((filePath) => path.relative(SRC_ROOT, filePath).split(path.sep).join("/"))
        .sort();
}

export function readModule(modulePath: string): string {
    return fs.readFileSync(path.join(SRC_ROOT, modulePath), "utf8");
}

/** The names a source file imports, whichever way it does so: static, side-effect, type-only, `import()` or `require()`. */
export function importedNames(source: string): string[] {
    return ts.preProcessFile(source, true, true).importedFiles.map(({ fileName }) => fileName);
}

/** Every module and package reachable from an entry module through any chain of imports. */
export function reachableImports(entryModule: string): string[] {
    const reached = new Set<string>();
    const visit = (modulePath: string): void => {
        for (const name of resolvedImports(modulePath)) {
            if (!reached.has(name)) {
                reached.add(name);
                const importedModule = `${name}.ts`;
                if (fs.existsSync(path.join(SRC_ROOT, importedModule))) {
                    visit(importedModule);
                }
            }
        }
    };
    visit(entryModule);
    return [...reached].sort();
}

/**
 * What a module imports, with relative names resolved against its own location, so
 * `../ui/Theme` inside `game/Deck.ts` becomes `ui/Theme`. Package names stay as written.
 */
export function resolvedImports(modulePath: string, source: string = readModule(modulePath)): string[] {
    return importedNames(source).map((name) =>
        name.startsWith(".") ? path.posix.join(path.posix.dirname(modulePath), name) : name,
    );
}
