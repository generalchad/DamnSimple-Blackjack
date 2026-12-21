import * as fs from "fs";
import * as path from "path";
import * as ts from "typescript";
import { Linter } from "eslint";
import { parser } from "typescript-eslint";

const SRC_ROOT = path.resolve(__dirname, "../..");
const TESTS_DIRECTORY_NAME = "__tests__";

const FORBIDDEN_IMPORTS = [
    /^@babylonjs\//,
    /(?:^|\/)(?:scenes|ui|server)(?:\/|$)/,
    /^(?:ws|better-sqlite3)(?:\/|$)/,
    /^node:/,
];
const FORBIDDEN_SHARED_IMPORTS = [/(?:^|\/)online(?:\/|$)/, /(?:^|\/)(?:BlackjackGame|TableSession)(?:\.[cm]?[jt]s)?$/];

const linter = new Linter();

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

function forbiddenImports(source: string, patterns: RegExp[]): string[] {
    return ts
        .preProcessFile(source, true, true)
        .importedFiles.map(({ fileName }) => fileName)
        .filter((name) => patterns.some((pattern) => pattern.test(name)));
}

function forbiddenGlobals(source: string): string[] {
    return linter
        .verify(source, {
            linterOptions: { noInlineConfig: true },
            languageOptions: { parser, globals: { window: "readonly", self: "readonly", global: "readonly" } },
            rules: {
                "no-restricted-globals": [
                    "error",
                    { globals: ["document", "WebSocket", "fetch", "location"], checkGlobalObject: true },
                ],
            },
        })
        .map(({ message }) => message);
}

const MULTIPLAYER_MODULES = collectSourceFiles(path.join(SRC_ROOT, "multiplayer")).map(toPosixRelativePath).sort();
const ONLINE_MODULES = collectSourceFiles(path.join(SRC_ROOT, "online")).map(toPosixRelativePath).sort();

describe("Multiplayer module boundaries", () => {
    it("discovers both sets of production modules", () => {
        expect(MULTIPLAYER_MODULES).toContain("multiplayer/Protocol.ts");
        expect(ONLINE_MODULES).toContain("online/OnlineClient.ts");
        expect([...MULTIPLAYER_MODULES, ...ONLINE_MODULES].every((name) => !name.includes(TESTS_DIRECTORY_NAME))).toBe(
            true,
        );
    });

    it.each([...MULTIPLAYER_MODULES, ...ONLINE_MODULES])("%s avoids rendering and server imports", (name) => {
        const source = fs.readFileSync(path.join(SRC_ROOT, name), "utf8");
        expect(forbiddenImports(source, FORBIDDEN_IMPORTS)).toEqual([]);
    });

    it.each(MULTIPLAYER_MODULES)("%s stays independent of the browser and solo sessions", (name) => {
        const source = fs.readFileSync(path.join(SRC_ROOT, name), "utf8");
        expect(forbiddenImports(source, FORBIDDEN_SHARED_IMPORTS)).toEqual([]);
        expect(forbiddenGlobals(source)).toEqual([]);
    });
});

describe("Multiplayer boundary guard fixtures", () => {
    it("flags forbidden imports across import forms", () => {
        const source = [
            'import "@babylonjs/core";',
            'export { NavigationUI } from "../ui/NavigationUI";',
            'const ws = require("ws");',
            'import type { OnlineClient } from "../online/OnlineClient";',
            'import type { BlackjackGame } from "../game/BlackjackGame";',
            'const table = import("../game/TableSession");',
        ].join("\n");

        expect(forbiddenImports(source, FORBIDDEN_IMPORTS)).toEqual(["@babylonjs/core", "../ui/NavigationUI", "ws"]);
        expect(forbiddenImports(source, FORBIDDEN_SHARED_IMPORTS)).toEqual([
            "../online/OnlineClient",
            "../game/BlackjackGame",
            "../game/TableSession",
        ]);
    });

    it.each(["document", "WebSocket", "fetch", "location"])("detects direct and qualified access to %s", (name) => {
        for (const expression of [name, `globalThis["${name}"]`, `window.${name}`]) {
            expect(forbiddenGlobals(`void ${expression};`)).toEqual([expect.stringContaining(name)]);
        }
    });

    it("ignores comments, strings, local bindings and unrelated property names", () => {
        const source = `
            /** WebSocket message size */
            const config = { location: "document" };
            function lookup(fetch: () => string) { return fetch() + config.location; }
        `;
        expect(forbiddenGlobals(source)).toEqual([]);
    });
});
