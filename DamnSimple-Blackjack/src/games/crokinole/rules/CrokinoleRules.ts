import type { RuleList } from "../../../core/RuleOptions";

export interface CrokinoleRules {
    /** How many discs each player shoots in a round. */
    readonly discs: number;
    readonly scoring: "rounds" | "hundred";
    /** Whether a shot at an empty board has to reach the middle ring. */
    readonly noHiding: boolean;
}

/**
 * The standard rules are the Official Rules of Crokinole for singles, by the National Crokinole Association:
 * https://nationalcrokinoleassociation.com/wp-content/uploads/2026/05/NCA-Official-Rules-of-Crokinole.docx.pdf
 */
export const CROKINOLE_RULES: RuleList<CrokinoleRules> = {
    options: {
        discs: {
            name: "Discs",
            description: "How many discs each player shoots in a round.",
            standard: 8,
            choices: [
                { value: 6, name: "6" },
                { value: 8, name: "8" },
                { value: 12, name: "12" },
            ],
        },
        scoring: {
            name: "Scoring",
            description: "How the match is won.",
            standard: "rounds",
            choices: [
                { value: "rounds", name: "Four Rounds, 2 Points Each" },
                { value: "hundred", name: "First to 100" },
            ],
        },
        noHiding: {
            name: "No Hiding",
            description:
                "Whether a shot has to reach the middle ring while the other player has no discs on the board.",
            standard: true,
            choices: [
                { value: true, name: "Must Reach the Ring" },
                { value: false, name: "Anywhere" },
            ],
        },
    },
    versions: [
        { id: "association", name: "Association Singles", rules: {} },
        { id: "family", name: "Family Game to 100", rules: { discs: 12, scoring: "hundred" } },
    ],
};
