import { RuleList, standardRules } from "../../../core/RuleOptions";

/** What differs between the casinos that offer Craps. */
export interface CrapsRules {
    /** Which of the Field's two best numbers pays 3 to 1. The other pays 2 to 1. */
    readonly fieldTriple: "twelve" | "two" | "none";
    /** The come-out number that returns a Don't bet instead of paying it. Without one the player would have the edge. */
    readonly barred: "twelve" | "two";
    /** The most Odds, as a multiple of the bet they back. For a Don't bet it limits what the Odds can win. */
    readonly oddsLimit: "1x" | "2x" | "3-4-5x" | "5x" | "10x" | "20x" | "100x";
    /** What a Place bet on 4 or 10 pays. */
    readonly placeTensPay: "9-to-5" | "19-to-10";
}

/**
 * Where the choices come from:
 * - Las Vegas and Reno: https://wizardofodds.com/games/craps/basics/
 * - The limits on Odds, casino by casino: https://wizardofvegas.com/guides/craps-survey/
 * - Atlantic City: https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69F-1-4
 * - Singapore: https://www.gra.gov.sg/api/media/8275eeee-895c-44a4-8c59-830af1f877cd/rws-game-rules-craps-(version-5).pdf
 * - Britain, in the regulations of 1994: https://www.legislation.gov.uk/uksi/1994/2899/schedule/1/made
 */
export const CRAPS_RULES: RuleList<CrapsRules> = {
    options: {
        fieldTriple: {
            name: "Field pays 3 to 1 on",
            description: "The Field pays 2 to 1 on 2 and on 12. Many casinos pay 3 to 1 on one of them.",
            standard: "twelve",
            choices: [
                { value: "twelve", name: "12" },
                { value: "two", name: "2" },
                { value: "none", name: "Neither, 2 and 12 pay 2 to 1" },
            ],
        },
        barred: {
            name: "Don't bets come back on",
            description: "The first roll on which a Don't Pass or Don't Come bet is returned instead of paid.",
            standard: "twelve",
            choices: [
                { value: "twelve", name: "12" },
                { value: "two", name: "2" },
            ],
        },
        oddsLimit: {
            name: "Most Odds",
            description:
                "How many times your bet you may add as Odds. 3x, 4x or 5x is for 4 and 10, 5 and 9, or 6 and 8.",
            standard: "3-4-5x",
            choices: [
                { value: "1x", name: "1x" },
                { value: "2x", name: "2x" },
                { value: "3-4-5x", name: "3x, 4x or 5x" },
                { value: "5x", name: "5x" },
                { value: "10x", name: "10x" },
                { value: "20x", name: "20x" },
                { value: "100x", name: "100x" },
            ],
        },
        placeTensPay: {
            name: "Place on 4 and 10 pays",
            description: "What a Place bet on 4 or 10 wins when its number comes before a 7.",
            standard: "9-to-5",
            choices: [
                { value: "9-to-5", name: "9 to 5" },
                { value: "19-to-10", name: "9½ to 5" },
            ],
        },
    },
    versions: [
        { id: "las-vegas", name: "Las Vegas", rules: {} },
        { id: "reno", name: "Reno", rules: { fieldTriple: "two", barred: "two" } },
        { id: "atlantic-city-singapore", name: "Atlantic City and Singapore", rules: { fieldTriple: "none" } },
        { id: "britain", name: "Britain", rules: { barred: "two", oddsLimit: "1x", placeTensPay: "19-to-10" } },
    ],
};

export const DEFAULT_CRAPS_RULES: CrapsRules = standardRules(CRAPS_RULES);
