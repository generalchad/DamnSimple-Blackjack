import { Linter } from "eslint";
import { parser } from "typescript-eslint";
import { importedNames, listModules, readModule } from "../../core/__tests__/moduleBoundaries";

const FORBIDDEN_IMPORTS = [
    /^@babylonjs\//,
    /(?:^|\/)(?:scenes|ui|server)(?:\/|$)/,
    /^(?:ws|better-sqlite3)(?:\/|$)/,
    /^node:/,
];
const FORBIDDEN_SHARED_IMPORTS = [/(?:^|\/)online(?:\/|$)/, /(?:^|\/)(?:BlackjackGame|TableSession)(?:\.[cm]?[jt]s)?$/];

const linter = new Linter();

function forbiddenImports(source: string, patterns: RegExp[]): string[] {
    return importedNames(source).filter((name) => patterns.some((pattern) => pattern.test(name)));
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

const MULTIPLAYER_MODULES = listModules("multiplayer");
const ONLINE_MODULES = listModules("online");

describe("Multiplayer module boundaries", () => {
    it("discovers both sets of production modules", () => {
        expect(MULTIPLAYER_MODULES).toContain("multiplayer/Protocol.ts");
        expect(ONLINE_MODULES).toContain("online/OnlineClient.ts");
        expect([...MULTIPLAYER_MODULES, ...ONLINE_MODULES].every((name) => !name.includes("__tests__"))).toBe(true);
    });

    it.each([...MULTIPLAYER_MODULES, ...ONLINE_MODULES])("%s avoids rendering and server imports", (name) => {
        const source = readModule(name);
        expect(forbiddenImports(source, FORBIDDEN_IMPORTS)).toEqual([]);
    });

    it.each(MULTIPLAYER_MODULES)("%s stays independent of the browser and solo sessions", (name) => {
        const source = readModule(name);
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
