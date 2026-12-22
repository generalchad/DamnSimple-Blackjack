module.exports = {
    testEnvironment: "node",
    // Leaves half the computer for whoever is using it.
    maxWorkers: "50%",
    transform: {
        "^.+\\.tsx?$": ["ts-jest", { tsconfig: "tsconfig.jest.json" }],
    },
    testMatch: ["**/__tests__/**/*.test.ts"],
    collectCoverageFrom: ["src/**/*.ts", "scripts/**/*.ts", "!**/__tests__/**"],
    coverageThreshold: {
        global: {
            statements: 89,
            branches: 78,
            functions: 89,
            lines: 89,
        },
    },
};
