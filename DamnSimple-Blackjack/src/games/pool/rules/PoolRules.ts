import type { RuleList } from "../../../core/RuleOptions";
import { AMERICAN_TABLE, BRITISH_TABLE, PoolTable } from "./PoolTable";

export type PoolGame = "eight-ball" | "blackball" | "nine-ball";

export interface PoolRules {
    readonly game: PoolGame;
    /** Which shots a player has to call. The last ball is the eight or the black, so nine-ball has none. */
    readonly calls: "last" | "every" | "none";
    /** Where a player may put the cue ball after a foul. In blackball, a foul gives a free shot instead. */
    readonly cueBall: "anywhere" | "behind-line";
    /** Whether three fouls in a row lose the frame. It counts in nine-ball only. */
    readonly threeFouls: boolean;
    /** How much of a shot the table shows before it is played. */
    readonly aimingHelp: "full" | "short" | "none";
}

/**
 * Eight-ball and nine-ball follow the Rules of Play of the World Pool-Billiards Association, and blackball its Blackball
 * Rules. Three things are simpler here: only the last ball is called unless the players choose otherwise, nine-ball has
 * no push out, and a player who gets out of a snooker in blackball still has to reach a cushion.
 */
export const POOL_RULES: RuleList<PoolRules> = {
    options: {
        game: {
            name: "Game",
            description: "Which game you play. Blackball has a smaller table, and red and yellow balls.",
            standard: "eight-ball",
            choices: [
                { value: "eight-ball", name: "Eight-Ball" },
                { value: "blackball", name: "Blackball" },
                { value: "nine-ball", name: "Nine-Ball" },
            ],
        },
        calls: {
            name: "Called Shots",
            description: "Which shots you must call. For every shot, you name the ball and its pocket.",
            standard: "last",
            choices: [
                { value: "last", name: "The Last Ball" },
                { value: "every", name: "Every Shot" },
                { value: "none", name: "None" },
            ],
        },
        cueBall: {
            name: "After a Foul",
            description: "Where the next player may put the cue ball in eight-ball and nine-ball.",
            standard: "anywhere",
            choices: [
                { value: "anywhere", name: "Anywhere" },
                { value: "behind-line", name: "Behind the Line" },
            ],
        },
        threeFouls: {
            name: "Three Fouls",
            description: "Whether three fouls in a row lose a frame of nine-ball.",
            standard: true,
            choices: [
                { value: true, name: "Lose" },
                { value: false, name: "Play On" },
            ],
        },
        aimingHelp: {
            name: "Aiming Help",
            description: "How much of the shot a line on the table shows. It is the same for everyone.",
            standard: "short",
            choices: [
                { value: "full", name: "Full" },
                { value: "short", name: "Short" },
                { value: "none", name: "None" },
            ],
        },
    },
    versions: [
        { id: "world", name: "World Eight-Ball", rules: {} },
        { id: "bar", name: "American Bar Eight-Ball", rules: { cueBall: "behind-line" } },
        { id: "called", name: "Call-Shot Eight-Ball", rules: { calls: "every" } },
        { id: "blackball", name: "British Blackball", rules: { game: "blackball", calls: "none" } },
        { id: "nine-ball", name: "World Nine-Ball", rules: { game: "nine-ball", calls: "none" } },
    ],
};

export function tableFor({ game }: Pick<PoolRules, "game">): PoolTable {
    return game === "blackball" ? BRITISH_TABLE : AMERICAN_TABLE;
}
