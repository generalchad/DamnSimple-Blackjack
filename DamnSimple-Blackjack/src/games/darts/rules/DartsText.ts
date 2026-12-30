import { nameOfScore, scoreAt } from "./DartBoard";
import { DARTS_IN_A_VISIT, DartsState } from "./DartsEngine";
import type { DartsRules } from "./DartsRules";

/** How the game is played under these rules, a rule to a line. */
export function describeDarts({ start, finish, opening }: DartsRules): readonly string[] {
    return [
        `Everyone starts with ${start} points. What your darts score comes off, and the first to reach exactly 0 wins.`,
        "You throw three darts, and then it is the next player's turn.",
        "The number round the edge is what a field scores. The thin outer ring counts double, and the inner one treble.",
        "The bull in the middle scores 50, and the ring round it 25.",
        ...(opening === "double" ? ["Your points count only once you have hit a double."] : []),
        finish === "double"
            ? "Your last dart has to be a double, or the bull. Going below 0, to 1, or to 0 without a double is a bust."
            : "Any dart may be your last one. Going below 0 is a bust.",
        "After a bust you are back to what you had before those darts, and your turn is over.",
        "Walk to the line to throw. Press and hold to aim, then flick up towards the board and let go. Straight and not too hard is best.",
    ];
}

/** What the player on turn has to do. */
export function describeDartsTask({ darts, thrown }: DartsState, isAtLine: boolean, knowsHow: boolean): string {
    if (!isAtLine) {
        return "Your turn. Walk to the line";
    }
    if (!knowsHow) {
        return "Hold to aim, then flick up to throw";
    }
    const dart = `Dart ${thrown + 1} of ${DARTS_IN_A_VISIT}`;
    return thrown === 0 ? `Your turn. ${dart}` : `${nameOfScore(scoreAt(darts[darts.length - 1]))}. ${dart}`;
}

/** What the last visit scored, once it is over. */
export function describeVisit({ lastVisit, thrown, winner }: DartsState, names: readonly string[]): string | null {
    if (lastVisit === null || thrown > 0 || winner !== null) {
        return null;
    }
    const { player, points, isBust } = lastVisit;
    const name = names[player] ?? "They";
    return isBust ? `${name} went bust` : `${name} scored ${points}`;
}
