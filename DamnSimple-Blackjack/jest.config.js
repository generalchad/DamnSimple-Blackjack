module.exports = {
    testEnvironment: "node",
    // Leaves half the computer for whoever is using it.
    maxWorkers: "50%",
    transform: {
        "^.+\\.tsx?$": ["ts-jest", { tsconfig: "tsconfig.jest.json" }],
    },
    testMatch: ["**/__tests__/**/*.test.ts"],
    collectCoverageFrom: [
        "src/game/rules/**/*.ts",
        "src/core/**/*.ts",
        "src/utils/**/*.ts",
        "src/game/Card.ts",
        "src/game/Deck.ts",
        "src/game/HandManager.ts",
        "src/game/PlayerFunds.ts",
        "src/game/GameStorage.ts",
        "!**/__tests__/**",
    ],
    coverageThreshold: {
        global: {
            statements: 75,
            branches: 65,
            functions: 75,
            lines: 75,
        },
    },
};
