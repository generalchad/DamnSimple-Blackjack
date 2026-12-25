import { PLAY_MONEY_NOTICE } from "../Constants";
import { formatChips } from "../core/Money";
import { GameState } from "../game/GameState";
import type { TableStatusTone } from "../scenes/components/TableStatusModel";

/** What a screen reader needs to know about the table. */
export interface TableAnnouncement {
    gameState: GameState;
    /** The table's status sign, without any countdown. */
    status: string;
    tone: TableStatusTone;
    /** The score of each of the player's hands, in order. */
    handScores: readonly number[];
    activeHandIndex: number;
    /** The dealer's score as the table shows it, or 0 for none. */
    dealerScore: number;
    bet: number;
    funds: number;
    currencySign: string;
    /** What to do when the player cannot afford a bet, or null while they can. */
    outOfFundsAdvice: string | null;
    insuranceResult: string | null;
    /** A connection or error message, which hides everything else. */
    notice: string | null;
}

/**
 * Says what the table shows, or null when there is nothing worth saying. While betting, a
 * change of bet alone says only the new bet.
 */
export function describeTable(table: TableAnnouncement, previous: TableAnnouncement | null): string | null {
    if (table.notice !== null) {
        return sentences(table.notice);
    }
    const money = (amount: number): string => formatChips(amount, table.currencySign);
    switch (table.gameState) {
        case GameState.Initial:
            return table.status === ""
                ? sentences("Welcome", ...PLAY_MONEY_NOTICE, "Press Enter to sit down")
                : sentences(table.status);
        case GameState.Betting: {
            if (table.outOfFundsAdvice !== null) {
                return sentences(table.outOfFundsAdvice, `Funds ${money(table.funds)}`);
            }
            if (previous !== null && table.bet !== previous.bet && differsOnlyInBet(table, previous)) {
                return sentences(`Bet ${money(table.bet)}`);
            }
            const opensBetting = table.status === "" || table.status === "Betting";
            return sentences(
                opensBetting ? "Place your bet" : table.status,
                `Bet ${money(table.bet)}`,
                `Funds ${money(table.funds)}`,
            );
        }
        case GameState.Dealing:
            return null;
        case GameState.PlayerTurn: {
            // A neutral sign means another seat is acting.
            if (table.tone === "neutral") {
                return sentences(table.status);
            }
            const hands = table.handScores.length;
            return sentences(
                table.status,
                hands > 1 ? `Hand ${table.activeHandIndex + 1} of ${hands}` : "",
                `You have ${table.handScores[table.activeHandIndex] ?? 0}`,
                table.dealerScore > 0 ? `Dealer shows ${table.dealerScore}` : "",
            );
        }
        case GameState.DealerTurn:
            return sentences(table.status);
        case GameState.GameOver:
            return sentences(
                table.status,
                table.handScores.length > 0 ? `You have ${table.handScores.join(" and ")}` : "",
                table.dealerScore > 0 ? `Dealer has ${table.dealerScore}` : "",
                table.insuranceResult ?? "",
                `Funds ${money(table.funds)}`,
            );
    }
}

/** Reads out the table, speaking only when something on it changed. */
export class TableAnnouncer {
    private last: TableAnnouncement | null = null;
    private readonly say: (text: string) => void;

    constructor(say: (text: string) => void = announce) {
        this.say = say;
    }

    public update(table: TableAnnouncement): void {
        const previous = this.last;
        if (JSON.stringify(table) === JSON.stringify(previous)) {
            return;
        }
        this.last = table;
        const text = describeTable(table, previous);
        if (text !== null) {
            this.say(text);
        }
    }
}

/** Puts text in the page's hidden status line, which screen readers read out when they are next idle. */
export function announce(text: string): void {
    const region = document.getElementById("gameStatus");
    if (region !== null && region.textContent !== text) {
        region.textContent = text;
    }
}

function differsOnlyInBet(table: TableAnnouncement, previous: TableAnnouncement): boolean {
    return (
        table.gameState === previous.gameState &&
        table.status === previous.status &&
        table.funds === previous.funds &&
        previous.notice === null
    );
}

/** Joins the parts that say something, giving each one an ending if it has none. */
function sentences(...parts: string[]): string {
    return parts
        .filter((part) => part !== "")
        .map((part) => (/[.!?]$/.test(part) ? part : `${part}.`))
        .join(" ");
}
