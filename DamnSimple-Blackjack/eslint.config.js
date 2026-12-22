const js = require("@eslint/js");
const tseslint = require("typescript-eslint");
const prettierConfig = require("eslint-config-prettier");

module.exports = tseslint.config(
    {
        ignores: [
            "dist/**",
            "node_modules/**",
            "src/assets/**",
            "src/sw.js",
            "webpack*.js",
            "jest.config.js",
            "e2e/helpers/*.cjs"
        ]
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
        files: ["src/**/*.ts", "e2e/**/*.ts", "playwright.config.ts"],
        rules: {
            "no-console": "warn",
            "@typescript-eslint/no-explicit-any": "error",
            "@typescript-eslint/no-unused-vars": ["warn", { "argsIgnorePattern": "^_" }]
        }
    },
    {
        files: ["src/**/*.ts"],
        rules: {
            "no-restricted-imports": ["error", {
                paths: ["@babylonjs/core", "@babylonjs/gui"].map((name) => ({
                    name,
                    message: "This bundles the whole package. Import the file that holds the name."
                }))
            }]
        }
    },
    {
        files: [
            "src/utils/Logger.ts",
            "src/debug/**/*.ts",
            "src/**/__tests__/**/*.ts",
            "e2e/**/*.ts",
            "playwright.config.ts"
        ],
        rules: {
            "no-console": "off"
        }
    },
    prettierConfig
);
