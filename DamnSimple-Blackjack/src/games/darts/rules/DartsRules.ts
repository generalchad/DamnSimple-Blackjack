import type { RuleList } from "../../../core/RuleOptions";

export interface DartsRules {
    /** What each player counts down from. */
    readonly start: number;
    /** What the last dart has to be. */
    readonly finish: "double" | "any";
    /** What a player's first dart that counts has to be. */
    readonly opening: "any" | "double";
}

/** The standard rules are those of the World Darts Federation: 501, ending on a double. */
export const DARTS_RULES: RuleList<DartsRules> = {
    options: {
        start: {
            name: "Start At",
            description: "How many points each player counts down to 0.",
            standard: 501,
            choices: [
                { value: 301, name: "301" },
                { value: 501, name: "501" },
                { value: 701, name: "701" },
            ],
        },
        finish: {
            name: "Last Dart",
            description: "Which dart may end the leg.",
            standard: "double",
            choices: [
                { value: "double", name: "Must Be a Double" },
                { value: "any", name: "Any Dart" },
            ],
        },
        opening: {
            name: "First Dart",
            description: "Whether your points count from the first dart, or only from your first double.",
            standard: "any",
            choices: [
                { value: "any", name: "Any Dart" },
                { value: "double", name: "Must Be a Double" },
            ],
        },
    },
    versions: [
        { id: "world", name: "World 501", rules: {} },
        { id: "pub", name: "Pub 301, Double In and Out", rules: { start: 301, opening: "double" } },
        { id: "easy", name: "Easy 301, Any Finish", rules: { start: 301, finish: "any" } },
    ],
};
