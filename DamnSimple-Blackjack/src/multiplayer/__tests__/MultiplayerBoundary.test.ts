import * as fs from "fs";
import * as path from "path";

const SRC_ROOT = path.resolve(__dirname, "../..");
const MULTIPLAYER_ROOT = path.join(SRC_ROOT, "multiplayer");
const TESTS_DIRECTORY_NAME = "__tests__";

// Matches `from "x"`, `require("x")`, `import("x")` and `import "x"` where the specifier starts as given.
function importOf(specifierStart: string): RegExp {
    return new RegExp(`(?:from\\s+|require\\s*\\(\\s*|import\\s*\\(\\s*|import\\s+)["']${specifierStart}`);
}

const FORBIDDEN_IMPORT_PATTERNS: ReadonlyArray<{ label: string; pattern: RegExp }> = [
    { label: "@babylonjs", pattern: importOf("@babylonjs/") },
    { label: "scenes/", pattern: importOf("[^\"']*scenes/") },
    { label: "ui/", pattern: importOf("[^\"']*ui/") },
    { label: "ws", pattern: importOf("ws(?:/[^\"']*)?[\"']") },
    { label: "better-sqlite3", pattern: importOf("better-sqlite3(?:/[^\"']*)?[\"']") },
    { label: "node:", pattern: importOf("node:") },
    { label: "server/", pattern: importOf("[^\"']*server/") },
];

function collectSourceFiles(directory: string): string[] {
    const files: string[] = [];
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const entryPath = path.join(directory, entry.name);
        if (entry.isDirectory()) {
            if (entry.name !== TESTS_DIRECTORY_NAME) {
                files.push(...collectSourceFiles(entryPath));
            }
        } else if (entry.isFile() && entry.name.endsWith(".ts")) {
            files.push(entryPath);
        }
    }
    return files;
}

function toPosixRelativePath(filePath: string): string {
    return path.relative(SRC_ROOT, filePath).split(path.sep).join("/");
}

const MULTIPLAYER_MODULES = collectSourceFiles(MULTIPLAYER_ROOT).map(toPosixRelativePath).sort();

describe("Multiplayer module import boundaries", () => {
    it("discovers the non-test multiplayer source modules", () => {
        expect(MULTIPLAYER_MODULES.length).toBeGreaterThan(0);
        expect(MULTIPLAYER_MODULES).toContain("multiplayer/Protocol.ts");
        expect(MULTIPLAYER_MODULES.every((modulePath) => !modulePath.includes(TESTS_DIRECTORY_NAME))).toBe(true);
    });

    it.each(MULTIPLAYER_MODULES)(
        "%s does not import Babylon, scenes, UI, ws, better-sqlite3, node: modules, or server code",
        (relativeModulePath) => {
            const fullPath = path.join(SRC_ROOT, ...relativeModulePath.split("/"));
            const source = fs.readFileSync(fullPath, "utf8");

            for (const { label, pattern } of FORBIDDEN_IMPORT_PATTERNS) {
                expect({ module: relativeModulePath, forbidden: label, matches: pattern.test(source) }).toEqual({
                    module: relativeModulePath,
                    forbidden: label,
                    matches: false,
                });
            }
        },
    );
});
