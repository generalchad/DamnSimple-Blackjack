import { CrokinoleState, roundScore } from "./CrokinoleEngine";
import type { CrokinoleRules } from "./CrokinoleRules";

/** How the game is played under these rules, a rule to a line. */
export function describeCrokinole({ discs, scoring, noHiding }: CrokinoleRules): readonly string[] {
    return [
        `Two players take turns to flick a disc at the board, ${discs} each in a round.`,
        "The hole in the middle scores 20, and that disc is taken out. The rings round it score 15, 10 and 5.",
        "A disc that touches a line has the lower score. One that touches the outer line is off the board.",
        "While the other player has discs on the board, one of yours has to hit one of theirs. Otherwise every disc that moved is taken away.",
        ...(noHiding ? ["While they have none, your shot has to reach the middle ring."] : []),
        scoring === "rounds"
            ? "The higher score wins the round and 2 points, and a tie gives 1 point each. After four rounds, the most points win."
            : "The higher score wins the round and gets the difference. The first to 100 wins.",
        "To shoot, drag your disc along the line, drag on the board to aim, then pull the power bar back and let go.",
    ];
}

export function describeFlick({ lastFlick, lastRound }: CrokinoleState, names: readonly string[]): string | null {
    if (lastRound !== null) {
        return `Round over, ${lastRound[0]} to ${lastRound[1]}`;
    }
    if (lastFlick === null) {
        return null;
    }
    const { player, fault, sunk } = lastFlick;
    if (fault !== null) {
        return fault === "no-hit" ? "No disc was hit, so it is out" : "It stayed out of the ring, so it is out";
    }
    return sunk[player] > 0 ? `${names[player] ?? "They"} sank a 20` : null;
}

/** A player's points, and what their discs come to in this round. */
export function describePoints(state: CrokinoleState, player: number): string {
    return `${state.points[player]} · ${state.isOver ? "done" : `+${roundScore(state, player)}`}`;
}
