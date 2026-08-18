module.exports = {
    testEnvironment: "node",
    transform: {
        "^.+\\.tsx?$": ["ts-jest", { tsconfig: "tsconfig.jest.json" }],
    },
    testMatch: ["**/__tests__/**/*.test.ts", "**/*.test.ts"],
};
