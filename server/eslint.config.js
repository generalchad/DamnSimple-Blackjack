const js = require("@eslint/js");
const tseslint = require("typescript-eslint");
const prettierConfig = require("eslint-config-prettier");

module.exports = tseslint.config(
    {
        ignores: ["dist/**", "node_modules/**", "jest.config.js", "eslint.config.js"],
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
        files: ["src/**/*.ts", "scripts/**/*.ts"],
        rules: {
            "no-console": "warn",
            "@typescript-eslint/no-explicit-any": "warn",
            "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_" }],
        },
    },
    {
        files: ["src/RedactedLogger.ts", "src/**/__tests__/**/*.ts", "scripts/**/*.ts"],
        rules: {
            "no-console": "off",
        },
    },
    prettierConfig,
);
