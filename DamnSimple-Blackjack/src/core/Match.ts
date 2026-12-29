import type { RandomInt } from "./RandomInt";
import type { RuleList, RuleSet } from "./RuleOptions";

/** How well the computer plays. */
export const MATCH_LEVELS = ["easy", "hard"] as const;
export type MatchLevel = (typeof MATCH_LEVELS)[number];

/** A match after a move. */
export interface MatchStep<State> {
    readonly state: State;
    /** How long the move takes to watch. The next player's time starts only then. */
    readonly showMs: number;
}

/**
 * The rules of a game that players play against each other, without chips. The server and the page run the same code.
 *
 * Players are numbers from 0. A state is plain data, holds the whole match, and hides nothing from any player.
 */
export interface MatchEngine<State extends object, Move extends object, Rules extends RuleSet<Rules>> {
    /** Also the kind of its stations on the casino floor. */
    readonly id: string;
    readonly ruleList: RuleList<Rules>;
    readonly fewestPlayers: number;
    readonly mostPlayers: number;
    /** How long a player has for one move. Long enough that only somebody who is not there runs out of it. */
    readonly moveMs: number;
    /** How long the computer takes for a move, so that a player can follow what it does. */
    readonly computerMs: number;

    newMatch(rules: Rules, playerCount: number, firstPlayer: number, randomInt: RandomInt): State;
    /** Whose move it is, or null once the match is over. */
    turnOf(state: State): number | null;
    /** Who won a match that is over, or null for a draw. */
    winnerOf(state: State): number | null;
    /** Reads a move that somebody sent, or returns null. Whether it is allowed is for `play` to say. */
    readMove(value: unknown): Move | null;
    /** The match after the player whose turn it is made this move, or null if they may not. */
    play(state: State, move: Move, rules: Rules, randomInt: RandomInt): MatchStep<State> | null;
    /** A move for the player whose turn it is. It must be one that `play` takes. */
    chooseMove(state: State, rules: Rules, level: MatchLevel, randomInt: RandomInt): Move;
    /** Reads a saved match, or returns null for one that cannot be right. */
    readMatch(saved: unknown, rules: Rules, playerCount: number): State | null;
}
