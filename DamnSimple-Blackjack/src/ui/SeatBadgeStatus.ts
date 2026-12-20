import { GameResult } from "../game/GameState";
import { OnlineHudState, OnlineSeatBadge } from "../game/TableSession";

/** Wording for a settled seat: one word when every hand ended alike, otherwise a tally such as "1W · 1L". */
export function describeSeatOutcome(handResults: readonly GameResult[]): string | null {
    if (handResults.length === 0 || handResults.includes(GameResult.InProgress)) {
        return null;
    }
    if (handResults.every((result) => result === GameResult.PlayerBlackjack)) {
        return "Blackjack";
    }
    const pushes = handResults.filter((result) => result === GameResult.Push).length;
    const losses = handResults.filter((result) => result === GameResult.DealerWins).length;
    const tallies = [
        { count: handResults.length - pushes - losses, word: "Win", initial: "W" },
        { count: pushes, word: "Push", initial: "P" },
        { count: losses, word: "Lost", initial: "L" },
    ].filter((tally) => tally.count > 0);
    if (tallies.length === 1) {
        return tallies[0].word;
    }
    return tallies.map((tally) => `${tally.count}${tally.initial}`).join(" · ");
}

/** The one status shown on a seat's badge, most important first. */
export function seatStatusLabel(seat: OnlineSeatBadge, phase: OnlineHudState["phase"], hasActed: boolean): string {
    if (seat.status === "disconnected") {
        return "Disconnected";
    }
    if (seat.isActing) {
        return "Acting";
    }
    if (seat.status === "leaving" || seat.status === "reserved" || seat.isSittingOut) {
        return "Away";
    }
    if (phase === "Betting") {
        if (seat.passedThisRound) {
            return "Passed";
        }
        if (seat.hasBetThisRound) {
            return "Waiting";
        }
        return "Betting";
    }
    if (seat.isBusted) {
        return "Bust";
    }
    if (phase === "Settlement") {
        // Checked before the natural, which can still push against a dealer blackjack.
        const outcome = describeSeatOutcome(seat.handResults);
        if (outcome !== null) {
            return outcome;
        }
    }
    if (seat.isBlackjack) {
        return "Blackjack";
    }
    if (phase === "PlayerTurns" && seat.activeHandResult !== null && seat.activeHandResult !== GameResult.InProgress) {
        return seat.activeHandResult === GameResult.PlayerBlackjack ? "Blackjack" : "Stood";
    }
    if (seat.passedThisRound) {
        return "Passed";
    }
    if (phase === "PlayerTurns" && hasActed) {
        return "Stood";
    }
    if (phase === "DealerTurn" || phase === "Settlement") {
        return "Stood";
    }
    return "Waiting";
}
